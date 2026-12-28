import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const SITE_URL = "https://pickit.co.zw";
const MIN_DEPOSIT = 1;
const MAX_DEPOSIT = 500;

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  if (
    process.env.LINKWA_ENABLED !== "true" ||
    process.env.REAL_MONEY_FEATURES_ENABLED !== "true"
  ) {
    return NextResponse.json({ error: "Linkwa deposits are not enabled yet." }, { status: 503 });
  }

  const baseUrl = process.env.LINKWA_BASE_URL?.replace(/\/+$/, "");
  const apiKey = process.env.LINKWA_API_KEY;
  if (!baseUrl || !apiKey) {
    return NextResponse.json({ error: "Linkwa production configuration is incomplete." }, { status: 503 });
  }

  let body: { amount?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const amount = Number(body.amount);
  if (
    !Number.isFinite(amount) ||
    amount < MIN_DEPOSIT ||
    amount > MAX_DEPOSIT ||
    Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-8
  ) {
    return NextResponse.json({ error: "Enter a deposit between $1.00 and $500.00, with no more than two decimal places." }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: profile, error: profileError } = await db
    .from("profiles")
    .select("status,econet_number,phone,username")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || profile?.status !== "active") {
    return NextResponse.json({ error: "Your PickIt account must be active before depositing." }, { status: 403 });
  }

  const localReference = `LKW-${randomUUID()}`;
  const { data: transaction, error: insertError } = await db
    .from("wallet_transactions")
    .insert({
      user_id: user.id,
      kind: "deposit",
      amount,
      status: "pending",
      reference: localReference,
      provider: "linkwa",
      metadata: {
        source: "linkwa_checkout",
        currency_code: "USD",
        created_by_user_id: user.id
      }
    })
    .select("id")
    .single();

  if (insertError || !transaction) {
    return NextResponse.json({ error: "Could not create your PickIt deposit record." }, { status: 500 });
  }

  const payload = {
    amount,
    currency_code: "USD",
    payment_link_name: "PickIt Wallet Deposit",
    item_type: "service",
    description: `PickIt wallet deposit ${localReference}`,
    return_url: `${SITE_URL}/payment-return`,
    stock: 1
  };

  try {
    const response = await fetch(`${baseUrl}/payment-links`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(payload),
      cache: "no-store"
    });

    const result = await response.json().catch(() => ({}));
    const product = result?.product;
    const checkoutUrl = typeof product?.checkout_url === "string" ? product.checkout_url : "";
    const externalPaymentLinkId = typeof product?.external_payment_link_id === "string"
      ? product.external_payment_link_id
      : "";

    if (!response.ok || !checkoutUrl || !externalPaymentLinkId) {
      await db.from("wallet_transactions")
        .update({
          status: "failed",
          metadata: {
            source: "linkwa_checkout",
            currency_code: "USD",
            provider_error_status: response.status,
            provider_error: String(result?.message ?? "Linkwa did not return a valid checkout URL.").slice(0, 300)
          }
        })
        .eq("id", transaction.id);
      return NextResponse.json({ error: "Linkwa could not create the checkout link. Please try again or contact support." }, { status: 502 });
    }

    const checkout = new URL(checkoutUrl);
    const pathParts = checkout.pathname.split("/").filter(Boolean);
    const shortUrl = pathParts[pathParts.length - 1] ?? "";

    if (!/^https:$/i.test(checkout.protocol) || !(checkout.hostname === "linkwa.co.zw" || checkout.hostname.endsWith(".linkwa.co.zw")) || !shortUrl) {
      await db.from("wallet_transactions")
        .update({ status: "failed", metadata: { source: "linkwa_checkout", error: "Unexpected checkout URL." } })
        .eq("id", transaction.id);
      return NextResponse.json({ error: "Linkwa returned an unexpected checkout URL." }, { status: 502 });
    }

    const { error: updateError } = await db.from("wallet_transactions")
      .update({
        metadata: {
          source: "linkwa_checkout",
          currency_code: "USD",
          external_payment_link_id: externalPaymentLinkId,
          short_url: shortUrl,
          checkout_url: checkoutUrl
        }
      })
      .eq("id", transaction.id);

    if (updateError) {
      return NextResponse.json({ error: "The checkout was created, but PickIt could not save its reference. Contact support before paying." }, { status: 500 });
    }

    return NextResponse.json({
      checkout_url: checkoutUrl,
      transaction_reference: localReference
    });
  } catch {
    await db.from("wallet_transactions")
      .update({ status: "failed", metadata: { source: "linkwa_checkout", error: "Provider request failed." } })
      .eq("id", transaction.id);
    return NextResponse.json({ error: "Could not reach Linkwa. Please try again later." }, { status: 502 });
  }
}
