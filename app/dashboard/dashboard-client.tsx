"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import BannerStrip from "@/app/components/banner-strip";
import LuckyCards from "./lucky-cards";
import OnlineCheckers from "./online-checkers";

type Profile = { username: string; status: string; econet_number: string; demo_balance: number; wallet_balance: number; role?: string };
type Tab = "overview" | "cards" | "checkers" | "wallet" | "support" | "profile";

function econetLocalDigits(value: string) {
  let digits = String(value ?? "").replace(/\\D/g, "");
  if (digits.startsWith("263")) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  return digits.slice(-9);
}

const tabs: { id: Tab; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "⌂" },
  { id: "cards", label: "Lucky Cards", icon: "♠" },
  { id: "checkers", label: "Checkers", icon: "▦" },
  { id: "wallet", label: "Wallet", icon: "◇" },
  { id: "support", label: "Support", icon: "?" },
  { id: "profile", label: "Profile", icon: "○" },
];

export default function DashboardClient({ profile, userId, adminRole, pendingDepositReference: initialPendingDepositReference }: { profile: Profile; userId: string; adminRole?: string | null; pendingDepositReference?: string }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [tab, setTab] = useState<Tab>("overview");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [depositEnabled, setDepositEnabled] = useState(false);
  const [walletOperationsEnabled, setWalletOperationsEnabled] = useState(false);
  const [depositAmount, setDepositAmount] = useState("1.00");
  const [depositPhone, setDepositPhone] = useState(econetLocalDigits(profile.econet_number || ""));
  const [pendingDepositReference, setPendingDepositReference] = useState(initialPendingDepositReference ?? "");
  const [depositNotice, setDepositNotice] = useState("");
  const [depositBusy, setDepositBusy] = useState(false);
  const [withdrawMethod, setWithdrawMethod] = useState("EcoCash");
  const [withdrawDestination, setWithdrawDestination] = useState(econetLocalDigits(profile.econet_number || ""));
  const [withdrawAmount, setWithdrawAmount] = useState("1.00");
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const [supportSubject, setSupportSubject] = useState("");
  const [supportMessage, setSupportMessage] = useState("");

  useEffect(() => {
    void fetch("/api/payments/lango/config", { cache: "no-store" }).then(response => response.json()).then(data => { setDepositEnabled(Boolean(data.enabled)); setWalletOperationsEnabled(Boolean(data.walletOperationsEnabled)); }).catch(() => { setDepositEnabled(false); setWalletOperationsEnabled(false); });
  }, []);

  async function startLangoDeposit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDepositBusy(true);
    setDepositNotice("");
    setPendingDepositReference("");
    try {
      const response = await fetch("/api/payments/lango/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: Number(depositAmount), msisdn: "+263" + depositPhone })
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
        body: JSON.stringify({ amount: Number(withdrawAmount), destination_method: "EcoCash", destination_number: "+263" + withdrawDestination })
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
  

  return <main className="workspace dashboard-v2">
    <div className="dashboard-frame">
      <aside className="player-sidebar">
        <a className="player-brand" href="/"><span className="brand-icon">P</span><span>pick<span>it</span><i>.</i></span></a>
        <div className="sidebar-caption">PLAYER MENU</div>
        <nav className="player-nav" aria-label="Player navigation">
          {tabs.map(item => <button key={item.id} className={tab === item.id ? "active" : ""} onClick={() => { setTab(item.id); setNotice(""); }}><span className="nav-icon">{item.icon}</span>{item.label}</button>)}{adminRole && <button onClick={() => router.push("/admin")}><span className="nav-icon">⚙</span>Admin</button>}
        </nav>
        <div className="sidebar-bottom"><div className="sidebar-status"><span className="online-dot" /> Player account</div><button className="sidebar-signout" onClick={signOut}>↗ Sign out</button></div>
      </aside>

      <section className="player-main">
        <header className="player-topbar"><div><span className="mobile-brand">PICKIT</span><span className="breadcrumb">PLAYER SPACE <b>/</b> {tabs.find(item => item.id === tab)?.label.toUpperCase()}</span></div><div className="topbar-user"><div className="topbar-balance"><small>BALANCE</small><strong>$ {Number(profile.wallet_balance || 0).toFixed(2)}</strong></div><span className="avatar">{profile.username.slice(0, 1).toUpperCase()}</span><span>{profile.username}</span></div></header>
        <BannerStrip />

        {notice && <div className="player-notice" role="status">{notice}<button onClick={() => setNotice("")}>×</button></div>}

        {tab === "overview" && <>
          <section className="player-welcome"><div><div className="eyebrow"><span className="pulse" /> YOUR PICKIT SPACE</div><h1>Welcome back,<br/><span>{profile.username}.</span></h1><p>Your place for competitive play. Choose Checkers or join the next Lucky Cards round.</p></div><div className="welcome-mark">P<span>.</span></div></section>
          <div className="overview-metrics"><article><small>WALLET BALANCE</small><strong>$ {Number(profile.wallet_balance || 0).toFixed(2)}</strong><span>Available USD</span></article><article><small>AVAILABLE GAMES</small><strong>02</strong><span>12×12 Checkers and Lucky Cards</span></article></div>
          <div className="game-launch-grid"><button className="game-launch betting-launch" onClick={() => setTab("cards")}><span className="launch-icon">♠</span><span className="launch-kicker">GAME 01</span><strong>Lucky Cards</strong><small>Choose red or black in a shared live round</small><b>Play Lucky Cards ↗</b></button><button className="game-launch checkers-launch" onClick={() => setTab("checkers")}><span className="launch-icon">▦</span><span className="launch-kicker">GAME 02</span><strong>PickIt Checkers</strong><small>Play on the 12×12 board</small><b>Open checkers ↗</b></button></div>

        </>}

        {tab === "cards" && <LuckyCards />}

        {tab === "checkers" && <OnlineCheckers userId={userId} />}

        {tab === "wallet" && <><div className="page-intro"><span className="panel-kicker">PICKIT WALLET / USD</span><h1>Your money,<br/><span>your control.</span></h1><p>Manage your PickIt balance and request withdrawals.</p></div>
          <div className="wallet-hero"><div><span className="wallet-overline">AVAILABLE PICKIT BALANCE</span><strong>$ {Number(profile.wallet_balance || 0).toFixed(2)}</strong><small>USD · PickIt wallet</small></div><div className="wallet-hero-mark">P<span>.</span></div></div>
          <div className="wallet-grid">
            <section className="panel-card wallet-actions-card"><span className="panel-kicker">DEPOSIT FUNDS · LANGO / ECOCASH</span><h2>Deposit to PickIt</h2><p className="wallet-description">Enter your Econet number. Lango sends an EcoCash approval prompt directly to your phone; PickIt never asks for your EcoCash PIN.</p>{depositEnabled ? <form className="stack-form" onSubmit={startLangoDeposit}><label>Amount (USD)<input type="number" min="1" max="500" step="0.01" required value={depositAmount} onChange={e=>setDepositAmount(e.target.value)}/></label><label>EcoCash number <small>Use your registered number or enter another Econet number.</small><div className="wallet-phone-field"><span>+263</span><input type="tel" inputMode="numeric" autoComplete="tel" required minLength={9} maxLength={9} value={depositPhone} onChange={e=>setDepositPhone(e.target.value.replace(/\\D/g, "").slice(0,9))} placeholder="771234567"/></div></label><button className="btn btn-primary" disabled={depositBusy || depositPhone.length !== 9}>{depositBusy && <span className="payment-spinner" aria-hidden="true" />}{depositBusy ? "Connecting to EcoCash…" : "Pay with EcoCash ↗"}</button></form> : <div className="wallet-paused-note"><strong>Lango deposits are not enabled yet.</strong><p>Deposits will open after the Lango API credentials and signed payment callback have been configured and tested.</p></div>}{pendingDepositReference && <div className="wallet-paused-note"><strong>Deposit reference: {pendingDepositReference}</strong><p>Do not start another deposit while this payment is pending.</p><button className="btn btn-outline" type="button" disabled={depositBusy} onClick={checkLangoDepositStatus}>{depositBusy && <span className="payment-spinner" aria-hidden="true" />}{depositBusy ? "Checking with Lango…" : "Refresh payment status ↻"}</button></div>}</section>
            <section className="panel-card wallet-connect-card"><span className="panel-kicker">MANUAL WITHDRAWAL REQUEST</span><h2>Request a withdrawal</h2>{walletOperationsEnabled ? <><p className="wallet-description">Choose where you want to receive your money. PickIt staff will process the payment manually and update the request after sending it.</p>
              <form className="stack-form" onSubmit={requestManualWithdrawal}>
                <label>Amount (USD)<input type="number" min="1" max="500" step="0.01" required value={withdrawAmount} onChange={e=>setWithdrawAmount(e.target.value)}/></label>
                <div className="payment-method-static"><small>PAYMENT METHOD</small><strong>EcoCash only</strong></div>
                <label>EcoCash receiving number<div className="wallet-phone-field"><span>+263</span><input type="tel" inputMode="numeric" autoComplete="tel" required minLength={9} maxLength={9} value={withdrawDestination} onChange={e=>setWithdrawDestination(e.target.value.replace(/\\D/g, "").slice(0,9))} placeholder="771234567"/></div></label>
                <button className="btn btn-primary" disabled={withdrawBusy || withdrawDestination.length !== 9}>{withdrawBusy && <span className="payment-spinner" aria-hidden="true" />}{withdrawBusy ? "Submitting request…" : "Request EcoCash withdrawal ↗"}</button>
              </form></> : <div className="wallet-paused-note"><strong>Withdrawal requests are unavailable.</strong><p>Complete the secure Lango server configuration before wallet payouts can be processed.</p></div>}
            </section>
          </div>
          {depositNotice && <div className="form-notice" role="status">{depositNotice}</div>}
          <div className="payment-flags"><span>Deposits <b>EcoCash · Lango push</b></span><span>Withdrawals <b>{walletOperationsEnabled ? "EcoCash · manual processing" : "Unavailable"}</b></span><span>Currency <b>USD</b></span></div>
        </>}{tab === "support" && <><div className="page-intro"><span className="panel-kicker">WE ARE HERE TO HELP</span><h1>Player <span>support.</span></h1><p>Send a support request for account access, profile details or platform questions.</p></div><section className="panel-card support-panel"><h2>Contact PickIt support</h2><form className="stack-form" onSubmit={sendSupport}><label>Subject<input value={supportSubject} onChange={e => setSupportSubject(e.target.value)} minLength={3} maxLength={120} required/></label><label>Message<textarea value={supportMessage} onChange={e => setSupportMessage(e.target.value)} minLength={10} maxLength={3000} required/></label><button className="btn btn-primary" disabled={busy}>Send support request ↗</button></form></section></>}

        {tab === "profile" && <><div className="page-intro"><span className="panel-kicker">YOUR DETAILS</span><h1>Player <span>profile.</span></h1><p>Review the account details associated with your PickIt profile.</p></div><section className="panel-card profile-details"><div><small>USERNAME</small><strong>{profile.username}</strong></div><div><small>ECONET NUMBER</small><strong>{profile.econet_number}</strong></div><div><small>ACCOUNT TYPE</small><strong>{adminRole ? `Administrator · ${adminRole.replaceAll("_", " ")}` : "Player"}</strong></div></section></>}

        <footer className="player-footer"><span>© {new Date().getFullYear()} PICKIT · A CLAN TECH EXPERIENCE</span><div><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="mailto:betitforever@gmail.com">Contact</a></div></footer>
      </section>
    </div>
  </main>;
}
