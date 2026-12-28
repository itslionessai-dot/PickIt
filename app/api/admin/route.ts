import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

function zimDate(value: unknown) {
  const raw = String(value ?? "");
  if (!raw) return raw;
  const hasZone = raw.endsWith("Z") || /[+-][0-9]{2}:[0-9]{2}$/.test(raw);
  return new Date(hasZone ? raw : raw + ":00+02:00").toISOString();
}

async function context() {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return { error: "Sign in required.", status: 401 as const };
  const db = createAdminClient();
  const { data: admin, error } = await db.from("admin_users").select("role,active").eq("user_id", user.id).maybeSingle();
  if (error || !admin?.active) return { error: "Administrator access required.", status: 403 as const };
  return { user, db, role: admin.role as string };
}

export async function GET() {
  const ctx = await context();
  if ("error" in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const { db, role } = ctx;
  const [players, pending, challenges, openChallenges, wallet, banners, tickets, audit, admins] = await Promise.all([
    db.from("profiles").select("id,username,econet_number,status,wallet_balance,created_at", { count: "exact" }).order("created_at", { ascending: false }).limit(100),
    db.from("profiles").select("id", { count: "exact", head: true }).eq("status", "pending"),
    db.from("challenges").select("id,code,title,stake,status,creator_id,created_at").neq("status", "pending_review").order("created_at", { ascending: false }).limit(100),
    db.from("challenges").select("id", { count: "exact", head: true }).eq("status", "open"),
    role === "founder" || role === "super_admin" || role === "finance"
      ? db.from("wallet_transactions").select("id,user_id,kind,amount,status,provider,provider_reference,metadata,created_at").order("created_at", { ascending: false }).limit(100)
      : Promise.resolve({ data: [], error: null }),
    db.from("site_banners").select("*").eq("kind", "text").order("created_at", { ascending: false }).limit(4),
    db.from("support_tickets").select("id,category,subject,status,created_at").order("created_at", { ascending: false }).limit(100),
    db.from("admin_audit_log").select("id,action,target_type,target_id,created_at").order("created_at", { ascending: false }).limit(50),
    db.from("admin_users").select("user_id,role,active,created_at").order("created_at", { ascending: true }),
  ]);
  return NextResponse.json({
    role,
    players: players.data ?? [],
    playerCount: players.count ?? 0,
    pendingCount: pending.count ?? 0,
    challenges: challenges.data ?? [],
    openChallengeCount: openChallenges.count ?? 0,
    wallet: wallet.data ?? [],
    banners: banners.data ?? [],
    tickets: tickets.data ?? [],
    audit: audit.data ?? [],
    admins: admins.data ?? [],
  });
}

export async function POST(request: Request) {
  const ctx = await context();
  if ("error" in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const { user, db, role } = ctx;
  const body = await request.json();
  const action = String(body.action ?? "");

  try {
    if (action === "banner_create" || action === "banner_update") {
      if (!["founder", "super_admin", "moderator"].includes(role)) return NextResponse.json({ error: "Your role cannot manage banners." }, { status: 403 });
      const payload = {
        title: String(body.title ?? "").trim(),
        kind: "text",
        image_url: null,
        body: String(body.body ?? "").trim(),
        background: body.background === "blue" ? "blue" : "green",
        link_url: String(body.link_url ?? "").trim() || null,
        starts_at: zimDate(body.starts_at),
        ends_at: zimDate(body.ends_at),
        enabled: body.enabled !== false,
        created_by: user.id
      };
      if (!payload.title || !payload.starts_at || !payload.ends_at || new Date(payload.ends_at) <= new Date(payload.starts_at)) {
        return NextResponse.json({ error: "Add a title and a valid start/end period." }, { status: 400 });
      }
      if (!payload.body) return NextResponse.json({ error: "Text banners need a message." }, { status: 400 });
      if (payload.link_url && !/^https:\/\//i.test(payload.link_url)) return NextResponse.json({ error: "Banner links must start with https://." }, { status: 400 });
      const query = action === "banner_update"
        ? db.from("site_banners").update(payload).eq("id", String(body.id))
        : db.from("site_banners").insert(payload);
      const { error } = await query;
      if (error) throw error;
      await db.from("admin_audit_log").insert({ actor_id: user.id, action, target_type: "site_banners", target_id: String(body.id ?? "new") });
      return NextResponse.json({ ok: true });
    }

    if (action === "banner_delete") {
      if (!["founder", "super_admin", "moderator"].includes(role)) return NextResponse.json({ error: "Your role cannot manage banners." }, { status: 403 });
      const { error } = await db.from("site_banners").delete().eq("id", String(body.id));
      if (error) throw error;
      await db.from("admin_audit_log").insert({ actor_id: user.id, action, target_type: "site_banners", target_id: String(body.id) });
      return NextResponse.json({ ok: true });
    }

    if (action === "player_status") {
      if (!["founder", "super_admin", "support"].includes(role)) return NextResponse.json({ error: "Your role cannot manage player accounts." }, { status: 403 });
      const status = String(body.status);
      if (!["active", "rejected", "suspended", "pending"].includes(status)) return NextResponse.json({ error: "Invalid account status." }, { status: 400 });
      const { error } = await db.from("profiles").update({ status, updated_at: new Date().toISOString() }).eq("id", String(body.id));
      if (error) throw error;
      await db.from("admin_audit_log").insert({ actor_id: user.id, action: "player_status_" + status, target_type: "profiles", target_id: String(body.id) });
      return NextResponse.json({ ok: true });
    }


    if (action === "player_delete") {
      if (role !== "founder") return NextResponse.json({ error: "Only the founder can permanently delete player accounts." }, { status: 403 });
      const targetId = String(body.id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(targetId) || targetId === user.id) return NextResponse.json({ error: "Choose a valid player account. Your own founder account cannot be deleted here." }, { status: 400 });
      const { data: targetAdmin } = await db.from("admin_users").select("role").eq("user_id", targetId).maybeSingle();
      if (targetAdmin?.role === "founder") return NextResponse.json({ error: "A founder account cannot be deleted from the player manager." }, { status: 403 });
      const { error } = await db.auth.admin.deleteUser(targetId);
      if (error) throw error;
      await db.from("admin_audit_log").insert({ actor_id: user.id, action: "player_delete", target_type: "auth.users", target_id: targetId });
      return NextResponse.json({ ok: true });
    }

    if (action === "admin_fund") {
      if (!["founder", "super_admin", "finance"].includes(role)) return NextResponse.json({ error: "Your role cannot fund player wallets." }, { status: 403 });
      const targetId = String(body.id ?? "");
      const amount = Number(body.amount);
      if (!/^[0-9a-f-]{36}$/i.test(targetId) || !Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
        return NextResponse.json({ error: "Enter a valid player and funding amount." }, { status: 400 });
      }
      const { data: balance, error } = await db.rpc("admin_credit_wallet", {
        p_user_id: targetId,
        p_amount: amount,
        p_note: String(body.note ?? "Free administrator funding").slice(0, 160)
      });
      if (error) throw error;
      await db.from("admin_audit_log").insert({ actor_id: user.id, action: "admin_fund", target_type: "profiles", target_id: targetId, details: { amount, wallet_balance: balance } });
      return NextResponse.json({ ok: true, wallet_balance: balance });
    }

    if (action === "challenge_status") {
      if (!["founder", "super_admin", "moderator"].includes(role)) return NextResponse.json({ error: "Your role cannot moderate challenges." }, { status: 403 });
      const status = String(body.status);
      if (!["active", "cancelled", "disputed", "completed"].includes(status)) return NextResponse.json({ error: "Invalid challenge status." }, { status: 400 });
      const { error } = await db.from("challenges").update({ status, updated_at: new Date().toISOString() }).eq("id", String(body.id));
      if (error) throw error;
      await db.from("admin_audit_log").insert({ actor_id: user.id, action: "challenge_status_" + status, target_type: "challenges", target_id: String(body.id) });
      return NextResponse.json({ ok: true });
    }



    if (action === "entry_status") {
      if (!["founder", "super_admin", "moderator"].includes(role)) return NextResponse.json({ error: "Your role cannot review challenge entries." }, { status: 403 });
      const status = String(body.status);
      if (!["accepted", "rejected"].includes(status)) return NextResponse.json({ error: "Invalid entry status." }, { status: 400 });
      const { error } = await db.from("challenge_entries").update({ status }).eq("id", String(body.id)).eq("status", "pending");
      if (error) throw error;
      await db.from("admin_audit_log").insert({ actor_id: user.id, action: "entry_status_" + status, target_type: "challenge_entries", target_id: String(body.id) });
      return NextResponse.json({ ok: true });
    }

    if (action === "admin_grant" || action === "admin_role" || action === "admin_revoke") {
      if (role !== "founder") return NextResponse.json({ error: "Only the founder can manage administrator access." }, { status: 403 });
      const targetId = String(body.user_id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(targetId) || targetId === user.id) return NextResponse.json({ error: "Choose a valid different player account." }, { status: 400 });
      const { data: target } = await db.from("admin_users").select("role").eq("user_id", targetId).maybeSingle();
      if (target?.role === "founder") return NextResponse.json({ error: "Founder access cannot be changed here." }, { status: 403 });
      if (action === "admin_revoke") {
        const { error } = await db.from("admin_users").delete().eq("user_id", targetId);
        if (error) throw error;
      } else {
        const nextRole = String(body.role ?? "support");
        if (!["super_admin", "finance", "support", "moderator"].includes(nextRole)) return NextResponse.json({ error: "Invalid administrator role." }, { status: 400 });
        const { error } = await db.from("admin_users").upsert({ user_id: targetId, role: nextRole, active: true, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
        if (error) throw error;
      }
      await db.from("admin_audit_log").insert({ actor_id: user.id, action, target_type: "admin_users", target_id: targetId, details: { role: body.role ?? null } });
      return NextResponse.json({ ok: true });
    }

    if (action === "manual_withdrawal_complete" || action === "manual_withdrawal_reject") {
      if (!["founder", "super_admin", "finance"].includes(role)) {
        return NextResponse.json({ error: "Only approved finance staff can process withdrawals." }, { status: 403 });
      }
      const transactionId = String(body.id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(transactionId)) return NextResponse.json({ error: "Invalid withdrawal reference." }, { status: 400 });
      const { data: tx, error: txError } = await db.from("wallet_transactions")
        .select("id,user_id,amount,status,provider,kind,reference,metadata")
        .eq("id", transactionId).eq("provider", "manual").eq("kind", "withdrawal").maybeSingle();
      if (txError || !tx) return NextResponse.json({ error: "Manual withdrawal not found." }, { status: 404 });
      if (tx.status !== "pending") return NextResponse.json({ error: "This withdrawal has already been processed. Refresh the list." }, { status: 409 });

      if (action === "manual_withdrawal_complete") {
        const paidReference = String(body.payout_reference ?? "").trim().slice(0, 120);
        const paidNote = String(body.note ?? "").trim().slice(0, 240);
        const { data: updated, error } = await db.from("wallet_transactions").update({
          status: "succeeded",
          metadata: { ...(tx.metadata ?? {}), payout_state: "manually_paid", paid_by: user.id, paid_at: new Date().toISOString(), payout_reference: paidReference || null, payout_note: paidNote || null }
        }).eq("id", transactionId).eq("status", "pending").select("id").maybeSingle();
        if (error) throw error;
        if (!updated) return NextResponse.json({ error: "Another authorised staff member has already processed this withdrawal." }, { status: 409 });
        await db.from("admin_audit_log").insert({ actor_id: user.id, action: "manual_withdrawal_completed", target_type: "wallet_transactions", target_id: transactionId, details: { amount: tx.amount, reference: tx.reference, payout_reference: paidReference || null } });
        return NextResponse.json({ ok: true, status: "succeeded", message: "Withdrawal marked as paid and completed." });
      }

      const { data: released, error } = await db.rpc("pickit_manual_release_withdrawal", {
        p_transaction_id: transactionId,
        p_reason: String(body.reason ?? "Withdrawal rejected by authorised staff.").slice(0, 240)
      });
      if (error) throw error;
      await db.from("admin_audit_log").insert({ actor_id: user.id, action: "manual_withdrawal_rejected", target_type: "wallet_transactions", target_id: transactionId, details: { amount: tx.amount, reference: tx.reference, reason: String(body.reason ?? "").slice(0, 240) } });
      return NextResponse.json({ ok: true, released, status: "failed", message: "Withdrawal rejected and reserved funds returned to the player's balance." });
    }

    if (action === "ticket_status") {
      if (!["founder", "super_admin", "support"].includes(role)) return NextResponse.json({ error: "Your role cannot manage support tickets." }, { status: 403 });
      const status = String(body.status);
      if (!["open", "in_progress", "resolved", "closed"].includes(status)) return NextResponse.json({ error: "Invalid ticket status." }, { status: 400 });
      const { error } = await db.from("support_tickets").update({ status, updated_at: new Date().toISOString() }).eq("id", String(body.id));
      if (error) throw error;
      await db.from("admin_audit_log").insert({ actor_id: user.id, action: "ticket_status_" + status, target_type: "support_tickets", target_id: String(body.id) });
      return NextResponse.json({ ok: true });
    }

    if (action === "announcement_create") {
      if (!["founder", "super_admin", "support"].includes(role)) return NextResponse.json({ error: "Your role cannot publish announcements." }, { status: 403 });
      const { error } = await db.from("admin_announcements").insert({
        title: String(body.title ?? "").trim(), body: String(body.body ?? "").trim(),
        severity: ["info", "warning", "critical"].includes(body.severity) ? body.severity : "info",
        starts_at: body.starts_at || new Date().toISOString(), ends_at: body.ends_at || null, created_by: user.id
      });
      if (error) throw error;
      await db.from("admin_audit_log").insert({ actor_id: user.id, action, target_type: "admin_announcements" });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown admin action." }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Admin action failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
