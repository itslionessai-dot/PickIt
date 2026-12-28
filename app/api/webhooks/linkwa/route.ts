import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

type LinkwaPaymentCompleted = {
  event?: string;
  payment_link_name?: string;
  status?: string;
  reference?: string;
  receipt_id?: string;
  amount?: number;
  currency?: string;
  external_payment_link_id?: string;
  checkout_url?: string;
  payment_date_time?: string;
  customer?: { name?: string; email?: string; phone?: string };
};

function validSignature(rawBody: string, header: string, secret: string) {
  // Linkwa specifies HMAC-SHA256 over the exact raw request body.
  // Accept either the 64-character hex digest or the common "sha256=<hex>" form.
  const supplied = header.trim().replace(/^sha256=/i, "");
  if (!/^[a-f0-9]{64}$/i.test(supplied)) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  const actual = Buffer.from(supplied, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function POST(request: Request) {
  const secret = process.env.LINKWA_WEBHOOK_SECRET;
  if (!secret) {
    console.error("Linkwa webhook secret is not configured.");
    return NextResponse.json({ error: "Webhook is not configured." }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-linkwa-signature") ?? "";
  if (!signature || !validSignature(rawBody, signature, secret)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let event: LinkwaPaymentCompleted;
  try {
    event = JSON.parse(rawBody) as LinkwaPaymentCompleted;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (event.event !== "payment.completed") {
    return NextResponse.json({ received: true, ignored: true });
  }
  if (String(event.status ?? "").toUpperCase() !== "PAID") {
    return NextResponse.json({ error: "Payment event is not marked PAID." }, { status: 400 });
  }

  const linkId = String(event.external_payment_link_id ?? "").trim();
  const paymentReference = String(event.reference ?? "").trim();
  const currency = String(event.currency ?? "").toUpperCase();
  const amount = Number(event.amount);

  if (!linkId || !paymentReference || currency !== "USD" || !Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: "Required payment fields are missing or invalid." }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: transaction, error: lookupError } = await db
    .from("wallet_transactions")
    .select("id,user_id,amount,status,reference,provider_reference,metadata")
    .eq("provider", "linkwa")
    .eq("kind", "deposit")
    .contains("metadata", { external_payment_link_id: linkId })
    .maybeSingle();

  if (lookupError) {
    console.error("Linkwa webhook transaction lookup failed:", lookupError.message);
    return NextResponse.json({ error: "Could not locate the PickIt deposit." }, { status: 500 });
  }
  if (!transaction) {
    // Do not acknowledge an unknown payment as processed; Linkwa may retry after reconciliation.
    return NextResponse.json({ error: "No matching PickIt deposit." }, { status: 404 });
  }

  if (transaction.status === "succeeded") {
    if (transaction.provider_reference === paymentReference) {
      return NextResponse.json({ received: true, duplicate: true });
    }
    return NextResponse.json({ error: "Deposit already completed with a different payment reference." }, { status: 409 });
  }
  if (transaction.status !== "pending") {
    return NextResponse.json({ received: true, ignored: true, transaction_status: transaction.status });
  }

  if (Math.round(Number(transaction.amount) * 100) !== Math.round(amount * 100)) {
    console.error("Linkwa webhook amount mismatch for transaction:", transaction.id);
    return NextResponse.json({ error: "Payment amount does not match the PickIt deposit." }, { status: 409 });
  }

  // Verify the signed event against Linkwa's authenticated status endpoint before crediting.
  const baseUrl = process.env.LINKWA_BASE_URL?.replace(/\\/+$/, "");
  const apiKey = process.env.LINKWA_API_KEY;
  const shortUrl = String(transaction.metadata?.short_url ?? "");
  if (!baseUrl || !apiKey || !shortUrl) {
    return NextResponse.json({ error: "Linkwa status verification is not configured for this deposit." }, { status: 503 });
  }
  try {
    const statusResponse = await fetch(
      `${baseUrl}/payment-links/${encodeURIComponent(shortUrl)}/payments/${encodeURIComponent(paymentReference)}/status`,
      { headers: { Accept: "application/json", Authorization: `Bearer ${apiKey}` }, cache: "no-store" }
    );
    const verified = await statusResponse.json().catch(() => ({}));
    if (!statusResponse.ok) return NextResponse.json({ error: "Could not independently verify the Linkwa payment yet." }, { status: 502 });
    if (String(verified?.status ?? "").toUpperCase() !== "PAID" ||
        String(verified?.payment_reference ?? paymentReference) !== paymentReference ||
        String(verified?.short_url ?? shortUrl) !== shortUrl ||
        String(verified?.currency_code ?? "").toUpperCase() !== "USD" ||
        Math.round(Number(verified?.amount) * 100) !== Math.round(amount * 100)) {
      return NextResponse.json({ error: "Linkwa status details do not match the signed payment event." }, { status: 409 });
    }
  } catch (error) {
    console.error("Linkwa status verification request failed:", error);
    return NextResponse.json({ error: "Could not reach Linkwa to verify the payment." }, { status: 502 });
  }

  const { data: creditResult, error: creditError } = await db.rpc("pickit_linkwa_credit_deposit", {
    p_transaction_id: transaction.id,
    p_provider_reference: paymentReference,
    p_paid_amount: amount,
    p_verification: {
      event: event.event,
      linkwa_status: "PAID",
      external_payment_link_id: linkId,
      payment_reference: paymentReference,
      receipt_id: event.receipt_id ?? null,
      amount,
      currency_code: currency,
      payment_date_time: event.payment_date_time ?? null,
      checkout_url: event.checkout_url ?? null,
      customer: event.customer ?? null,
      verified_by: "linkwa_hmac_webhook",
      verified_at: new Date().toISOString()
    }
  });

  if (creditError) {
    console.error("Linkwa webhook wallet credit failed:", creditError.message);
    return NextResponse.json({ error: "Could not credit the PickIt wallet." }, { status: 500 });
  }

  return NextResponse.json({
    received: true,
    credited: Boolean(creditResult?.credited),
    duplicate: Boolean(creditResult?.duplicate)
  });
}
