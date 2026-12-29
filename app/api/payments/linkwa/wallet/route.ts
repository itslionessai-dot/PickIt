import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

function findString(value: any, keys: string[]): string {
  if (!value || typeof value !== "object") return "";
  for (const key of keys) if (typeof value[key] === "string" && value[key].trim()) return value[key].trim();
  for (const child of Object.values(value)) {
    if (child && typeof child === "object") {
      const found = findString(child, keys);
      if (found) return found;
    }
  }
  return "";
}

function toInternationalZimbabwePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (/^2637[13745789]\d{7}$/.test(digits)) return digits;
  if (/^07[13745789]\d{7}$/.test(digits)) return "263" + digits.slice(1);
  if (/^7[13745789]\d{7}$/.test(digits)) return "263" + digits;
  return "";
}

export async function GET() {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const db = createAdminClient();
  const { data, error } = await db.from("linkwa_wallet_links")
    .select("status,phone_number").eq("user_id", user.id).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not check wallet link." }, { status: 500 });
  return NextResponse.json({ linked: data?.status === "active", phone_number: data?.phone_number ?? null });
}

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to link your wallet." }, { status: 401 });

  const baseUrl = process.env.LINKWA_BASE_URL?.replace(/\/+$/, "");
  const apiKey = process.env.LINKWA_API_KEY;
  if (!baseUrl || !apiKey) return NextResponse.json({ error: "Linkwa is not configured." }, { status: 503 });

  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const firstName = String(body.first_name ?? "").trim().slice(0, 80);
  const lastName = String(body.last_name ?? "").trim().slice(0, 80);
  const email = String(body.email ?? user.email ?? "").trim().toLowerCase().slice(0, 180);
  if (!firstName || !lastName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Enter your first name, last name and a valid email address." }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: profile, error: profileError } = await db.from("profiles")
    .select("status,econet_number,phone").eq("id", user.id).maybeSingle();
  if (profileError || profile?.status !== "active") return NextResponse.json({ error: "Your PickIt account must be active first." }, { status: 403 });
  const phone = toInternationalZimbabwePhone(String(profile.econet_number ?? profile.phone ?? ""));
  if (!phone) return NextResponse.json({ error: "Your PickIt profile needs a valid Zimbabwe mobile number before wallet linking." }, { status: 400 });

  const { data: existing } = await db.from("linkwa_wallet_links")
    .select("external_user_id,external_wallet_id,status").eq("user_id", user.id).maybeSingle();
  if (existing?.status === "active" && existing.external_user_id && existing.external_wallet_id) {
    return NextResponse.json({ linked: true, already_linked: true });
  }

  try {
    const headers = { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` };
    let externalUserId = existing?.external_user_id ?? "";
    if (!externalUserId) {
      const userResponse = await fetch(`${baseUrl}/users`, {
        method: "POST", headers,
        body: JSON.stringify({ first_name: firstName, last_name: lastName, phone_number: phone, email }),
        cache: "no-store"
      });
      const userResult = await userResponse.json().catch(() => ({}));
      externalUserId = findString(userResult, ["external_user_id"]);
      if (!userResponse.ok || !externalUserId) {
        return NextResponse.json({ error: String(userResult?.message ?? "Linkwa could not register this PickIt account.").slice(0, 220) }, { status: 502 });
      }
    }

    const { error: pendingSaveError } = await db.from("linkwa_wallet_links").upsert({
      user_id: user.id, external_user_id: externalUserId, external_wallet_id: null,
      phone_number: phone, status: "pending", updated_at: new Date().toISOString()
    }, { onConflict: "user_id" });
    if (pendingSaveError) throw pendingSaveError;

    const walletResponse = await fetch(`${baseUrl}/wallets`, {
      method: "POST", headers,
      body: JSON.stringify({ phone_number: phone, external_user_id: externalUserId }),
      cache: "no-store"
    });
    const walletResult = await walletResponse.json().catch(() => ({}));
    const externalWalletId = findString(walletResult, ["external_wallet_id"]);
    if (!walletResponse.ok || !externalWalletId) {
      if (walletResult?.requires_registration) {
        return NextResponse.json({
          requires_registration: true,
          error: "This number is not registered on SmileCash yet. It needs Linkwa's identity and OTP onboarding before it can receive payouts."
        }, { status: 422 });
      }
      return NextResponse.json({ error: String(walletResult?.message ?? "Linkwa could not link a wallet. Confirm that the mobile number has an eligible Linkwa wallet.").slice(0, 240) }, { status: 502 });
    }

    const { error: saveError } = await db.from("linkwa_wallet_links").upsert({
      user_id: user.id, external_user_id: externalUserId, external_wallet_id: externalWalletId,
      phone_number: phone, status: "active", updated_at: new Date().toISOString()
    }, { onConflict: "user_id" });
    if (saveError) throw saveError;
    return NextResponse.json({ linked: true });
  } catch (error) {
    console.error("Linkwa wallet linking failed:", error);
    return NextResponse.json({ error: "Could not complete wallet linking. Please retry or contact support." }, { status: 502 });
  }
}
