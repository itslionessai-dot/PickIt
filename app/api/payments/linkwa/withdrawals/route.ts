import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

function toInternationalZimbabwePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (/^2637[13745789]\d{7}$/.test(digits)) return digits;
  if (/^07[13745789]\d{7}$/.test(digits)) return "263" + digits.slice(1);
  if (/^7[13745789]\d{7}$/.test(digits)) return "263" + digits;
  return "";
}

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to request a withdrawal." }, { status: 401 });
  if (process.env.LINKWA_ENABLED !== "true" || process.env.REAL_MONEY_FEATURES_ENABLED !== "true") {
    return NextResponse.json({ error: "Wallet withdrawals are not enabled yet." }, { status: 503 });
  }
  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount < 1 || amount > 500 || Math.round(amount * 100) !== amount * 100) {
    return NextResponse.json({ error: "Enter a withdrawal amount between $1.00 and $500.00." }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: profile, error } = await db.from("profiles")
    .select("status,econet_number,phone").eq("id", user.id).maybeSingle();
  if (error || profile?.status !== "active") return NextResponse.json({ error: "Your PickIt account must be active." }, { status: 403 });
  const phone = toInternationalZimbabwePhone(String(profile.econet_number ?? profile.phone ?? ""));
  if (!phone) return NextResponse.json({ error: "Add a valid Zimbabwe mobile number to your PickIt profile first." }, { status: 400 });

  const { data, error: reserveError } = await db.rpc("pickit_linkwa_request_withdrawal", {
    p_user_id: user.id, p_amount: amount, p_mobile_number: phone
  });
  if (reserveError) return NextResponse.json({ error: reserveError.message }, { status: 400 });
  return NextResponse.json({
    requested: true,
    reference: data?.reference,
    reserved_amount: data?.reserved_amount,
    available_balance_after_reservation: data?.available_balance_after_reservation,
    status: "pending_admin_approval"
  });
}
