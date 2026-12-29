import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const db = createAdminClient();
  const [{ data: profile, error: profileError }, { data: lastSpin, error: spinError }] = await Promise.all([
    db.from("profiles").select("demo_balance,status").eq("id", user.id).maybeSingle(),
    db.from("pickit_daily_wheel_spins").select("reward,first_trial,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle()
  ]);
  if (profileError || spinError) return NextResponse.json({ error: "Daily wheel is not ready. Apply the latest PickIt migration." }, { status: 503 });
  const next = lastSpin ? new Date(new Date(lastSpin.created_at).getTime() + 86400000) : null;
  return NextResponse.json({
    balance: Number(profile?.demo_balance ?? 0),
    canSpin: !next || next.getTime() <= Date.now(),
    nextSpinAt: next?.toISOString() ?? null,
    lastSpin: lastSpin ? { reward: Number(lastSpin.reward), firstTrial: lastSpin.first_trial, createdAt: lastSpin.created_at } : null
  });
}

export async function POST() {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const db = createAdminClient();
  const { data, error } = await db.rpc("pickit_spin_daily_wheel", { p_user_id: user.id });
  if (error) return NextResponse.json({ error: error.message }, { status: 409 });
  if (!data?.ok) return NextResponse.json({ error: "Your next spin is not ready yet.", nextSpinAt: data?.next_spin_at, balance: data?.balance }, { status: 429 });
  return NextResponse.json({ reward: Number(data.reward), firstTrial: Boolean(data.first_trial), balance: Number(data.balance), nextSpinAt: data.next_spin_at });
}