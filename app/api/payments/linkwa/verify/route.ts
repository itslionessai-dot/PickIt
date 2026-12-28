import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in again to verify your PickIt payment." }, { status: 401 });

  const url = new URL(request.url);
  const shortUrl = (url.searchParams.get("short_url") ?? "").trim();
  const paymentReference = (url.searchParams.get("payment_reference") ?? "").trim();

  if (
    !/^[A-Za-z0-9_-]{1,120}$/.test(shortUrl) ||
    !/^[A-Za-z0-9-]{16,100}$/.test(paymentReference)
  ) {
    return NextResponse.json({ error: "The Linkwa return details are incomplete or invalid." }, { status: 400 });
  }

  const baseUrl = process.env.LINKWA_BASE_URL?.replace(/\/+$/, "");
  const apiKey = process.env.LINKWA_API_KEY;
  if (!baseUrl || !apiKey) {
    return NextResponse.json({ error: "Linkwa verification is not configured." }, { status: 503 });
  }

  const db = createAdminClient();
  const { data: transaction, error: lookupError } = await db
    .from("wallet_transactions")
    .select("id,user_id,amount,status,reference,provider_reference,metadata")
    .eq("user_id", user.id)
    .eq("provider", "linkwa")
    .eq("kind", "deposit")
    .contains("metadata", { short_url: shortUrl })
    .maybeSingle();

  if (lookupError || !transaction) {
    return NextResponse.json({ error: "No matching PickIt deposit was found for this Linkwa checkout." }, { status: 404 });
  }

  if (transaction.status === "succeeded") {
    if (transaction.provider_reference === paymentReference) {
      return NextResponse.json({ status: "PAID", credited: false, duplicate: true });
    }
    return NextResponse.json({ error: "This deposit has already been completed." }, { status: 409 });
  }

  if (transaction.status !== "pending") {
    return NextResponse.json({ status: transaction.status.toUpperCase(), credited: false });
  }

  try {
    const statusUrl =
      `${baseUrl}/payment-links/${encodeURIComponent(shortUrl)}/payments/${encodeURIComponent(paymentReference)}/status`;
    const response = await fetch(statusUrl, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      cache: "no-store"
    });
    const payment = await response.json().catch(() => ({}));

    if (!response.ok) {
      return NextResponse.json({ error: "Linkwa could not verify this payment yet. Please try again." }, { status: 502 });
    }

    const status = String(payment?.status ?? "").toUpperCase();
    if (payment?.payment_reference && payment.payment_reference !== paymentReference) {
      return NextResponse.json({ error: "Linkwa returned a different payment reference." }, { status: 409 });
    }
    if (payment?.short_url && payment.short_url !== shortUrl) {
      return NextResponse.json({ error: "Linkwa returned a different payment link reference." }, { status: 409 });
    }

    if (status === "PENDING") {
      return NextResponse.json({ status: "PENDING", credited: false });
    }

    if (status === "FAILED") {
      await db.from("wallet_transactions")
        .update({ status: "failed", metadata: { ...transaction.metadata, linkwa_status: "FAILED" } })
        .eq("id", transaction.id)
        .eq("status", "pending");
      return NextResponse.json({ status: "FAILED", credited: false });
    }

    if (status !== "PAID") {
      return NextResponse.json({ error: "Linkwa returned an unrecognised payment status." }, { status: 502 });
    }

    const paidAmount = Number(payment?.amount);
    const currencyCode = String(payment?.currency_code ?? "").toUpperCase();
    if (
      currencyCode !== "USD" ||
      !Number.isFinite(paidAmount) ||
      Math.round(paidAmount * 100) !== Math.round(Number(transaction.amount) * 100)
    ) {
      return NextResponse.json({ error: "The confirmed payment amount or currency does not match this PickIt deposit. Contact support." }, { status: 409 });
    }

    const { data: creditResult, error: creditError } = await db.rpc("pickit_linkwa_credit_deposit", {
      p_transaction_id: transaction.id,
      p_provider_reference: paymentReference,
      p_paid_amount: paidAmount,
      p_verification: {
        short_url: shortUrl,
        payment_reference: paymentReference,
        amount: paidAmount,
        currency_code: currencyCode,
        payment_date_time: payment?.payment_date_time ?? null,
        linkwa_status: "PAID"
      }
    });

    if (creditError) {
      return NextResponse.json({ error: "Linkwa confirmed payment, but PickIt could not update the wallet. Contact support with your payment reference." }, { status: 500 });
    }

    return NextResponse.json({
      status: "PAID",
      credited: Boolean(creditResult?.credited),
      duplicate: Boolean(creditResult?.duplicate)
    });
  } catch {
    return NextResponse.json({ error: "Could not verify the Linkwa payment. Please try again." }, { status: 502 });
  }
}
