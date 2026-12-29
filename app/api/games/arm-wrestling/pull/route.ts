import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const matchId = String(body.matchId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(matchId)) return NextResponse.json({ error: "Invalid match." }, { status: 400 });
  const db = createAdminClient();
  const { data, error } = await db.rpc("pickit_arm_wrestling_pull", { p_user_id: user.id, p_match_id: matchId });
  if (error) return NextResponse.json({ error: error.message }, { status: 409 });
  return NextResponse.json({ match: data });
}
