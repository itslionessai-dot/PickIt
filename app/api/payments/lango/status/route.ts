import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to check this deposit." }, { status: 401 });
  const reference = new URL(request.url).searchParams.get("reference")?.trim() ?? "";
  if (!/^PIT-LG-[A-F0-9]{16}$/.test(reference)) {
    return NextResponse.json({ error: "Invalid deposit reference." }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: transaction, error } = await db.from("wallet_transactions")
    .select("id,reference,status,amount,provider_reference,created_at")
    .eq("user_id", user.id).eq("provider", "lango").eq("kind", "deposit")
    .eq("reference", reference).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not retrieve deposit status." }, { status: 500 });
  if (!transaction) return NextResponse.json({ error: "Deposit reference not found." }, { status: 404 });

  let status = transaction.status;
  if (status === "pending" && transaction.provider_reference && process.env.LANGO_BASE_URL && process.env.LANGO_SK) {
    const baseUrl = process.env.LANGO_BASE_URL.replace(/\/+$/, "");
    try {
      const response = await fetch(baseUrl + "/payments/" + encodeURIComponent(transaction.provider_reference), {
        headers: { Authorization: "Bearer " + process.env.LANGO_SK, Accept: "application/json" },
        cache: "no-store", signal: AbortSignal.timeout(8000)
      });
      const payload = await response.json().catch(() => ({}));
      const payment = payload?.data ?? payload?.payment ?? payload;
      const providerStatus = String(payment?.status ?? "").toLowerCase();
      const identityMatches = String(payment?.id ?? "") === transaction.provider_reference &&
        String(payment?.reference ?? "") === reference &&
        String(payment?.currency ?? "").toUpperCase() === "USD" &&
        Number(payment?.amount) === Math.round(Number(transaction.amount) * 100);

      if (response.ok && providerStatus === "completed" && identityMatches) {
        const { error: creditError } = await db.rpc("pickit_lango_credit_deposit", {
          p_transaction_id: transaction.id,
          p_provider_reference: transaction.provider_reference,
          p_paid_amount: Number(transaction.amount),
          p_event_id: "reconcile_" + transaction.provider_reference,
          p_verification: {
            event: "payment.succeeded", lango_payment_id: transaction.provider_reference,
            lango_reference: reference, currency: "USD", amount_minor: Math.round(Number(transaction.amount) * 100),
            verified_by: "authenticated_status_poll_and_lango_api", verified_at: new Date().toISOString()
          }
        });
        if (!creditError) status = "succeeded";
        else console.error("Lango status reconciliation credit failed:", creditError.message);
      } else if (response.ok && identityMatches && ["failed", "expired"].includes(providerStatus)) {
        await db.from("wallet_transactions").update({
          status: "failed",
          metadata: { provider_status: providerStatus, verified_by: "lango_payment_lookup", verified_at: new Date().toISOString() }
        }).eq("id", transaction.id).eq("status", "pending");
        status = "failed";
      }
    } catch (error) {
      console.warn("Lango status lookup is temporarily unavailable:", error);
    }
  }

  return NextResponse.json({
    reference,
    amount: Number(transaction.amount),
    status: status === "succeeded" ? "succeeded" : status === "failed" ? "failed" : "pending",
    created_at: transaction.created_at
  }, { headers: { "Cache-Control": "no-store" } });
}
