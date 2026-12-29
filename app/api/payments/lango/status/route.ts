import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isFailedLangoPayment, isFinalLangoPayment, langoRequest, unwrapLangoPayment } from "@/lib/lango";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const reference = new URL(request.url).searchParams.get("reference")?.trim() ?? "";
  if (!/^PKT-[A-Z0-9]{24}$/.test(reference)) {
    return NextResponse.json({ error: "A valid PickIt deposit reference is required." }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: transaction, error } = await db.from("wallet_transactions")
    .select("id,user_id,amount,status,reference,provider_reference,metadata")
    .eq("user_id", user.id)
    .eq("provider", "lango")
    .eq("kind", "deposit")
    .eq("reference", reference)
    .maybeSingle();

  if (error) return NextResponse.json({ error: "Could not read the deposit status." }, { status: 500 });
  if (!transaction) return NextResponse.json({ error: "Deposit not found." }, { status: 404 });
  if (transaction.status === "succeeded") return NextResponse.json({ status: "succeeded", credited: true });
  if (transaction.status !== "pending") return NextResponse.json({ status: transaction.status, credited: false });

  const paymentId = transaction.provider_reference || transaction.metadata?.lango_payment_id;
  if (!paymentId) {
    return NextResponse.json({ status: "pending", credited: false, message: "Lango has not returned a payment reference yet. Contact support before retrying." });
  }

  try {
    const payment = unwrapLangoPayment(await langoRequest<any>(`/payments/${encodeURIComponent(String(paymentId))}`));
    if (payment.id !== String(paymentId) || payment.reference !== transaction.reference ||
        String(payment.method ?? "").toLowerCase() !== "ecocash" ||
        payment.currency !== "USD" ||
        Number(payment.amount) !== Math.round(Number(transaction.amount) * 100)) {
      return NextResponse.json({ error: "Lango payment details do not match this PickIt deposit. Contact support." }, { status: 409 });
    }

    if (isFinalLangoPayment(payment.status)) {
      const { data: credit, error: creditError } = await db.rpc("pickit_lango_credit_deposit", {
        p_transaction_id: transaction.id,
        p_provider_reference: payment.id,
        p_paid_amount: Number(payment.amount) / 100,
        p_event_id: `status:${payment.id}:${payment.status}`,
        p_verification: {
          source: "authenticated_status_check",
          lango_status: payment.status,
          payment_id: payment.id,
          reference: payment.reference,
          amount_minor: payment.amount,
          currency: payment.currency,
          verified_at: new Date().toISOString()
        }
      });
      if (creditError) {
        console.error("Lango status wallet credit failed.", { transactionId: transaction.id, error: creditError.message });
        return NextResponse.json({ error: "Payment is confirmed but the wallet update is still being reconciled. Contact support if it does not update shortly." }, { status: 500 });
      }
      return NextResponse.json({ status: "succeeded", credited: Boolean(credit?.credited || credit?.duplicate), duplicate: Boolean(credit?.duplicate) });
    }

    if (isFailedLangoPayment(payment.status)) {
      await db.from("wallet_transactions")
        .update({ status: "failed", metadata: { ...(transaction.metadata ?? {}), lango_status: payment.status, status_checked_at: new Date().toISOString() } })
        .eq("id", transaction.id)
        .eq("status", "pending");
      return NextResponse.json({ status: "failed", credited: false });
    }

    return NextResponse.json({
      status: payment.status,
      credited: false,
      message: payment.status === "unknown" || payment.status === "unresolved"
        ? "Lango is still confirming the payment. Leave this deposit pending and check again shortly."
        : "Waiting for you to approve the EcoCash prompt."
    });
  } catch (error) {
    console.error("Lango status check failed.", { error: error instanceof Error ? error.message : "Unknown error" });
    return NextResponse.json({ error: "Could not retrieve the payment status from Lango. Your deposit remains pending." }, { status: 502 });
  }
}
