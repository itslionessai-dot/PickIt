import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

function normalizeZimbabweNumber(value: unknown) {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (/^2637\d{8}$/.test(digits)) return digits;
  if (/^07\d{8}$/.test(digits)) return "263" + digits.slice(1);
  if (/^7\d{8}$/.test(digits)) return "263" + digits;
  return "";
}

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  if (process.env.LANGO_ENABLED !== "true") {
    return NextResponse.json({ error: "Lango deposits are not enabled yet." }, { status: 503 });
  }

  const baseUrl = process.env.LANGO_BASE_URL?.replace(/\/+$/, "");
  const secretKey = process.env.LANGO_SK?.trim() ?? "";
  const missing: string[] = [];
  if (!baseUrl) missing.push("LANGO_BASE_URL");
  if (!secretKey) missing.push("LANGO_SK");
  else if (!/^sk_(live|test)_/.test(secretKey)) missing.push("LANGO_SK (use a Lango sk_live_ or sk_test_ secret key, not pk_live_)");
  if (!process.env.LANGO_WEBHOOK_SECRET?.trim()) missing.push("LANGO_WEBHOOK_SECRET");
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) missing.push("SUPABASE_SERVICE_ROLE_KEY");
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) missing.push("NEXT_PUBLIC_SUPABASE_URL");
  if (missing.length) {
    return NextResponse.json({ error: "Deposit setup is incomplete: " + missing.join(", ") }, { status: 503 });
  }

  let body: { amount?: unknown; phone?: unknown; method?: unknown };
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }

  const amount = Number(body.amount);
  const msisdn = normalizeZimbabweNumber(body.phone);
  const method = String(body.method ?? "ecocash").toLowerCase();
  if (!Number.isFinite(amount) || amount < 1 || amount > 500 ||
      Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-8) {
    return NextResponse.json({ error: "Enter an amount between $1.00 and $500.00." }, { status: 400 });
  }
  if (!msisdn) return NextResponse.json({ error: "Enter a valid Zimbabwe mobile number, e.g. 0771234567." }, { status: 400 });
  if (!["ecocash", "onemoney", "innbucks"].includes(method)) {
    return NextResponse.json({ error: "Choose a supported mobile-money method." }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: profile, error: profileError } = await db.from("profiles")
    .select("status").eq("id", user.id).maybeSingle();
  if (profileError || !["active", "pending"].includes(profile?.status ?? "")) {
    return NextResponse.json({ error: "Your PickIt account is not eligible to deposit." }, { status: 403 });
  }

  const reference = "PIT-LG-" + randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase();
  const { data: transaction, error: insertError } = await db.from("wallet_transactions").insert({
    user_id: user.id, kind: "deposit", amount, status: "pending", reference, provider: "lango",
    metadata: { source: "lango_direct_api", currency: "USD", method, msisdn, created_by_user_id: user.id }
  }).select("id").single();
  if (insertError || !transaction) {
    return NextResponse.json({ error: "Could not create your PickIt deposit record." }, { status: 500 });
  }

  try {
    const response = await fetch(baseUrl + "/payments", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + secretKey,
        "Idempotency-Key": reference,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify({
        amount: Math.round(amount * 100), currency: "USD", method, reference,
        customer: { msisdn }
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(20000)
    });
    const result = await response.json().catch(() => ({}));
    const payment = result?.data ?? result?.payment ?? result;
    const paymentId = String(payment?.id ?? "");
    if (!response.ok || !paymentId) {
      // A provider response may describe a definitive validation failure. Keep uncertain states pending.
      if (response.status >= 400 && response.status < 500) {
        await db.from("wallet_transactions").update({
          status: "failed",
          metadata: { source: "lango_direct_api", method, msisdn, provider_http_status: response.status,
            provider_error: String(result?.error?.message ?? result?.message ?? "Lango rejected the payment request.").slice(0, 240) }
        }).eq("id", transaction.id);
        return NextResponse.json({ error: String(result?.error?.message ?? result?.message ?? "Lango rejected the payment request.") }, { status: 400 });
      }
      return NextResponse.json({ pending: true, reference, message: "Lango has not returned a final answer yet. Do not submit another deposit; check your phone and wallet history." });
    }

    await db.from("wallet_transactions").update({
      provider_reference: paymentId,
      metadata: { source: "lango_direct_api", currency: "USD", method, msisdn, lango_payment_id: paymentId,
        lango_status: String(payment?.status ?? "unknown") }
    }).eq("id", transaction.id);

    return NextResponse.json({
      pending: true, reference, payment_id: paymentId,
      status: String(payment?.status ?? "unknown"),
      message: "Payment request sent. Approve the prompt on your phone. Your PickIt balance updates only after Lango confirms payment."
    });
  } catch (error) {
    // A timeout is ambiguous: do not mark it failed and do not invite a second charge.
    console.error("Lango payment request outcome is uncertain:", error);
    return NextResponse.json({
      pending: true, reference,
      message: "The connection timed out while Lango was processing your request. Do not retry yet; check your phone and contact support with this reference."
    });
  }
}
