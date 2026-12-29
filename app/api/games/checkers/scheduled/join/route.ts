import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const code = String(body.code ?? "").trim().toUpperCase();
  if (!/^[A-Z2-9]{6}$/.test(code)) return NextResponse.json({ error: "Enter a valid six-character game code." }, { status: 400 });
  const db = createAdminClient();
  const { data: profile } = await db.from("profiles").select("status").eq("id", user.id).maybeSingle();
  if (profile?.status !== "active") return NextResponse.json({ error: "Your account must be active to join a game." }, { status: 403 });
  const { data: game } = await db.from("checkers_scheduled_games").select("*").eq("code", code).maybeSingle();
  if (!game) return NextResponse.json({ error: "Scheduled game not found." }, { status: 404 });
  if (game.creator_id === user.id) return NextResponse.json({ error: "You cannot join your own game." }, { status: 400 });
  if (game.opponent_id) return NextResponse.json({ error: "This game already has an opponent." }, { status: 409 });
  if (game.status !== "open" || new Date(game.scheduled_at).getTime() < Date.now()) return NextResponse.json({ error: "This game is no longer accepting players." }, { status: 409 });
  const { data, error } = await db.from("checkers_scheduled_games").update({ opponent_id: user.id, status: "scheduled", turn_expires_at: null, ready_deadline_at: new Date(new Date(game.scheduled_at).getTime() + 5 * 60_000).toISOString(), updated_at: new Date().toISOString() })
    .eq("id", game.id).is("opponent_id", null).eq("status", "open").select("*").maybeSingle();
  if (error || !data) return NextResponse.json({ error: "Someone else just joined this game. Refresh the list." }, { status: 409 });
  return NextResponse.json({ game: data, message: "You joined the game. Be ready at the scheduled time." });
}
