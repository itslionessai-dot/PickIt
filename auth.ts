import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";

export async function currentUser() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user;
}
export async function requireAdmin() {
  const user = await currentUser();
  if (!user) return { user: null, response: NextResponse.json({error:"Authentication required."},{status:401}) };
  const allow = (process.env.PICKIT_ADMIN_USER_IDS || "").split(",").map(s=>s.trim()).filter(Boolean);
  let permitted = allow.includes(user.id);
  try {
    const db = createAdminClient();
    const { data } = await db.from("admin_users").select("user_id").eq("user_id", user.id).maybeSingle();
    permitted = permitted || !!data;
  } catch {}
  if (!permitted) return { user: null, response: NextResponse.json({error:"Administrator access required."},{status:403}) };
  return { user, response: null };
}
