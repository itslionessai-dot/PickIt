import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const gameId = String(body.gameId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(gameId)) return NextResponse.json({ error: "Invalid game." }, { status: 400 });
  const db = createAdminClient();
  const { data, error } = await db.rpc("pickit_checkers_ready", { p_user_id: user.id, p_game_id: gameId });
  if (error) return NextResponse.json({ error: error.message }, { status: 409 });
  return NextResponse.json({ game: data, message: data.status === "active" ? "Both players are ready. The match has started!" : "You're ready. Waiting for your opponent to ready up." });
}
