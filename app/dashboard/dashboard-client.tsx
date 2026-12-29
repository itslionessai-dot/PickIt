"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import BannerStrip from "@/app/components/banner-strip";
import ArmWrestlingGame from "./arm-wrestling";
import OnlineCheckers from "./online-checkers";

type Profile = { username: string; status: string; econet_number: string; demo_balance: number; wallet_balance: number; role?: string };
type Challenge = { id: string; code: string; title: string; description: string; stake: number; status: string; creator_side: string; created_at: string };
type Tab = "overview" | "betting" | "checkers" | "games" | "wallet" | "support" | "profile";

const tabs: { id: Tab; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "⌂" },
  { id: "betting", label: "Betting", icon: "◈" },
  { id: "checkers", label: "Checkers", icon: "▦" },
  { id: "games", label: "My games", icon: "▣" },
  { id: "wallet", label: "Wallet", icon: "◇" },
  { id: "support", label: "Support", icon: "?" },
  { id: "profile", label: "Profile", icon: "○" },
];

export default function DashboardClient({ profile, userId, adminRole, pendingDepositReference: initialPendingDepositReference }: { profile: Profile; userId: string; adminRole?: string | null; pendingDepositReference?: string }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [tab, setTab] = useState<Tab>("overview");
  const [items, setItems] = useState<Challenge[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [stake, setStake] = useState("1");
  const [side, setSide] = useState("black");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [depositEnabled, setDepositEnabled] = useState(false);
  const [walletOperationsEnabled, setWalletOperationsEnabled] = useState(false);
  const [depositAmount, setDepositAmount] = useState("1.00");
  const [depositPhone, setDepositPhone] = useState(profile.econet_number || "");
  const [pendingDepositReference, setPendingDepositReference] = useState(initialPendingDepositReference ?? "");
  const [depositNotice, setDepositNotice] = useState("");
  const [depositBusy, setDepositBusy] = useState(false);
  const [withdrawMethod, setWithdrawMethod] = useState("EcoCash");
  const [withdrawDestination, setWithdrawDestination] = useState(profile.econet_number || "");
  const [withdrawAmount, setWithdrawAmount] = useState("1.00");
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [supportSubject, setSupportSubject] = useState("");
  const [supportMessage, setSupportMessage] = useState("");

  async function load() {
    const response = await fetch("/api/challenges");
    const data = await response.json();
    if (response.ok) setItems((data.challenges ?? []).filter((item: Challenge) => item.status !== "pending_review"));
  }
  useEffect(() => {
    void load();
    void fetch("/api/payments/lango/config", { cache: "no-store" }).then(response => response.json()).then(data => { setDepositEnabled(Boolean(data.enabled)); setWalletOperationsEnabled(Boolean(data.walletOperationsEnabled)); }).catch(() => { setDepositEnabled(false); setWalletOperationsEnabled(false); });
  }, []);

  async function createChallenge(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/challenges", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, description, stake: Number(stake), side }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setNotice(data.note + " Code: " + data.challenge.code);
      setTitle(""); setDescription(""); await load();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not create challenge."); }
    finally { setBusy(false); }
  }

  async function startLangoDeposit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDepositBusy(true);
    setDepositNotice("");
    setPendingDepositReference("");
    try {
      const response = await fetch("/api/payments/lango/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: Number(depositAmount), msisdn: depositPhone })
      });
      const data = await response.json();
      if (!response.ok || !data.transaction_reference) {
        if (data.transaction_reference) setPendingDepositReference(data.transaction_reference);
        throw new Error(data.error ?? "Could not start the EcoCash payment.");
      }
      setPendingDepositReference(data.transaction_reference);
      setDepositNotice(data.message ?? "Approve the EcoCash prompt on your phone.");
    } catch (error) {
      setDepositNotice(error instanceof Error ? error.message : "Could not start the deposit.");
    } finally {
      setDepositBusy(false);
    }
  }

  async function checkLangoDepositStatus() {
    if (!pendingDepositReference) return;
    setDepositBusy(true);
    setDepositNotice("");
    try {
      const response = await fetch(
        "/api/payments/lango/status?reference=" + encodeURIComponent(pendingDepositReference),
        { cache: "no-store" }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not check the payment status.");
      if (data.status === "succeeded" && data.credited) {
        setDepositNotice("Payment confirmed. Your PickIt wallet has been credited.");
        window.setTimeout(() => window.location.reload(), 1200);
      } else if (data.status === "failed" || data.status === "expired") {
        setDepositNotice("Lango reports that this payment did not complete. You can start a new deposit if no money was deducted.");
        setPendingDepositReference("");
      } else {
        setDepositNotice(data.message ?? "Your payment is still pending. Approve the EcoCash prompt and check again shortly.");
      }
    } catch (error) {
      setDepositNotice(error instanceof Error ? error.message : "Could not check the payment status.");
    } finally {
      setDepositBusy(false);
    }
  }

  async function requestManualWithdrawal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWithdrawBusy(true);
    setDepositNotice("");
    try {
      const response = await fetch("/api/payments/withdrawals", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: Number(withdrawAmount), destination_method: withdrawMethod, destination_number: withdrawDestination })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not request a withdrawal.");
      setDepositNotice(`Withdrawal request ${data.reference} submitted. $ ${Number(data.reserved_amount).toFixed(2)} is reserved. Our team will pay it manually.`);
      setWithdrawAmount("1.00");
      window.location.reload();
    } catch (error) {
      setDepositNotice(error instanceof Error ? error.message : "Could not request a withdrawal.");
    } finally { setWithdrawBusy(false); }
  }

  async function joinChallenge(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/challenges/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: joinCode }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setNotice(data.message); setJoinCode(""); await load();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not join challenge."); }
    finally { setBusy(false); }
  }

  async function sendSupport(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/support", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ category: "other", subject: supportSubject, message: supportMessage }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      setNotice(data.message); setSupportSubject(""); setSupportMessage("");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not send support request."); }
    finally { setBusy(false); }
  }

  async function signOut() { await supabase.auth.signOut(); router.push("/"); router.refresh(); }
  const activeGames = items.filter(item => ["open", "active"].includes(item.status)).length;

  return <main className="workspace dashboard-v2">
    <div className="dashboard-frame">
      <aside className="player-sidebar">
        <a className="player-brand" href="/"><span className="brand-icon">P</span><span>pick<span>it</span><i>.</i></span></a>
        <div className="sidebar-caption">PLAYER MENU</div>
        <nav className="player-nav" aria-label="Player navigation">
          {tabs.map(item => <button key={item.id} className={tab === item.id ? "active" : ""} onClick={() => { setTab(item.id); setNotice(""); }}><span className="nav-icon">{item.icon}</span>{item.label}{item.id === "checkers" && <em>NEW</em>}</button>)}{adminRole && <button onClick={() => router.push("/admin")}><span className="nav-icon">⚙</span>Admin</button>}
        </nav>
        <div className="sidebar-bottom"><div className="sidebar-status"><span className="online-dot" /> Account {profile.status}</div><button className="sidebar-signout" onClick={signOut}>↗ Sign out</button></div>
      </aside>

      <section className="player-main">
        <header className="player-topbar"><div><span className="mobile-brand">PICKIT</span><span className="breadcrumb">PLAYER SPACE <b>/</b> {tabs.find(item => item.id === tab)?.label.toUpperCase()}</span></div><div className="topbar-user"><div className="topbar-balance"><small>BALANCE</small><strong>$ {Number(profile.wallet_balance || 0).toFixed(2)}</strong></div><span className="avatar">{profile.username.slice(0, 1).toUpperCase()}</span><span>{profile.username}</span></div></header>
        <BannerStrip />

        {notice && <div className="player-notice" role="status">{notice}<button onClick={() => setNotice("")}>×</button></div>}
        {profile.status !== "active" && <div className="notice-panel">Your account is awaiting administrator approval. You can explore PickIt, but account-controlled activities remain locked until approval.</div>}

        {tab === "overview" && <>
          <section className="player-welcome"><div><div className="eyebrow"><span className="pulse" /> YOUR PICKIT SPACE</div><h1>Welcome back,<br/><span>{profile.username}.</span></h1><p>Your place for competitive play. Choose a game, explore challenges and keep track of your activity.</p></div><div className="welcome-mark">P<span>.</span></div></section>
          <div className="overview-metrics"><article><small>ACCOUNT STATUS</small><strong className="metric-green">{profile.status.toUpperCase()}</strong><span>Player account</span></article><article><small>WALLET BALANCE</small><strong>$ {Number(profile.demo_balance || 0).toFixed(2)}</strong><span>Account funds</span></article><article><small>OPEN CHALLENGES</small><strong>{activeGames}</strong><span>Community listings</span></article></div>
          <div className="game-launch-grid"><button className="game-launch betting-launch" onClick={() => setTab("betting")}><span className="launch-icon">◈</span><span className="launch-kicker">GAME 01</span><strong>PickIt Betting</strong><small>Explore the challenge board</small><b>Open betting ↗</b></button><button className="game-launch checkers-launch" onClick={() => setTab("checkers")}><span className="launch-icon">▦</span><span className="launch-kicker">GAME 02 · NEW</span><strong>PickIt Checkers</strong><small>Play a classic strategy game</small><b>Open checkers ↗</b></button><button className="game-launch arm-launch" onClick={() => setTab("games")}><span className="launch-icon">💪</span><span className="launch-kicker">GAME 03 · ARCADE</span><strong>Arm Wrestling</strong><small>Find a live opponent and wrestle in real time</small><b>Enter the arcade ↗</b></button></div>
          <section className="player-section"><div className="section-heading"><div><span className="panel-kicker">YOUR ACTIVITY</span><h2>Recent challenges</h2></div><button className="text-action" onClick={() => setTab("games")}>View all ↗</button></div>{items.slice(0, 4).length ? items.slice(0, 4).map(item => <article className="activity-row" key={item.id}><span className="activity-mark">◈</span><div><strong>{item.title}</strong><small>{item.code} · {new Date(item.created_at).toLocaleString()}</small></div><span className={"challenge-status " + item.status}>{item.status.replaceAll("_", " ")}</span></article>) : <p className="empty-copy">Your activity will appear here when you join or create a challenge.</p>}</section>
        </>}

        {tab === "betting" && <><div className="page-intro"><span className="panel-kicker">GAME 01 / PICKIT</span><h1>Betting <span>challenges.</span></h1><p>Create a practice listing or explore available challenges. Real-money transactions are disabled.</p></div><div className="workspace-grid"><section className="panel-card"><div className="panel-kicker">CREATE A LISTING</div><h2>Set up a challenge</h2><p>Listings are recorded for demonstration and moderation only. No money is collected, reserved or paid.</p><form onSubmit={createChallenge} className="stack-form"><label>Challenge title<input value={title} onChange={e => setTitle(e.target.value)} minLength={3} maxLength={80} required placeholder="e.g. Weekend face-off"/></label><label>Details<textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={500} placeholder="Describe the challenge terms clearly."/></label><div className="form-two"><label>Demo amount<select value={stake} onChange={e => setStake(e.target.value)}>{[1, 5, 10, 20, 30, 50].map(value => <option key={value} value={value}>$ {value}</option>)}</select></label><label>Your side<select value={side} onChange={e => setSide(e.target.value)}><option value="black">BLACK</option><option value="yellow">YELLOW</option></select></label></div><button className="btn btn-primary" disabled={busy || profile.status !== "active"}>{busy ? "Saving…" : "Publish practice listing ↗"}</button></form></section><section className="panel-card"><div className="panel-kicker">COMMUNITY BOARD</div><h2>Explore challenges</h2><div className="challenge-list">{items.length ? items.map(item => <article className="challenge-row" key={item.id}><div><strong>{item.title}</strong><small>{item.code} · {item.creator_side.toUpperCase()} · $ {item.stake}</small></div><span className={"challenge-status " + item.status}>{item.status.replaceAll("_", " ")}</span></article>) : <p className="empty-copy">No listings yet. Be the first to create one.</p>}</div><form className="stack-form join-form" onSubmit={joinChallenge}><label>Join with a six-letter code<input value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 6))} minLength={6} maxLength={6} required placeholder="ABCDEF"/></label><button className="btn btn-outline" disabled={busy || profile.status !== "active"}>Request to join ↗</button></form></section></div></>}

        {tab === "checkers" && <OnlineCheckers userId={userId} />}

        {tab === "games" && <><div className="page-intro"><span className="panel-kicker">PICKIT ARCADE</span><h1>Play <span>games.</span></h1><p>Take a break and challenge yourself in the PickIt arcade.</p></div><ArmWrestlingGame userId={userId} /><section className="panel-card"><h2>Challenge history</h2>{items.length ? items.map(item => <article className="activity-row" key={item.id}><span className="activity-mark">◈</span><div><strong>{item.title}</strong><small>{item.code} · {new Date(item.created_at).toLocaleString()}</small></div><span className={"challenge-status " + item.status}>{item.status.replaceAll("_", " ")}</span></article>) : <p className="empty-copy">No games or challenges yet.</p>}</section></>}

        {tab === "wallet" && <><div className="page-intro"><span className="panel-kicker">PICKIT WALLET / USD</span><h1>Your money,<br/><span>your control.</span></h1><p>Manage your PickIt balance and request withdrawals.</p></div>
          <div className="wallet-hero"><div><span className="wallet-overline">AVAILABLE PICKIT BALANCE</span><strong>$ {Number(profile.wallet_balance || 0).toFixed(2)}</strong><small>USD · PickIt wallet</small></div><div className="wallet-hero-mark">P<span>.</span></div></div>
          <div className="wallet-grid">
            <section className="panel-card wallet-actions-card"><span className="panel-kicker">DEPOSIT FUNDS · LANGO / ECOCASH</span><h2>Deposit to PickIt</h2><p className="wallet-description">Enter your Econet number. Lango sends an EcoCash approval prompt directly to your phone; PickIt never asks for your EcoCash PIN.</p>{depositEnabled ? <form className="stack-form" onSubmit={startLangoDeposit}><label>Amount (USD)<input type="number" min="1" max="500" step="0.01" required value={depositAmount} onChange={e=>setDepositAmount(e.target.value)}/></label><label>Econet / EcoCash number<input type="tel" inputMode="numeric" autoComplete="tel" required value={depositPhone} onChange={e=>setDepositPhone(e.target.value)} placeholder="0771234567"/></label><button className="btn btn-primary" disabled={depositBusy || profile.status !== "active"}>{depositBusy ? "Sending EcoCash prompt…" : "Send EcoCash prompt ↗"}</button></form> : <div className="wallet-paused-note"><strong>Lango deposits are not enabled yet.</strong><p>Deposits will open after the Lango API credentials and signed payment callback have been configured and tested.</p></div>}{pendingDepositReference && <div className="wallet-paused-note"><strong>Deposit reference: {pendingDepositReference}</strong><p>Do not start another deposit while this payment is pending.</p><button className="btn btn-outline" type="button" disabled={depositBusy} onClick={checkLangoDepositStatus}>{depositBusy ? "Checking…" : "Check payment status ↻"}</button></div>}</section>
            <section className="panel-card wallet-connect-card"><span className="panel-kicker">MANUAL WITHDRAWAL REQUEST</span><h2>Request a withdrawal</h2>{walletOperationsEnabled ? <><p className="wallet-description">Choose where you want to receive your money. PickIt staff will process the payment manually and update the request after sending it.</p>
              <form className="stack-form" onSubmit={requestManualWithdrawal}>
                <label>Amount (USD)<input type="number" min="1" max="500" step="0.01" required value={withdrawAmount} onChange={e=>setWithdrawAmount(e.target.value)}/></label>
                <label>Payment method<select value={withdrawMethod} onChange={e=>setWithdrawMethod(e.target.value)}><option>EcoCash</option><option>OneMoney</option><option>InnBucks</option><option>SmileCash</option><option>Bank transfer</option><option>Other</option></select></label>
                <label>Destination number / account details<input required minLength={5} maxLength={80} value={withdrawDestination} onChange={e=>setWithdrawDestination(e.target.value)} placeholder="Enter your receiving number or account"/></label>
                <button className="btn btn-primary" disabled={withdrawBusy || profile.status !== "active"}>{withdrawBusy ? "Submitting…" : "Submit withdrawal request ↗"}</button>
              </form></> : <div className="wallet-paused-note"><strong>Withdrawals are paused.</strong><p>Wallet payouts will open after the Lango payment credentials and signed webhook have been configured and verified.</p></div>}
            </section>
          </div>
          {depositNotice && <div className="form-notice" role="status">{depositNotice}</div>}
          <div className="payment-flags"><span>Deposits <b>Lango · EcoCash push</b></span><span>Withdrawals <b>{walletOperationsEnabled ? "Manual processing" : "Paused pending setup"}</b></span><span>Currency <b>USD</b></span></div>
        </>}{tab === "support" && <><div className="page-intro"><span className="panel-kicker">WE ARE HERE TO HELP</span><h1>Player <span>support.</span></h1><p>Send a support request for account access, profile details or platform questions.</p></div><section className="panel-card support-panel"><h2>Contact PickIt support</h2><form className="stack-form" onSubmit={sendSupport}><label>Subject<input value={supportSubject} onChange={e => setSupportSubject(e.target.value)} minLength={3} maxLength={120} required/></label><label>Message<textarea value={supportMessage} onChange={e => setSupportMessage(e.target.value)} minLength={10} maxLength={3000} required/></label><button className="btn btn-primary" disabled={busy}>Send support request ↗</button></form></section></>}

        {tab === "profile" && <><div className="page-intro"><span className="panel-kicker">YOUR DETAILS</span><h1>Player <span>profile.</span></h1><p>Review the account details associated with your PickIt profile.</p></div><section className="panel-card profile-details"><div><small>USERNAME</small><strong>{profile.username}</strong></div><div><small>ECONET NUMBER</small><strong>{profile.econet_number}</strong></div><div><small>ACCOUNT STATUS</small><strong>{profile.status}</strong></div><div><small>ACCOUNT TYPE</small><strong>{adminRole ? `Administrator · ${adminRole.replaceAll("_", " ")}` : "Player"}</strong></div></section></>}

        <footer className="player-footer"><span>© {new Date().getFullYear()} PICKIT · A CLAN TECH EXPERIENCE</span><div><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="mailto:betitforever@gmail.com">Contact</a></div></footer>
      </section>
    </div>
  </main>;
}
