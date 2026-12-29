import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isFailedLangoPayment, isFinalLangoPayment, langoRequest, unwrapLangoPayment, verifyLangoSignature } from "@/lib/lango";

export const runtime = "nodejs";

type LangoEvent = {
  id?: string;
  type?: string;
  payload?: Record<string, any>;
  created_at?: string;
};

export async function POST(request: Request) {
  const secret = process.env.LANGO_WEBHOOK_SECRET;
  if (!secret) {
    console.error("Lango webhook secret is not configured.");
    return NextResponse.json({ error: "Webhook is not configured." }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get("Lango-Signature") ?? "";
  if (!signature || !verifyLangoSignature(rawBody, signature, secret)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let event: LangoEvent;
  try {
    event = JSON.parse(rawBody) as LangoEvent;
  } catch {
    return NextResponse.json({ error: "Invalid webhook JSON." }, { status: 400 });
  }

  if (!event.id || !event.type || !event.payload) {
    return NextResponse.json({ error: "Webhook event is missing required fields." }, { status: 400 });
  }
  if (!["payment.succeeded", "payment.failed", "payment.expired", "payment.unresolved"].includes(event.type)) {
    return NextResponse.json({ received: true, ignored: true });
  }

  const nestedPayment = event.payload.payment ?? event.payload.data;
  const payload = nestedPayment && typeof nestedPayment === "object" ? nestedPayment : event.payload;
  const paymentId = String(payload.id ?? payload.payment_id ?? "").trim();
  if (!paymentId) return NextResponse.json({ error: "Webhook does not include a payment id." }, { status: 400 });

  try {
    const payment = unwrapLangoPayment(await langoRequest<any>(`/payments/${encodeURIComponent(paymentId)}`));
    const db = createAdminClient();

    if (payment.id !== paymentId) {
      return NextResponse.json({ error: "Lango returned a different payment id." }, { status: 409 });
    }

    if (isFailedLangoPayment(payment.status)) {
      await db.from("wallet_transactions")
        .update({ status: "failed", metadata: { lango_status: payment.status, lango_event_id: event.id, updated_from_webhook_at: new Date().toISOString() } })
        .eq("provider", "lango")
        .eq("kind", "deposit")
        .eq("reference", payment.reference)
        .eq("status", "pending");
      return NextResponse.json({ received: true, failed: true });
    }

    if (!isFinalLangoPayment(payment.status)) {
      // A success/failure event can arrive slightly before the read API exposes
      // its terminal state. Ask Lango to retry rather than acknowledging and
      // potentially losing the only event that should settle the wallet.
      if (event.type !== "payment.unresolved") {
        return NextResponse.json(
          { error: "Lango has not exposed the final payment status yet. Please retry this webhook." },
          { status: 503 }
        );
      }
      return NextResponse.json({ received: true, pending: true, lango_status: payment.status });
    }

    if (String(payment.method ?? "").toLowerCase() !== "ecocash") {
      return NextResponse.json({ error: "Verified payment was not made through EcoCash." }, { status: 409 });
    }
    if (payment.currency !== "USD" || !Number.isInteger(Number(payment.amount)) || Number(payment.amount) <= 0 || !payment.reference) {
      return NextResponse.json({ error: "Verified Lango payment details are incomplete or invalid." }, { status: 400 });
    }

    const { data: transaction, error: lookupError } = await db.from("wallet_transactions")
      .select("id,user_id,amount,status,reference,provider_reference,metadata")
      .eq("provider", "lango")
      .eq("kind", "deposit")
      .eq("reference", payment.reference)
      .maybeSingle();

    if (lookupError) {
      console.error("Lango webhook transaction lookup failed.", { eventId: event.id, error: lookupError.message });
      return NextResponse.json({ error: "Could not locate the PickIt deposit." }, { status: 500 });
    }
    if (!transaction) return NextResponse.json({ error: "No matching PickIt deposit." }, { status: 404 });

    if (transaction.provider_reference && transaction.provider_reference !== payment.id) {
      return NextResponse.json({ error: "This deposit is already linked to a different Lango payment." }, { status: 409 });
    }
    if (Math.round(Number(transaction.amount) * 100) !== Number(payment.amount)) {
      console.error("Lango webhook amount mismatch.", { transactionId: transaction.id, eventId: event.id });
      return NextResponse.json({ error: "Lango payment amount does not match the PickIt deposit." }, { status: 409 });
    }

    const { data: credit, error: creditError } = await db.rpc("pickit_lango_credit_deposit", {
      p_transaction_id: transaction.id,
      p_provider_reference: payment.id,
      p_paid_amount: Number(payment.amount) / 100,
      p_event_id: event.id,
      p_verification: {
        source: "lango_signed_webhook_and_status_api",
        event_id: event.id,
        event_type: event.type,
        lango_status: payment.status,
        payment_id: payment.id,
        reference: payment.reference,
        amount_minor: payment.amount,
        currency: payment.currency,
        method: payment.method ?? "ecocash",
        verified_at: new Date().toISOString()
      }
    });

    if (creditError) {
      console.error("Lango webhook wallet credit failed.", { transactionId: transaction.id, eventId: event.id, error: creditError.message });
      return NextResponse.json({ error: "Could not credit the PickIt wallet." }, { status: 500 });
    }

    return NextResponse.json({
      received: true,
      credited: Boolean(credit?.credited),
      duplicate: Boolean(credit?.duplicate)
    });
  } catch (error) {
    console.error("Lango webhook reconciliation failed.", {
      eventId: event.id,
      error: error instanceof Error ? error.message : "Unknown error"
    });
    return NextResponse.json({ error: "Could not verify the Lango payment yet." }, { status: 502 });
  }
}
