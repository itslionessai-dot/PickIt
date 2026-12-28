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

    if (action === "linkwa_withdrawal_approve") {
      if (!["founder", "super_admin", "finance"].includes(role)) return NextResponse.json({ error: "Your role cannot approve payouts." }, { status: 403 });
      if (process.env.LINKWA_ENABLED !== "true" || process.env.REAL_MONEY_FEATURES_ENABLED !== "true") {
        return NextResponse.json({ error: "Linkwa payouts are not enabled." }, { status: 503 });
      }
      const transactionId = String(body.id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(transactionId)) return NextResponse.json({ error: "Invalid withdrawal reference." }, { status: 400 });
      const { data: tx, error: txError } = await db.from("wallet_transactions")
        .select("id,user_id,amount,status,provider,kind,metadata")
        .eq("id", transactionId).eq("provider", "linkwa").eq("kind", "withdrawal").maybeSingle();
      if (txError || !tx) return NextResponse.json({ error: "Linkwa withdrawal not found." }, { status: 404 });
      if (tx.status !== "pending" || tx.metadata?.payout_state !== "awaiting_admin_approval") {
        return NextResponse.json({ error: "This withdrawal is not awaiting approval. Refresh the payment list." }, { status: 409 });
      }
      const externalUserId = String(tx.metadata?.external_user_id ?? "");
      const externalWalletId = String(tx.metadata?.external_wallet_id ?? "");
      const { data: linked } = await db.from("linkwa_wallet_links")
        .select("external_user_id,external_wallet_id,status").eq("user_id", tx.user_id).maybeSingle();
      if (!linked || linked.status !== "active" || linked.external_user_id !== externalUserId || linked.external_wallet_id !== externalWalletId) {
        return NextResponse.json({ error: "The player's Linkwa wallet link is missing or no longer valid." }, { status: 409 });
      }
      const { data: claimed, error: claimError } = await db.from("wallet_transactions")
        .update({ status: "processing", metadata: { ...tx.metadata, payout_state: "submitting", approved_by: user.id, approved_at: new Date().toISOString() }, updated_at: new Date().toISOString() })
        .eq("id", transactionId).eq("status", "pending").select("id").maybeSingle();
      if (claimError || !claimed) return NextResponse.json({ error: "Another administrator has already started this payout." }, { status: 409 });

      const baseUrl = process.env.LINKWA_BASE_URL?.replace(/\/+$/, "");
      const apiKey = process.env.LINKWA_API_KEY;
      if (!baseUrl || !apiKey) {
        await db.from("wallet_transactions").update({ metadata: { ...tx.metadata, payout_state: "submission_error", payout_error: "Linkwa configuration missing." }, updated_at: new Date().toISOString() }).eq("id", transactionId);
        return NextResponse.json({ error: "Linkwa configuration is incomplete." }, { status: 503 });
      }
      try {
        const response = await fetch(`${baseUrl}/payouts`, {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({ external_user_id: externalUserId, external_wallet_id: externalWalletId, amount: Number(tx.amount), currency_code: "USD", include_balance_after: true }),
          cache: "no-store"
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok && (response.status >= 500 || response.status === 408 || response.status === 429)) {
          await db.from("wallet_transactions").update({
            metadata: { ...tx.metadata, payout_state: "submission_unknown", payout_http_status: response.status, payout_error: String(result?.message ?? "Linkwa response was inconclusive; reconcile before retrying.").slice(0, 240) },
            updated_at: new Date().toISOString()
          }).eq("id", transactionId).eq("status", "processing");
          return NextResponse.json({ error: "Linkwa returned an inconclusive response. The reserved balance remains held until the payout is reconciled; do not retry yet." }, { status: 502 });
        }
        if (!response.ok) {
          const { error: releaseError } = await db.rpc("pickit_linkwa_release_withdrawal", {
            p_transaction_id: transactionId,
            p_reason: String(result?.message ?? "Linkwa rejected the payout.").slice(0, 240),
            p_details: { payout_http_status: response.status, payout_error: String(result?.message ?? "Linkwa rejected the payout.").slice(0, 240), payout_response: result }
          });
          if (releaseError) {
            console.error("Could not release rejected Linkwa withdrawal:", releaseError.message);
            return NextResponse.json({ error: "Linkwa rejected the payout, but PickIt could not automatically release the reserved balance. Contact support." }, { status: 500 });
          }
          await db.from("admin_audit_log").insert({ actor_id: user.id, action: "linkwa_withdrawal_rejected", target_type: "wallet_transactions", target_id: transactionId, details: { amount: tx.amount, http_status: response.status } });
          return NextResponse.json({ error: String(result?.message ?? "Linkwa rejected the payout. The reserved amount has been released.").slice(0, 240) }, { status: 502 });
        }
        const providerReference = String(result?.payout?.id ?? result?.payout_id ?? result?.reference ?? result?.id ?? "");
        const providerStatus = String(result?.payout?.status ?? result?.status ?? "").toUpperCase();
        const completed = ["PAID", "COMPLETED", "SUCCEEDED", "SUCCESS"].includes(providerStatus);
        const nextMetadata = { ...tx.metadata, payout_state: completed ? "completed" : "submitted_to_linkwa", payout_submitted_at: new Date().toISOString(), payout_response: result };
        const { error: saveError } = await db.from("wallet_transactions").update({
          status: completed ? "succeeded" : "processing",
          provider_reference: providerReference || null,
          metadata: nextMetadata,
          updated_at: new Date().toISOString()
        }).eq("id", transactionId).eq("status", "processing");
        if (saveError) throw saveError;
        await db.from("admin_audit_log").insert({ actor_id: user.id, action: "linkwa_withdrawal_submitted", target_type: "wallet_transactions", target_id: transactionId, details: { amount: tx.amount, provider_reference: providerReference || null, provider_status: providerStatus || "unknown" } });
        return NextResponse.json({ ok: true, status: completed ? "succeeded" : "processing", message: completed ? "Linkwa confirmed the payout." : "Payout instruction accepted by Linkwa and marked processing." });
      } catch (error) {
        console.error("Linkwa payout submission failed:", error);
        // Keep the reservation in processing: a network timeout can be ambiguous, so retrying could pay twice.
        await db.from("wallet_transactions").update({ metadata: { ...tx.metadata, payout_state: "submission_unknown", payout_error: "Provider response was unavailable; reconcile with Linkwa before retrying." }, updated_at: new Date().toISOString() }).eq("id", transactionId).eq("status", "processing");
        return NextResponse.json({ error: "Linkwa's response was unclear. This payout is held for reconciliation to prevent a duplicate payment." }, { status: 502 });
      }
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
