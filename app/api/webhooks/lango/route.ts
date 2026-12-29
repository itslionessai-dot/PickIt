import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

function verifySignature(header: string, rawBody: string, secret: string) {
  const parts = Object.fromEntries(header.split(",").map(part => {
    const index = part.indexOf("=");
    return index < 0 ? [part, ""] : [part.slice(0, index).trim(), part.slice(index + 1).trim()];
  }));
  const timestamp = Number(parts.t);
  if (!Number.isFinite(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300) return false;
  if (!/^[a-f0-9]{64}$/i.test(parts.v1 ?? "")) return false;
  const expected = createHmac("sha256", secret).update(timestamp + "." + rawBody, "utf8").digest();
  const supplied = Buffer.from(parts.v1, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function POST(request: Request) {
  const secret = process.env.LANGO_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook is not configured." }, { status: 503 });

  const rawBody = await request.text();
  const signature = request.headers.get("lango-signature") ?? "";
  if (!verifySignature(signature, rawBody, secret)) {
    return NextResponse.json({ error: "Invalid or expired webhook signature." }, { status: 401 });
  }

  let event: any;
  try { event = JSON.parse(rawBody); }
  catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }

  if (event?.type !== "payment.succeeded") {
    return NextResponse.json({ received: true, ignored: true });
  }
  if (event.environment && event.environment !== "live") {
    return NextResponse.json({ received: true, ignored: true, reason: "non-live event" });
  }

  const payment = event.data ?? {};
  const paymentId = String(payment.id ?? "");
  const reference = String(payment.reference ?? "");
  const amountMinor = Number(payment.amount);
  const currency = String(payment.currency ?? "").toUpperCase();
  if (!event.id || !paymentId || !reference || !Number.isInteger(amountMinor) || amountMinor <= 0 || currency !== "USD") {
    return NextResponse.json({ error: "Required payment details are missing." }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: transaction, error } = await db.from("wallet_transactions")
    .select("id,user_id,amount,status,reference,provider_reference,metadata")
    .eq("provider", "lango").eq("kind", "deposit").eq("reference", reference).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not locate deposit." }, { status: 500 });
  if (!transaction) return NextResponse.json({ error: "No matching PickIt deposit." }, { status: 404 });
  if (transaction.status === "succeeded") {
    return transaction.provider_reference === paymentId
      ? NextResponse.json({ received: true, duplicate: true })
      : NextResponse.json({ error: "Deposit already completed with another payment." }, { status: 409 });
  }
  if (transaction.status !== "pending") return NextResponse.json({ received: true, ignored: true });
  if (Math.round(Number(transaction.amount) * 100) !== amountMinor) {
    return NextResponse.json({ error: "Payment amount does not match." }, { status: 409 });
  }
  if (transaction.provider_reference && transaction.provider_reference !== paymentId) {
    return NextResponse.json({ error: "Payment ID does not match this deposit." }, { status: 409 });
  }

  // Confirm current payment state directly with Lango before crediting the wallet.
  const baseUrl = process.env.LANGO_BASE_URL?.replace(/\/+$/, "");
  const apiKey = process.env.LANGO_SK;
  if (!baseUrl || !apiKey) return NextResponse.json({ error: "Lango verification is not configured." }, { status: 503 });
  try {
    const response = await fetch(baseUrl + "/payments/" + encodeURIComponent(paymentId), {
      headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
      cache: "no-store", signal: AbortSignal.timeout(10000)
    });
    const result = await response.json().catch(() => ({}));
    const verified = result?.data ?? result?.payment ?? result;
    if (!response.ok) return NextResponse.json({ error: "Lango payment lookup failed." }, { status: 502 });
    if (String(verified?.status ?? "").toLowerCase() !== "completed" ||
        String(verified?.id ?? "") !== paymentId ||
        String(verified?.reference ?? "") !== reference ||
        String(verified?.currency ?? "").toUpperCase() !== "USD" ||
        Number(verified?.amount) !== amountMinor) {
      return NextResponse.json({ error: "Lango payment details are not confirmed." }, { status: 409 });
    }
  } catch {
    return NextResponse.json({ error: "Could not reach Lango for payment confirmation." }, { status: 502 });
  }

  const { data: credit, error: creditError } = await db.rpc("pickit_lango_credit_deposit", {
    p_transaction_id: transaction.id,
    p_provider_reference: paymentId,
    p_paid_amount: amountMinor / 100,
    p_event_id: String(event.id),
    p_verification: {
      event: event.type, lango_payment_id: paymentId, lango_reference: reference,
      amount_minor: amountMinor, currency, environment: event.environment ?? null,
      verified_by: "lango_signed_webhook_and_api", verified_at: new Date().toISOString()
    }
  });
  if (creditError) {
    console.error("Lango wallet credit failed:", creditError.message);
    return NextResponse.json({ error: "Could not credit PickIt wallet." }, { status: 500 });
  }
  return NextResponse.json({ received: true, credited: Boolean(credit?.credited), duplicate: Boolean(credit?.duplicate) });
}
