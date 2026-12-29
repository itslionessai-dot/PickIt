import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

function normalizeEconet(value: unknown) {
  let digits = String(value ?? "").replace(/\\D/g, "");
  if (digits.startsWith("263")) digits = "0" + digits.slice(3);
  if (!digits.startsWith("0") && /^[78]/.test(digits)) digits = "0" + digits;
  if (!/^07[78]\\d{7}$/.test(digits)) return null;
  return "263" + digits.slice(1);
}

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to request a withdrawal." }, { status: 401 });
  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const amount = Number(body.amount);
  const method = String(body.destination_method ?? "EcoCash");
  const destination = normalizeEconet(body.destination_number);
  if (!Number.isFinite(amount) || amount < 1 || amount > 500 || Math.round(amount * 100) !== amount * 100) {
    return NextResponse.json({ error: "Enter a withdrawal amount between $1.00 and $500.00." }, { status: 400 });
  }
  if (method !== "EcoCash") return NextResponse.json({ error: "PickIt supports EcoCash withdrawals only." }, { status: 400 });
  if (!destination) return NextResponse.json({ error: "Enter a valid Econet number beginning 077 or 078." }, { status: 400 });

  const db = createAdminClient();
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
