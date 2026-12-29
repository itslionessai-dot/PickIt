import { NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { initialBoard } from "@/lib/checkers-international";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function makeCode() { return Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join(""); }

export async function GET() {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const db = createAdminClient();
  const nowDate = new Date();
  const now = nowDate.toISOString();
  const { data: dueGames } = await db.from("checkers_scheduled_games").select("id,status,scheduled_at,ready_deadline_at,creator_ready,opponent_ready,turn_expires_at,current_turn,creator_id,opponent_id,turn_number")
    .in("status", ["scheduled", "active"]).not("opponent_id", "is", null);
  for (const game of dueGames ?? []) {
    if (game.status === "scheduled" && game.ready_deadline_at && new Date(game.ready_deadline_at).getTime() < nowDate.getTime() && (!game.creator_ready || !game.opponent_ready)) {
      await db.from("checkers_scheduled_games").update({ status: "cancelled", updated_at: now }).eq("id", game.id).eq("status", "scheduled");
    } else if (game.status === "active" && game.turn_expires_at && new Date(game.turn_expires_at).getTime() <= nowDate.getTime()) {
      const winnerId = game.current_turn === "red" ? game.opponent_id : game.creator_id;
      await db.from("checkers_scheduled_games").update({ status: "completed", winner_id: winnerId, completed_at: now, updated_at: now }).eq("id", game.id).eq("turn_number", game.turn_number).eq("status", "active");
    }
  }
  const { data, error } = await db.from("checkers_scheduled_games").select("*")
    .or(`status.in.(open,scheduled,active),creator_id.eq.${user.id},opponent_id.eq.${user.id}`)
    .order("scheduled_at", { ascending: true }).limit(50);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const ids = Array.from(new Set((data ?? []).flatMap((g: any) => [g.creator_id, g.opponent_id].filter(Boolean))));
  const { data: profiles } = ids.length ? await db.from("profiles").select("id,username").in("id", ids) : { data: [] as any[] };
  const names = new Map((profiles ?? []).map((p: any) => [p.id, p.username]));
  const games = (data ?? []).map((g: any) => ({ ...g, creator_name: names.get(g.creator_id) ?? "Player", opponent_name: g.opponent_id ? names.get(g.opponent_id) ?? "Player" : null, can_start: Boolean(g.opponent_id && g.scheduled_at <= now && ["scheduled","active"].includes(g.status)) }));
  return NextResponse.json({ games });
}

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const db = createAdminClient();
  const { data: profile } = await db.from("profiles").select("status").eq("id", user.id).maybeSingle();
  if (profile?.status !== "active") return NextResponse.json({ error: "Your account must be active to schedule a game." }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const title = String(body.title ?? "Scheduled Checkers Match").trim().slice(0, 70) || "Scheduled Checkers Match";
  const scheduledAt = new Date(String(body.scheduledAt ?? ""));
  const now = Date.now();
  if (!Number.isFinite(scheduledAt.getTime()) || scheduledAt.getTime() < now + 5 * 60_000 || scheduledAt.getTime() > now + 30 * 24 * 60 * 60_000) {
    return NextResponse.json({ error: "Choose a time at least 5 minutes from now and within the next 30 days." }, { status: 400 });
  }
  let inserted: any = null;
  for (let i = 0; i < 5 && !inserted; i++) {
    const code = makeCode();
    const { data, error } = await db.from("checkers_scheduled_games").insert({
      code, creator_id: user.id, title, scheduled_at: scheduledAt.toISOString(),
      status: "open", board: initialBoard(), current_turn: "red"
    }).select("*").single();
    if (!error) inserted = data;
    else if (error.code !== "23505") return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (!inserted) return NextResponse.json({ error: "Could not generate a game code. Please try again." }, { status: 500 });
  return NextResponse.json({ game: inserted, message: "Game scheduled. Share the code with your opponent." });
}
