import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { langoBaseUrl, langoIsEnabled, unwrapLangoPayment, type LangoPayment } from "@/lib/lango";

export const runtime = "nodejs";

const MIN_DEPOSIT = 1;
const MAX_DEPOSIT = 500;

function normalizeEconet(value: unknown) {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.startsWith("263")) digits = "0" + digits.slice(3);
  if (!digits.startsWith("0") && /^[78]/.test(digits)) digits = "0" + digits;
  if (!/^07[78]\d{7}$/.test(digits)) return null;
  return "263" + digits.slice(1);
}

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  if (!langoIsEnabled()) {
    return NextResponse.json({ error: "Lango deposits are not enabled yet. Payment configuration and verification are still being completed." }, { status: 503 });
  }

  let body: { amount?: unknown; msisdn?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount < MIN_DEPOSIT || amount > MAX_DEPOSIT ||
      Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-8) {
    return NextResponse.json({ error: "Enter a deposit between $1.00 and $500.00, with no more than two decimal places." }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: profile, error: profileError } = await db
    .from("profiles")
    .select("status,econet_number,phone,username")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile) {
    return NextResponse.json({ error: "PickIt profile could not be loaded." }, { status: 403 });
  }

  const msisdn = normalizeEconet(body.msisdn || profile.econet_number || profile.phone);
  if (!msisdn) {
    return NextResponse.json({ error: "Enter a valid Econet number beginning 077 or 078." }, { status: 400 });
  }

  // Never create a second charge while this player already has an unresolved deposit.
  const { data: existingPending, error: pendingError } = await db.from("wallet_transactions")
    .select("reference,provider_reference,metadata")
    .eq("user_id", user.id)
    .eq("provider", "lango")
    .eq("kind", "deposit")
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (pendingError) {
    return NextResponse.json({ error: "Could not check for an existing pending deposit." }, { status: 500 });
  }
  if (existingPending) {
    return NextResponse.json({
      transaction_reference: existingPending.reference,
      payment_id: existingPending.provider_reference ?? existingPending.metadata?.lango_payment_id ?? null,
      status: existingPending.metadata?.lango_status ?? "pending",
      message: "You already have a deposit awaiting confirmation. Do not start another payment; check the existing deposit status first."
    });
  }

  const baseUrl = langoBaseUrl();
  try {
    const methodsResponse = await fetch(`${baseUrl}/v1/payment-methods?currency=USD`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });
    const methodsBody = await methodsResponse.json().catch(() => ({})) as any;
    const ecocash = (methodsBody?.data ?? []).find((method: any) =>
      method?.method === "ecocash" &&
      method?.available === true &&
      method?.status === "active" &&
      Array.isArray(method?.currencies) &&
      method.currencies.includes("USD")
    );
    if (!methodsResponse.ok || !ecocash) {
      return NextResponse.json({ error: "EcoCash is not currently available through Lango for USD deposits." }, { status: 503 });
    }
  } catch {
    return NextResponse.json({ error: "Could not check Lango payment-method availability. Please try again." }, { status: 502 });
  }

  const localReference = `PKT-${randomUUID().replace(/-/g, "").slice(0, 24).toUpperCase()}`;
  const { data: transaction, error: insertError } = await db
    .from("wallet_transactions")
    .insert({
      user_id: user.id,
      kind: "deposit",
      amount,
      status: "pending",
      reference: localReference,
      provider: "lango",
      metadata: {
        source: "lango_ecocash_push",
        currency_code: "USD",
        created_by_user_id: user.id,
        customer_msisdn: msisdn
      }
    })
    .select("id")
    .single();

  if (insertError || !transaction) {
    if (insertError?.code === "23505") {
      const { data: duplicatePending } = await db.from("wallet_transactions")
        .select("reference,provider_reference,metadata")
        .eq("user_id", user.id)
        .eq("provider", "lango")
        .eq("kind", "deposit")
        .eq("status", "pending")
        .maybeSingle();
      if (duplicatePending) {
        return NextResponse.json({
          transaction_reference: duplicatePending.reference,
          payment_id: duplicatePending.provider_reference ?? duplicatePending.metadata?.lango_payment_id ?? null,
          status: duplicatePending.metadata?.lango_status ?? "pending",
          message: "You already have a deposit awaiting confirmation. Do not start another payment; check the existing deposit status first."
        });
      }
    }
    return NextResponse.json({ error: "Could not create your PickIt deposit record." }, { status: 500 });
  }

  const payload = {
    amount: Math.round(amount * 100),
    currency: "USD",
    method: "ecocash",
    reference: localReference,
    customer: { msisdn },
    return_url: `https://www.pickit.co.zw/payment-return?reference=${encodeURIComponent(localReference)}`,
    description: `PickIt wallet deposit ${localReference}`,
    metadata: {
      pickit_transaction_id: transaction.id,
      pickit_user_id: user.id,
      pickit_reference: localReference
    }
  };

  try {
    const response = await fetch(`${baseUrl}/v1/payments`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.LANGO_SK}`,
        "Idempotency-Key": localReference
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(20000)
    });
    const result = await response.json().catch(() => ({})) as any;

    if (!response.ok) {
      const requestId = result?.error?.request_id ?? null;
      if ([400, 401, 403, 404, 422].includes(response.status)) {
        await db.from("wallet_transactions")
          .update({ status: "failed", metadata: { source: "lango_ecocash_push", currency_code: "USD", provider_error_status: response.status, provider_request_id: requestId } })
          .eq("id", transaction.id)
          .eq("status", "pending");
      } else {
        await db.from("wallet_transactions")
          .update({ metadata: { ...payload.metadata, source: "lango_ecocash_push", currency_code: "USD", provider_request_id: requestId, provider_response_uncertain: true } })
          .eq("id", transaction.id);
      }
      return NextResponse.json({
        error: response.status >= 500
          ? "Lango could not confirm whether the payment request was created. Do not retry with a new payment; contact PickIt support with this reference."
          : String(result?.error?.message ?? "Lango could not start the EcoCash payment."),
        transaction_reference: localReference,
        request_id: requestId
      }, { status: response.status >= 500 ? 502 : 400 });
    }

    let payment: LangoPayment;
    try {
      payment = unwrapLangoPayment(result);
    } catch {
      return NextResponse.json({
        error: "Lango returned an incomplete response. Do not create another deposit; contact support with this reference.",
        transaction_reference: localReference
      }, { status: 502 });
    }

    if (payment.reference !== localReference || payment.currency !== "USD" ||
        String(payment.method ?? "").toLowerCase() !== "ecocash" ||
        Number(payment.amount) !== Math.round(amount * 100) || !payment.id) {
      console.error("Lango create-payment response did not match the PickIt request.", { transactionId: transaction.id });
      return NextResponse.json({
        error: "Lango returned payment details that do not match this deposit. Do not pay; contact support.",
        transaction_reference: localReference
      }, { status: 502 });
    }

    // Keep this update narrow: a very fast webhook may already have stored
    // verification metadata and marked the transaction succeeded.
    const { error: updateError } = await db.from("wallet_transactions")
      .update({ provider_reference: payment.id })
      .eq("id", transaction.id);

    if (updateError) {
      console.error("Could not save Lango payment id to PickIt transaction.", { transactionId: transaction.id });
      return NextResponse.json({
        error: "The EcoCash request was created but PickIt could not save its payment reference. Do not pay again; contact support.",
        transaction_reference: localReference
      }, { status: 500 });
    }

    return NextResponse.json({
      transaction_reference: localReference,
      payment_id: payment.id,
      status: payment.status,
      customer_msisdn_masked: payment.customer_msisdn_masked ?? null,
      message: "EcoCash payment request sent. Approve the prompt on your phone. PickIt will credit your wallet only after Lango confirms the payment."
    });
  } catch (error) {
    console.error("Lango create-payment request failed.", {
      transactionId: transaction.id,
      error: error instanceof Error ? error.message : "Unknown error"
    });
    await db.from("wallet_transactions")
      .update({ metadata: { ...payload.metadata, source: "lango_ecocash_push", currency_code: "USD", provider_response_uncertain: true } })
      .eq("id", transaction.id);
    return NextResponse.json({
      error: "The connection to Lango was interrupted. The payment request may still be processing. Do not create another deposit; contact support with this reference.",
      transaction_reference: localReference
    }, { status: 502 });
  }
}
