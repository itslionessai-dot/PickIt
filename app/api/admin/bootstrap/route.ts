import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  try {
    const auth = await createClient();
    const { data: { user } } = await auth.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in before setting up founder access." }, { status: 401 });
    const body = await request.json();
    const expected = process.env.FOUNDER_ADMIN_BOOTSTRAP_SECRET;
    if (!expected || typeof body.secret !== "string" || body.secret.length < 16 || body.secret !== expected) {
      return NextResponse.json({ error: "Founder setup secret is invalid." }, { status: 403 });
    }
    const db = createAdminClient();
    const { count, error: countError } = await db.from("admin_users").select("user_id", { count: "exact", head: true });
    if (countError) throw countError;
    if ((count ?? 0) > 0) return NextResponse.json({ error: "Founder access has already been initialized." }, { status: 409 });
    const { error } = await db.from("admin_users").insert({ user_id: user.id, role: "founder", active: true });
    if (error) throw error;
    await db.from("admin_audit_log").insert({ actor_id: user.id, action: "founder_bootstrap", target_type: "admin_users", target_id: user.id });
    return NextResponse.json({ ok: true, message: "Founder access initialized." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Founder setup failed." }, { status: 500 });
  }
}
