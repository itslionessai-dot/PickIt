"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Match = {
  id: string;
  player_one_id: string;
  player_two_id: string | null;
  status: "waiting" | "active" | "completed" | "cancelled";
  player_one_power: number;
  player_two_power: number;
  winner_id: string | null;
};

function Wrestlers({ left, right }: { left: number; right: number }) {
  return <div className="arm-arena">
    <div className="arm-player"><svg viewBox="0 0 150 150" aria-label="Your stick wrestler"><circle cx="48" cy="25" r="15" fill="#f2c49a" stroke="#17202b" strokeWidth="4"/><path d="M48 43 L48 91 M48 56 L82 70 L105 48 M48 91 L25 132 M48 91 L70 132" fill="none" stroke="#17202b" strokeWidth="8" strokeLinecap="round"/><path d="M82 70 L112 75" stroke="#16a36a" strokeWidth="9" strokeLinecap="round"/></svg><b>YOU</b></div>
    <strong className="arm-vs">VS</strong>
    <div className="arm-player"><svg viewBox="0 0 150 150" aria-label="Opponent stick wrestler"><g transform="translate(150 0) scale(-1 1)"><circle cx="48" cy="25" r="15" fill="#f2c49a" stroke="#17202b" strokeWidth="4"/><path d="M48 43 L48 91 M48 56 L82 70 L105 48 M48 91 L25 132 M48 91 L70 132" fill="none" stroke="#17202b" strokeWidth="8" strokeLinecap="round"/><path d="M82 70 L112 75" stroke="#e26b55" strokeWidth="9" strokeLinecap="round"/></g></svg><b>OPPONENT</b></div>
  </div>;
}

export default function ArmWrestlingGame({ userId }: { userId: string }) {
  const supabase = useMemo(() => createClient(), []);
  const [match, setMatch] = useState<Match | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("Find an opponent to enter the live arena.");
  const [pullBusy, setPullBusy] = useState(false);
  const isPlayerOne = match?.player_one_id === userId;
  const mine = match ? Number(isPlayerOne ? match.player_one_power : match.player_two_power) : 50;
  const theirs = match ? Number(isPlayerOne ? match.player_two_power : match.player_one_power) : 50;
  const opponentFound = Boolean(match?.player_two_id);
  const myWin = Boolean(match?.winner_id && match.winner_id === userId);

  async function refresh() {
    const response = await fetch("/api/games/arm-wrestling", { cache: "no-store" });
    const data = await response.json();
    if (response.ok) setMatch(data.match ?? null);
  }

  async function queue() {
    setBusy(true); setNotice("Finding an opponent…");
    try {
      const response = await fetch("/api/games/arm-wrestling", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not join matchmaking.");
      setMatch(data.match);
      setNotice(data.match.status === "active" ? "Opponent found! Pull to win." : "You're in the live queue. Waiting for another player…");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Matchmaking failed."); }
    finally { setBusy(false); }
  }

  async function pull() {
    if (!match) return;
    setPullBusy(true);
    try {
      const response = await fetch("/api/games/arm-wrestling/pull", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ matchId: match.id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Your pull could not be recorded.");
      setMatch(data.match);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Pull failed."); }
    finally { setPullBusy(false); }
  }

  useEffect(() => { void refresh(); }, []);
  useEffect(() => {
    if (!match?.id) return;
    const channel = supabase.channel("arm-wrestling-" + match.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "arm_wrestling_matches", filter: "id=eq." + match.id }, payload => setMatch(payload.new as Match))
      .subscribe();
    const poll = window.setInterval(() => { if (match.status === "waiting") void refresh(); }, 2500);
    return () => { window.clearInterval(poll); void supabase.removeChannel(channel); };
  }, [match?.id, match?.status, supabase]);

  return <section className="panel-card arm-live-card">
    <div className="arm-head"><div><span className="panel-kicker">PICKIT LIVE ARENA</span><h2>Always-live arm wrestling</h2><p>Find a real player online. Every pull is recorded on the server and shared live with both players.</p></div><span className="live-tag"><i/> LIVE MATCHMAKING</span></div>
    {match ? <>
      <Wrestlers left={mine} right={theirs}/>
      <div className="arm-progress-label"><span>Your strength · {Math.round(mine)}%</span><span>Opponent · {Math.round(theirs)}%</span></div>
      <div className="arm-progress"><span style={{ width: mine + "%" }}/><i style={{ width: theirs + "%" }}/></div>
      <div className="arm-match-status" role="status">{match.status === "waiting" ? "You're queued. Keep this screen open while we find an opponent." : match.status === "completed" ? (myWin ? "YOU WIN! You pinned your opponent." : "MATCH OVER. Your opponent won this round.") : "Opponent connected. Tap PULL as fast as you can!"}</div>
      {match.status === "active" && <button className="btn btn-primary arm-pull" onClick={pull} disabled={pullBusy}>💪 {pullBusy ? "PULLING…" : "PULL!"}</button>}
      {(match.status === "completed" || match.status === "cancelled") && <button className="btn btn-primary" onClick={() => { setMatch(null); void queue(); }} disabled={busy}>{busy ? "Finding…" : "Find another opponent ↗"}</button>}
      {match.status === "waiting" && <button className="btn btn-outline" onClick={() => void refresh()}>Check for opponent ↻</button>}
    </> : <div className="arm-empty"><div className="arm-empty-icon">💪</div><h3>Ready for a real opponent?</h3><p>Join the matchmaking queue. When another player joins, both screens update automatically.</p><button className="btn btn-primary" onClick={queue} disabled={busy}>{busy ? "Finding opponent…" : "Find an opponent ↗"}</button></div>}
    <small className="arm-safety-note">Free arcade play only. No entry fees, wallet deductions or cash prizes are connected to this game.</small>
  </section>;
}
