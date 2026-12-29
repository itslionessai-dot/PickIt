import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

function roundState(rows: { side: string }[]) {
  const red = rows.filter(row => row.side === "red").length;
  const blue = rows.filter(row => row.side === "blue").length;
  let outcome = "awaiting";
  let winnerSide: string | null = null;
  if (red + blue === 0) outcome = "no_contest";
  else if (red === 0 || blue === 0) outcome = "one_sided";
  else if (red === blue) outcome = "draw";
  else { winnerSide = red < blue ? "red" : "blue"; outcome = "completed"; }
  return { red, blue, outcome, winnerSide };
}

export async function GET() {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const now = Date.now();
  const epochSeconds = now / 1000;
  const roundNo = Math.floor(now / 10_000);
  const elapsed = Math.floor((now % 10_000) / 1000);
  const secondsRemaining = 10 - elapsed;
  const db = createAdminClient();
  const [{ data: current }, { data: previous }] = await Promise.all([
    db.from("armwrestling_entries").select("side,user_id,practice_amount").eq("round_no", roundNo),
    db.from("armwrestling_entries").select("side").eq("round_no", roundNo - 1)
  ]);
  const currentRows = current ?? [];
  const previousRows = previous ?? [];
  const counts = roundState(currentRows);
  const previousOutcome = roundState(previousRows);
  return NextResponse.json({
    roundNo, secondsRemaining, frozen: secondsRemaining <= 3,
    redCount: counts.red, blueCount: counts.blue,
    myEntry: currentRows.find(row => row.user_id === user.id) ?? null,
    previousRound: { roundNo: roundNo - 1, ...previousOutcome }
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const db = createAdminClient();
  const { data: profile } = await db.from("profiles").select("status").eq("id", user.id).maybeSingle();
  if (profile?.status !== "active") {
    return NextResponse.json({ error: "Your account must be active to enter an online round." }, { status: 403 });
  }
  let body: { side?: unknown; amount?: unknown };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid round selection." }, { status: 400 });
  }
  const side = body.side === "red" || body.side === "blue" ? body.side : null;
  const amount = Number(body.amount);
  if (!side || ![1,5].includes(amount)) {
    return NextResponse.json({ error: "Choose Red or Blue and a $1 or $5 practice entry." }, { status: 400 });
  }
  const now = Date.now();
  const roundNo = Math.floor(now / 10_000);
  const secondsRemaining = 10 - Math.floor((now % 10_000) / 1000);
  if (secondsRemaining <= 3) {
    return NextResponse.json({ error: "Entries are frozen for this round. Wait for the next round." }, { status: 409 });
  }
  const { data: entry, error } = await db.from("armwrestling_entries").insert({
    round_no: roundNo, user_id: user.id, side, practice_amount: amount
  }).select("side,practice_amount,round_no").single();
  if (error) {
    if (error.code === "23505") return NextResponse.json({ error: "You have already entered this round." }, { status: 409 });
    return NextResponse.json({ error: "Could not save your round entry." }, { status: 500 });
  }
  return NextResponse.json({ entry, message: "Your practice entry is locked in. No money was deducted." });
}
