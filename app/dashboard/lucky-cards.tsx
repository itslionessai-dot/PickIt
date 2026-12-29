"use client";

import { useCallback, useEffect, useState } from "react";

type Round = {
  id: string; round_number: number; phase: "betting" | "ready" | "drawing" | "result" | "completed";
  phase_ends_at: string; red_pool: number; black_pool: number; winning_side: "red" | "black" | null;
  card_rank: string | null; card_suit: string | null;
};
type Bet = { id: string; user_id: string; username: string; side: "red" | "black"; stake: number; payout: number; result: string; mine: boolean };
type State = { round: Round; bets: Bet[]; balance: number; myBet: Bet | null; recentWinners: Bet[] };

const suitMark: Record<string, string> = { hearts: "♥", diamonds: "♦", clubs: "♣", spades: "♠" };

export default function LuckyCards() {
  const [state, setState] = useState<State | null>(null);
  const [side, setSide] = useState<"red" | "black">("red");
  const [stake, setStake] = useState("1");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [clock, setClock] = useState(Date.now());

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/games/lucky-cards", { cache: "no-store" });
      const data = await response.json();
      if (response.ok) setState(data);
      else setNotice(data.error ?? "Lucky Cards is temporarily unavailable.");
    } catch {
      setNotice("Connection interrupted. Reconnecting to the live round…");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const poll = window.setInterval(() => { void refresh(); }, 1000);
    const tick = window.setInterval(() => setClock(Date.now()), 200);
    return () => { window.clearInterval(poll); window.clearInterval(tick); };
  }, [refresh]);

  async function placeBet(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/games/lucky-cards", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ side, stake: Number(stake) })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not place your card bet.");
      setNotice("Your " + side.toUpperCase() + " card entry is locked for round #" + data.round_number + ".");
      await refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not place your bet.");
    } finally { setBusy(false); }
  }

  const round = state?.round;
  const seconds = round ? Math.max(0, Math.ceil((new Date(round.phase_ends_at).getTime() - clock) / 1000)) : 0;
  const phaseLabel = round?.phase === "betting" ? "PLACE YOUR CARD" : round?.phase === "ready" ? "BETS LOCKED · GET READY" : round?.phase === "drawing" ? "DRAWING THE CARD" : "ROUND RESULT";
  const redCount = state?.bets.filter(b => b.side === "red").length ?? 0;
  const blackCount = state?.bets.filter(b => b.side === "black").length ?? 0;

  return <div className="lucky-cards">
    <div className="page-intro"><span className="panel-kicker">PICKIT / GAME 01</span><h1>Lucky <span>Cards.</span></h1><p>Choose RED or BLACK. One card decides the round. The shared pool settles automatically.</p></div>
    {notice && <div className="player-notice" role="status">{notice}<button onClick={() => setNotice("")}>×</button></div>}
    {round && <section className="lucky-arena panel-card">
      <div className="lucky-arena-top"><div><span className="panel-kicker">LIVE ROUND</span><h2>Round #{round.round_number}</h2></div><div className={"lucky-countdown " + (seconds <= 3 ? "urgent" : "")}><small>{phaseLabel}</small><strong>{seconds}s</strong></div></div>
      <div className="lucky-card-stage">
        <div className={"lucky-playing-card " + (round.card_suit === "hearts" || round.card_suit === "diamonds" ? "red" : "black") + (round.phase === "drawing" ? " drawing" : "")}>
          {round.phase === "result" && round.card_rank && round.card_suit
            ? <><span>{round.card_rank}</span><strong>{suitMark[round.card_suit]}</strong><span>{suitMark[round.card_suit]}</span></>
            : <><span>PK</span><strong>♠</strong><span>?</span></>}
        </div>
        <div className="lucky-card-caption">{round.phase === "result" ? (round.winning_side ? round.winning_side.toUpperCase() + " WINS" : "BETS REFUNDED") : "ONE CARD. ONE RESULT."}</div>
      </div>
      <div className="lucky-pools">
        <div className="lucky-pool red"><div><strong>RED</strong><small>{redCount} players</small></div><b>$ {Number(round.red_pool).toFixed(2)}</b></div>
        <div className="lucky-pool black"><div><strong>BLACK</strong><small>{blackCount} players</small></div><b>$ {Number(round.black_pool).toFixed(2)}</b></div>
      </div>
      <form className="lucky-bet-form" onSubmit={placeBet}>
        <div className="lucky-side-picker">
          <button type="button" className={side === "red" ? "selected red" : "red"} onClick={() => setSide("red")} disabled={round.phase !== "betting" || Boolean(state?.myBet)}>RED</button>
          <button type="button" className={side === "black" ? "selected black" : "black"} onClick={() => setSide("black")} disabled={round.phase !== "betting" || Boolean(state?.myBet)}>BLACK</button>
        </div>
        <label>Stake (USD)<select value={stake} onChange={e => setStake(e.target.value)} disabled={round.phase !== "betting" || Boolean(state?.myBet)}>{[1,2,3,5,10].map(n => <option key={n} value={n}>$ {n.toFixed(2)}</option>)}</select></label>
        <button className="btn btn-primary" disabled={busy || round.phase !== "betting" || Boolean(state?.myBet) || Number(stake) > (state?.balance ?? 0)}>{state?.myBet ? "Entry locked for this round" : busy ? "Placing…" : "Place card bet ↗"}</button>
      </form>
      <div className="lucky-balance-line"><span>Wallet balance</span><strong>$ {(state?.balance ?? 0).toFixed(2)}</strong></div>
      {state?.myBet && <div className="lucky-own-bet">Your entry: <b>{state?.myBet?.side.toUpperCase()}</b> · $ {Number(state?.myBet?.stake ?? 0).toFixed(2)}</div>}
      <p className="lucky-rules">10s betting · 3s ready · 8s card draw · 4s result. One entry per player per round. If either pool is empty, all entries are refunded. Winners receive their stake plus a proportional share of 95% of the losing pool.</p>
    </section>}
    <section className="panel-card lucky-players"><div className="section-heading"><div><span className="panel-kicker">THIS ROUND</span><h2>Player entries</h2></div><span className="challenge-status">{state?.bets.length ?? 0} players</span></div>
      {state?.bets.length ? state.bets.map(b => <div className="lucky-player-row" key={b.id}><span className={"lucky-dot " + b.side}/><strong>{b.mine ? "You" : b.username}</strong><span>{b.side.toUpperCase()}</span><b>$ {Number(b.stake).toFixed(2)}</b></div>) : <p className="empty-copy">No entries yet. Be the first to choose a side.</p>}
    </section>
    <section className="panel-card lucky-players"><div className="panel-kicker">RECENT WINNERS</div>{state?.recentWinners.length ? state.recentWinners.map((b,i) => <div className="lucky-player-row" key={b.id + "-" + i}><span className="lucky-winner-mark">★</span><strong>{b.mine ? "You" : b.username}</strong><span>{b.side.toUpperCase()}</span><b className="lucky-payout">+$ {Number(b.payout).toFixed(2)}</b></div>) : <p className="empty-copy">Round winners will appear here.</p>}</section>
  </div>;
}
