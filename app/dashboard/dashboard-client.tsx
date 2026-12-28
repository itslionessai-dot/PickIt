"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import BannerStrip from "@/app/components/banner-strip";
import ArmWrestlingGame from "./arm-wrestling";
import { initialBoard, legalMoves, applyMove, countPieces, piecesWithAvailableCapture, type Board, type Side } from "@/lib/checkers-international";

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

export default function DashboardClient({ profile }: { profile: Profile }) {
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
  const [linkwaEnabled, setLinkwaEnabled] = useState(false);
  const [depositAmount, setDepositAmount] = useState("1.00");
  const [depositNotice, setDepositNotice] = useState("");
  const [depositBusy, setDepositBusy] = useState(false);
  const [walletLinked, setWalletLinked] = useState(false);
  const [walletRequiresRegistration, setWalletRequiresRegistration] = useState(false);
  const [walletLinkBusy, setWalletLinkBusy] = useState(false);
  const [walletFirstName, setWalletFirstName] = useState("");
  const [walletLastName, setWalletLastName] = useState("");
  const [walletEmail, setWalletEmail] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("1.00");
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [supportSubject, setSupportSubject] = useState("");
  const [supportMessage, setSupportMessage] = useState("");
  const [board, setBoard] = useState<Board>(initialBoard);
  const [turn, setTurn] = useState<Side>("red");
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [mustContinue, setMustContinue] = useState(false);
  const [capturedThisTurn, setCapturedThisTurn] = useState<[number, number][]>([]);
  const [winner, setWinner] = useState<Side | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(10);

  async function load() {
    const response = await fetch("/api/challenges");
    const data = await response.json();
    if (response.ok) setItems((data.challenges ?? []).filter((item: Challenge) => item.status !== "pending_review"));
  }
  useEffect(() => {
    void load();
    void fetch("/api/payments/linkwa/wallet", { cache: "no-store" }).then(response => response.json()).then(data => setWalletLinked(Boolean(data.linked))).catch(() => setWalletLinked(false));
    void fetch("/api/payments/linkwa/config", { cache: "no-store" })
      .then(response => response.json())
      .then(data => setLinkwaEnabled(Boolean(data.enabled)))
      .catch(() => setLinkwaEnabled(false));
  }, []);

  useEffect(() => {
    if (winner) return;
    const clock = window.setInterval(() => {
      setSecondsLeft(current => {
        if (current <= 1) { setWinner(turn === "red" ? "black" : "red"); return 0; }
        return current - 1;
      });
    }, 1000);
    return () => window.clearInterval(clock);
  }, [turn, winner]);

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

  async function linkLinkwaWallet(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWalletLinkBusy(true);
    setDepositNotice("");
    try {
      const response = await fetch("/api/payments/linkwa/wallet", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ first_name: walletFirstName, last_name: walletLastName, email: walletEmail })
      });
      const data = await response.json();
      if (!response.ok) { setWalletRequiresRegistration(Boolean(data.requires_registration)); throw new Error(data.error ?? "Could not link your Linkwa wallet."); }
      setWalletRequiresRegistration(false);
      setWalletLinked(true);
      setDepositNotice("Your Linkwa wallet is linked successfully.");
    } catch (error) {
      setDepositNotice(error instanceof Error ? error.message : "Could not link your Linkwa wallet.");
    } finally { setWalletLinkBusy(false); }
  }

  async function requestLinkwaWithdrawal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWithdrawBusy(true);
    setDepositNotice("");
    try {
      const response = await fetch("/api/payments/linkwa/withdrawals", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: Number(withdrawAmount) })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not request a withdrawal.");
      setDepositNotice(`Withdrawal request ${data.reference} submitted. $ ${Number(data.reserved_amount).toFixed(2)} is reserved pending administrator approval.`);
      setWithdrawAmount("1.00");
      window.location.reload();
    } catch (error) {
      setDepositNotice(error instanceof Error ? error.message : "Could not request a withdrawal.");
    } finally { setWithdrawBusy(false); }
  }

  async function startLinkwaDeposit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDepositBusy(true);
    setDepositNotice("");
    try {
      const response = await fetch("/api/payments/linkwa/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: Number(depositAmount) })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not start your deposit.");
      if (!data.checkout_url) throw new Error("Linkwa did not return a checkout URL.");
      window.location.assign(data.checkout_url);
    } catch (error) {
      setDepositNotice(error instanceof Error ? error.message : "Could not start your deposit.");
      setDepositBusy(false);
    }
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

  function playSquare(row: number, col: number) {
    if (winner) return;
    const piece = board[row][col];
    if (piece?.side === turn) { if (!mustContinue) setSelected([row, col]); return; }
    if (!selected || (row + col) % 2 === 0 || piece) return;
    const move = legalMoves(board, turn, selected, mustContinue, capturedThisTurn, !mustContinue).find(candidate => candidate.to[0] === row && candidate.to[1] === col);
    if (!move) return;
    const punishmentPieces = !mustContinue && move.captured.length === 0 ? piecesWithAvailableCapture(board, turn) : [];
    const nextCaptured = [...capturedThisTurn, ...move.captured];
    let next: Board;
    if (move.captured.length) {
      const interim = applyMove(board, move, false);
      if (legalMoves(interim, turn, [row, col], true, nextCaptured).length > 0) {
        setBoard(interim); setSelected([row, col]); setMustContinue(true); setCapturedThisTurn(nextCaptured); return;
      }
      next = applyMove(board, move, true);
    } else {
      next = applyMove(board, move, true);
    }
    if (punishmentPieces.length) {
      for (const [pr, pc] of punishmentPieces) next[pr][pc] = null;
      setNotice("PUNISHMENT: You ignored an available capture. " + punishmentPieces.length + " piece(s) that could capture have been removed.");
    }
    setBoard(next);
    setSelected(null); setMustContinue(false); setCapturedThisTurn([]);
    setSecondsLeft(10);
    const nextTurn: Side = turn === "red" ? "black" : "red";
    if (countPieces(next)[nextTurn] === 0 || legalMoves(next, nextTurn).length === 0) setWinner(turn);
    setTurn(nextTurn);
  }

  async function signOut() { await supabase.auth.signOut(); router.push("/"); router.refresh(); }
  const activeGames = items.filter(item => ["open", "active"].includes(item.status)).length;

  return <main className="workspace dashboard-v2">
    <div className="dashboard-frame">
      <aside className="player-sidebar">
        <a className="player-brand" href="/"><span className="brand-icon">P</span><span>pick<span>it</span><i>.</i></span></a>
        <div className="sidebar-caption">PLAYER MENU</div>
        <nav className="player-nav" aria-label="Player navigation">
          {tabs.map(item => <button key={item.id} className={tab === item.id ? "active" : ""} onClick={() => { setTab(item.id); setNotice(""); }}><span className="nav-icon">{item.icon}</span>{item.label}{item.id === "checkers" && <em>NEW</em>}</button>)}{profile.role === "admin" && <button onClick={() => router.push("/admin")}><span className="nav-icon">⚙</span>Admin</button>}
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
          <div className="game-launch-grid"><button className="game-launch betting-launch" onClick={() => setTab("betting")}><span className="launch-icon">◈</span><span className="launch-kicker">GAME 01</span><strong>PickIt Betting</strong><small>Explore the challenge board</small><b>Open betting ↗</b></button><button className="game-launch checkers-launch" onClick={() => setTab("checkers")}><span className="launch-icon">▦</span><span className="launch-kicker">GAME 02 · NEW</span><strong>PickIt Checkers</strong><small>Play a classic strategy game</small><b>Open checkers ↗</b></button><button className="game-launch arm-launch" onClick={() => setTab("games")}><span className="launch-icon">💪</span><span className="launch-kicker">GAME 03 · ARCADE</span><strong>Arm Wrestling</strong><small>Beat the timer and win rounds</small><b>Enter the arcade ↗</b></button></div>
          <section className="player-section"><div className="section-heading"><div><span className="panel-kicker">YOUR ACTIVITY</span><h2>Recent challenges</h2></div><button className="text-action" onClick={() => setTab("games")}>View all ↗</button></div>{items.slice(0, 4).length ? items.slice(0, 4).map(item => <article className="activity-row" key={item.id}><span className="activity-mark">◈</span><div><strong>{item.title}</strong><small>{item.code} · {new Date(item.created_at).toLocaleString()}</small></div><span className={"challenge-status " + item.status}>{item.status.replaceAll("_", " ")}</span></article>) : <p className="empty-copy">Your activity will appear here when you join or create a challenge.</p>}</section>
        </>}

        {tab === "betting" && <><div className="page-intro"><span className="panel-kicker">GAME 01 / PICKIT</span><h1>Betting <span>challenges.</span></h1><p>Create a practice listing or explore available challenges. Real-money transactions are disabled.</p></div><div className="workspace-grid"><section className="panel-card"><div className="panel-kicker">CREATE A LISTING</div><h2>Set up a challenge</h2><p>Listings are recorded for demonstration and moderation only. No money is collected, reserved or paid.</p><form onSubmit={createChallenge} className="stack-form"><label>Challenge title<input value={title} onChange={e => setTitle(e.target.value)} minLength={3} maxLength={80} required placeholder="e.g. Weekend face-off"/></label><label>Details<textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={500} placeholder="Describe the challenge terms clearly."/></label><div className="form-two"><label>Demo amount<select value={stake} onChange={e => setStake(e.target.value)}>{[1, 5, 10, 20, 30, 50].map(value => <option key={value} value={value}>$ {value}</option>)}</select></label><label>Your side<select value={side} onChange={e => setSide(e.target.value)}><option value="black">BLACK</option><option value="yellow">YELLOW</option></select></label></div><button className="btn btn-primary" disabled={busy || profile.status !== "active"}>{busy ? "Saving…" : "Publish practice listing ↗"}</button></form></section><section className="panel-card"><div className="panel-kicker">COMMUNITY BOARD</div><h2>Explore challenges</h2><div className="challenge-list">{items.length ? items.map(item => <article className="challenge-row" key={item.id}><div><strong>{item.title}</strong><small>{item.code} · {item.creator_side.toUpperCase()} · $ {item.stake}</small></div><span className={"challenge-status " + item.status}>{item.status.replaceAll("_", " ")}</span></article>) : <p className="empty-copy">No listings yet. Be the first to create one.</p>}</div><form className="stack-form join-form" onSubmit={joinChallenge}><label>Join with a six-letter code<input value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 6))} minLength={6} maxLength={6} required placeholder="ABCDEF"/></label><button className="btn btn-outline" disabled={busy || profile.status !== "active"}>Request to join ↗</button></form></section></div></>}

        {tab === "checkers" && <><div className="page-intro"><span className="panel-kicker">GAME 02 / STRATEGY ARENA</span><h1>PickIt <span>Checkers.</span></h1><p>International draughts on a 10×10 board: mandatory maximum captures, men capture forwards and backwards, flying kings, and multi-capture turns. This is local practice; online matchmaking remains off.</p></div><div className="checkers-layout"><section className="panel-card checkers-panel"><div className="checkers-toolbar"><div><span className="panel-kicker">INTERNATIONAL DRAUGHTS · 10×10</span><h2>{winner ? (winner === "red" ? "Red wins!" : "Black wins!") : (turn === "red" ? "Red" : "Black") + " to move" + (mustContinue ? " · continue capture" : "")}</h2><div className={"turn-clock " + (secondsLeft <= 10 ? "urgent" : "")}>⏱ {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")} remaining</div></div><button className="btn btn-outline btn-small" onClick={() => { setBoard(initialBoard()); setTurn("red"); setSelected(null); setMustContinue(false); setCapturedThisTurn([]); setWinner(null); setSecondsLeft(10); setNotice(""); }}>Reset board ↻</button></div><div className="checkers-board international-board" role="grid" aria-label="International draughts 10 by 10 board">{board.map((line, row) => line.map((piece, col) => <button key={row + "-" + col} aria-label={"Row " + (row + 1) + " column " + (col + 1)} className={"checker-square " + ((row + col) % 2 ? "dark" : "light") + (selected?.[0] === row && selected?.[1] === col ? " selected" : "")} onClick={() => playSquare(row, col)}>{piece && <span className={"checker-piece " + piece.side + (piece.king ? " king" : "")}>{piece.king ? "BOBO" : ""}</span>}</button>))}</div><div className="board-legend"><span><i className="legend-red"/> Red · {countPieces(board).red} pieces</span><span><i className="legend-black"/> Black · {countPieces(board).black} pieces</span></div></section><aside className="checkers-info"><section className="panel-card"><span className="panel-kicker">MATCH STATUS</span><h2>Practice match</h2><p>Each player has 10 seconds per turn in this local practice match. You may move elsewhere instead of capturing, but PickIt punishment removes the piece(s) that had a capture available. Online rooms and server-managed clocks are not enabled yet.</p><div className="practice-status"><span className="online-dot"/> {winner ? (winner === "red" ? "Red" : "Black") + " wins the practice match" : "Practice mode active"}</div></section><section className="panel-card"><span className="panel-kicker">HOW TO PLAY</span><ul className="checkers-rules"><li>10×10 board with 20 pieces per side; play only on dark squares.</li><li>Captures are compulsory; when several capture routes exist, you must take a route capturing the greatest number of pieces.</li><li>Men move one square forwards but capture diagonally forwards or backwards.</li><li>Kings, called <strong>Bobo</strong> in Zimbabwe, fly any distance diagonally and can land on any free square beyond a captured piece.</li><li>Continue with the same piece while another capture is available; a Bobo may turn onto another diagonal between captures.</li><li>A man becomes a Bobo only if its complete turn ends on the far row; passing through that row during a capture does not crown it.</li></ul></section></aside></div></>}

        {tab === "games" && <><div className="page-intro"><span className="panel-kicker">PICKIT ARCADE</span><h1>Play <span>games.</span></h1><p>Take a break and challenge yourself in the PickIt arcade.</p></div><ArmWrestlingGame /><section className="panel-card"><h2>Challenge history</h2>{items.length ? items.map(item => <article className="activity-row" key={item.id}><span className="activity-mark">◈</span><div><strong>{item.title}</strong><small>{item.code} · {new Date(item.created_at).toLocaleString()}</small></div><span className={"challenge-status " + item.status}>{item.status.replaceAll("_", " ")}</span></article>) : <p className="empty-copy">No games or challenges yet.</p>}</section></>}

        {tab === "wallet" && <><div className="page-intro"><span className="panel-kicker">PICKIT WALLET / USD</span><h1>Your money,<br/><span>your control.</span></h1><p>Manage your PickIt balance, connect your mobile wallet and review payment availability.</p></div>
          <div className="wallet-hero"><div><span className="wallet-overline">AVAILABLE PICKIT BALANCE</span><strong>$ {Number(profile.wallet_balance || 0).toFixed(2)}</strong><small>USD · PickIt wallet</small></div><div className="wallet-hero-mark">P<span>.</span></div></div>
          <div className="wallet-grid">
            <section className="panel-card wallet-connect-card"><div className="wallet-card-heading"><div><span className="panel-kicker">PAYMENT CONNECTION</span><h2>Connect your mobile wallet</h2></div><span className={"wallet-state " + (walletLinked ? "is-active" : "is-pending")}>{walletLinked ? "CONNECTED" : "NOT CONNECTED"}</span></div>
              {walletLinked ? <div className="wallet-connected"><span className="wallet-check">✓</span><div><strong>Wallet successfully linked</strong><p>Your Linkwa wallet is connected to this PickIt account. Deposits and withdrawals will appear here when payment services are enabled.</p></div></div> : <>
                <p className="wallet-description">Connect the Zimbabwe mobile number on your PickIt profile to Linkwa. The number must have an active eligible wallet.</p>
                <form className="stack-form wallet-link-form" onSubmit={linkLinkwaWallet}><div className="form-two"><label>First name<input value={walletFirstName} onChange={e=>setWalletFirstName(e.target.value)} minLength={2} maxLength={80} autoComplete="given-name" required placeholder="Your first name"/></label><label>Last name<input value={walletLastName} onChange={e=>setWalletLastName(e.target.value)} minLength={2} maxLength={80} autoComplete="family-name" required placeholder="Your surname"/></label></div>
                  <label>Email address<input type="email" value={walletEmail} onChange={e=>setWalletEmail(e.target.value)} autoComplete="email" required placeholder="you@example.com"/></label>
                  <div className="wallet-phone-preview"><span>PickIt mobile number</span><strong>{profile.econet_number}</strong><small>This number is used to match your Linkwa wallet.</small></div>
                  <button className="btn btn-primary" disabled={walletLinkBusy}>{walletLinkBusy ? "CONNECTING…" : "Connect my wallet ↗"}</button></form>
                {walletRequiresRegistration && <div className="wallet-onboarding-help"><strong>SmileCash registration needed</strong><p>Linkwa says this number is not yet registered for a supported SmileCash wallet. Complete wallet registration securely with the provider, then return here and try connecting again.</p><a href="https://linkwa.co.zw/" target="_blank" rel="noreferrer">Open Linkwa ↗</a></div>}
                <div className="wallet-security-note"><span>🔒</span><p>Never share your mobile money PIN or OTP with PickIt support. Wallet identity checks should be completed through the payment provider.</p></div>
              </>}
            </section>
            <section className="panel-card wallet-actions-card"><span className="panel-kicker">ADD OR WITHDRAW FUNDS</span><h2>Payment actions</h2>
              <div className="wallet-action-row"><span className="wallet-action-icon">↓</span><div><strong>Deposit funds</strong><small>Pay securely through Linkwa checkout.</small></div><span className="wallet-coming">PAUSED</span></div>
              <div className="wallet-action-row"><span className="wallet-action-icon">↑</span><div><strong>Withdraw funds</strong><small>Request a payout to your linked wallet.</small></div><span className="wallet-coming">PAUSED</span></div>
              <div className="wallet-paused-note"><strong>Payments are temporarily paused.</strong><p>We are completing provider verification and payout testing. This screen will activate the real deposit and withdrawal controls once those checks pass. No money will be collected while paused.</p></div>
            </section>
          </div>
          {depositNotice && <div className="form-notice" role="status">{depositNotice}</div>}
          <div className="payment-flags"><span>Provider <b>Linkwa</b></span><span>Currency <b>USD</b></span><span>Wallet <b>{walletLinked ? "Connected" : "Not connected"}</b></span><span>Payments <b>Paused</b></span></div>
        </>}{tab === "support" && <><div className="page-intro"><span className="panel-kicker">WE ARE HERE TO HELP</span><h1>Player <span>support.</span></h1><p>Send a support request for account access, profile details or platform questions.</p></div><section className="panel-card support-panel"><h2>Contact PickIt support</h2><form className="stack-form" onSubmit={sendSupport}><label>Subject<input value={supportSubject} onChange={e => setSupportSubject(e.target.value)} minLength={3} maxLength={120} required/></label><label>Message<textarea value={supportMessage} onChange={e => setSupportMessage(e.target.value)} minLength={10} maxLength={3000} required/></label><button className="btn btn-primary" disabled={busy}>Send support request ↗</button></form></section></>}

        {tab === "profile" && <><div className="page-intro"><span className="panel-kicker">YOUR DETAILS</span><h1>Player <span>profile.</span></h1><p>Review the account details associated with your PickIt profile.</p></div><section className="panel-card profile-details"><div><small>USERNAME</small><strong>{profile.username}</strong></div><div><small>ECONET NUMBER</small><strong>{profile.econet_number}</strong></div><div><small>ACCOUNT STATUS</small><strong>{profile.status}</strong></div><div><small>ACCOUNT TYPE</small><strong>{profile.role === "admin" ? "Administrator" : "Player"}</strong></div></section></>}

        <footer className="player-footer"><span>© {new Date().getFullYear()} PICKIT · A CLAN TECH EXPERIENCE</span><div><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="mailto:betitforever@gmail.com">Contact</a></div></footer>
      </section>
    </div>
  </main>;
}
