import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const db = createAdminClient();
  const { data: round, error: roundError } = await db.rpc("pickit_lucky_cards_current");
  if (roundError || !round?.id) return NextResponse.json({ error: "Lucky Cards round engine is unavailable." }, { status: 503 });

  const [{ data: bets, error: betsError }, { data: profile }, { data: recentRounds }] = await Promise.all([
    db.from("pickit_lucky_card_bets").select("id,user_id,side,stake,payout,result,created_at").eq("round_id", round.id).order("created_at", { ascending: true }),
    db.from("profiles").select("wallet_balance").eq("id", user.id).maybeSingle(),
    db.from("pickit_lucky_card_rounds").select("id,round_number,winning_side,card_rank,card_suit,completed_at").eq("phase", "completed").order("round_number", { ascending: false }).limit(5)
  ]);
  if (betsError) return NextResponse.json({ error: "Could not load this round's entries." }, { status: 500 });

  const recentIds = (recentRounds ?? []).map((item: any) => item.id);
  const { data: recentBets } = recentIds.length
    ? await db.from("pickit_lucky_card_bets").select("round_id,user_id,side,stake,payout,result").in("round_id", recentIds).eq("result", "won").order("payout", { ascending: false })
    : { data: [] as any[] };
  const ids = Array.from(new Set([...(bets ?? []).map((b: any) => b.user_id), ...(recentBets ?? []).map((b: any) => b.user_id)]));
  const { data: players } = ids.length ? await db.from("profiles").select("id,username").in("id", ids) : { data: [] as any[] };
  const names = new Map((players ?? []).map((p: any) => [p.id, p.username]));
  const decorate = (bet: any) => ({ ...bet, username: names.get(bet.user_id) ?? "Player", mine: bet.user_id === user.id });
  return NextResponse.json({
    round,
    bets: (bets ?? []).map(decorate),
    balance: Number(profile?.wallet_balance ?? 0),
    myBet: (bets ?? []).find((b: any) => b.user_id === user.id) ?? null,
    recentWinners: (recentBets ?? []).slice(0, 8).map(decorate),
    recentRounds: recentRounds ?? []
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const side = String(body.side ?? "");
  const stake = Number(body.stake);
  if (!["red", "black"].includes(side) || !Number.isFinite(stake)) {
    return NextResponse.json({ error: "Choose a side and a valid stake." }, { status: 400 });
  }
  const db = createAdminClient();
  const { data, error } = await db.rpc("pickit_lucky_cards_place_bet", {
    p_user_id: user.id, p_side: side, p_stake: stake
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 409 });
  return NextResponse.json(data);
}
