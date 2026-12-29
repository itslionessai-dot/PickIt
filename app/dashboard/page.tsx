import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import DashboardClient from "./dashboard-client";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: profile } = await supabase.from("profiles")
    .select("username,status,econet_number,demo_balance,wallet_balance,role")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile) {
    return <main className="workspace"><p>Your player profile is being prepared. Refresh in a moment.</p></main>;
  }

  const adminDb = createAdminClient();
  const { data: membership } = await adminDb.from("admin_users")
    .select("role,active")
    .eq("user_id", user.id)
    .maybeSingle();
  const adminRole = membership?.active ? membership.role : null;
  const { data: pendingDeposit } = await adminDb.from("wallet_transactions")
    .select("reference")
    .eq("user_id", user.id)
    .eq("provider", "lango")
    .eq("kind", "deposit")
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return <main className="workspace"><DashboardClient profile={profile} userId={user.id} adminRole={adminRole} pendingDepositReference={pendingDeposit?.reference ?? ""} /></main>;
}
