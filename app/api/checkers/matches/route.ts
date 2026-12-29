import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function GET() {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const db = createAdminClient();
  const { data: found, error } = await db.from("checkers_matches")
    .select("*")
    .or("red_player_id.eq." + user.id + ",black_player_id.eq." + user.id)
    .in("status", ["waiting", "active", "completed"])
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "Could not load your checkers match." }, { status: 500 });
  if (!found) return NextResponse.json({ match: null });
  let match = found;
  if (match.status === "active" && match.turn_expires_at && new Date(match.turn_expires_at).getTime() <= Date.now()) {
    const winnerId = match.current_turn === "red" ? match.black_player_id : match.red_player_id;
    const { data: expired } = await db.from("checkers_matches").update({
      status: "completed", winner_id: winnerId, completed_at: new Date().toISOString(),
      turn_expires_at: null, updated_at: new Date().toISOString()
    }).eq("id", match.id).eq("updated_at", match.updated_at).select("*").maybeSingle();
    if (expired) match = expired;
  }
  const ids = [match.red_player_id, match.black_player_id].filter(Boolean);
  const { data: players } = await db.from("profiles").select("id,username").in("id", ids);
  return NextResponse.json({
    match,
    players: players ?? [],
    mySide: match.red_player_id === user.id ? "red" : "black"
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST() {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const db = createAdminClient();
  const { data, error } = await db.rpc("pickit_join_checkers_queue", { p_user_id: user.id });
  if (error) return NextResponse.json({ error: error.message || "Could not join matchmaking." }, { status: 400 });
  const ids = [data.red_player_id, data.black_player_id].filter(Boolean);
  const { data: players } = await db.from("profiles").select("id,username").in("id", ids);
  return NextResponse.json({
    match: data,
    players: players ?? [],
    mySide: data.red_player_id === user.id ? "red" : "black"
  }, { headers: { "Cache-Control": "no-store" } });
}
