import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { langoIsEnabled } from "@/lib/lango";

export const runtime = "nodejs";

const METHODS = ["EcoCash", "OneMoney", "InnBucks", "SmileCash", "Bank transfer", "Other"];

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to request a withdrawal." }, { status: 401 });
  if (!langoIsEnabled()) {
    return NextResponse.json({ error: "Wallet withdrawals are paused until the Lango payment configuration has been verified and enabled." }, { status: 503 });
  }

  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const amount = Number(body.amount);
  const method = String(body.destination_method ?? "");
  const destination = String(body.destination_number ?? "").trim();
  if (!Number.isFinite(amount) || amount < 1 || amount > 500 || Math.round(amount * 100) !== amount * 100) {
    return NextResponse.json({ error: "Enter a withdrawal amount between $1.00 and $500.00." }, { status: 400 });
  }
  if (!METHODS.includes(method)) return NextResponse.json({ error: "Choose a valid payout method." }, { status: 400 });
  if (destination.length < 5 || destination.length > 80) return NextResponse.json({ error: "Enter valid payout destination details." }, { status: 400 });

  const db = createAdminClient();
  const { data: profile, error: profileError } = await db.from("profiles").select("status").eq("id", user.id).maybeSingle();
  if (profileError || profile?.status !== "active") return NextResponse.json({ error: "Your PickIt account must be active." }, { status: 403 });

  const { data, error } = await db.rpc("pickit_manual_request_withdrawal", {
    p_user_id: user.id,
    p_amount: amount,
    p_destination_method: method,
    p_destination_number: destination
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({
    requested: true,
    reference: data?.reference,
    reserved_amount: data?.reserved_amount,
    available_balance_after_reservation: data?.available_balance_after_reservation,
    status: "pending_manual_payment",
    message: "Your withdrawal request is pending manual processing."
  });
}
