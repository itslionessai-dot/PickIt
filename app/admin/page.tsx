import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import AdminClient from "./admin-client";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) redirect("/");

  const db = createAdminClient();
  const { data: membership } = await db.from("admin_users")
    .select("role,active")
    .eq("user_id", user.id)
    .maybeSingle();

  if (membership?.active) return <main className="workspace"><AdminClient /></main>;

  const { count, error } = await db.from("admin_users")
    .select("user_id", { count: "exact", head: true });

  // Allow the first signed-in account to see the one-time bootstrap form only
  // while no administrator has been initialized.
  if (!error && (count ?? 0) === 0) return <main className="workspace"><AdminClient /></main>;
  redirect("/dashboard");
}
