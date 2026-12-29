"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { type Board, type Side } from "@/lib/checkers-international";

type Game = {
  id: string; code: string; title: string; creator_id: string; opponent_id: string | null;
  creator_name?: string; opponent_name?: string | null; scheduled_at: string;
  status: "open" | "scheduled" | "active" | "completed" | "cancelled";
  board: Board; current_turn: Side; winner_id: string | null; turn_capture_piece: [number, number] | null;
  turn_captured: [number, number][]; turn_expires_at: string | null; creator_ready: boolean; opponent_ready: boolean; ready_deadline_at: string | null;
};

function localDateTime(value: Date) {
  const offset = value.getTimezoneOffset();
  return new Date(value.getTime() - offset * 60000).toISOString().slice(0, 16);
}

export default function OnlineCheckers({ userId }: { userId: string }) {
  const supabase = useMemo(() => createClient(), []);
  const [games, setGames] = useState<Game[]>([]);
  const [selected, setSelected] = useState<Game | null>(null);
  const [title, setTitle] = useState("PickIt Checkers Match");
  const [scheduledAt, setScheduledAt] = useState(() => localDateTime(new Date(Date.now() + 60 * 60 * 1000)));
  const [code, setCode] = useState("");
  const [picked, setPicked] = useState<[number, number] | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [clock, setClock] = useState(Date.now());

  async function loadGames() {
    const response = await fetch("/api/games/checkers/scheduled", { cache: "no-store" });
    const data = await response.json();
    if (response.ok) {
      setGames(data.games ?? []);
      if (selected) {
        const latest = (data.games ?? []).find((g: Game) => g.id === selected.id);
        if (latest) setSelected(latest);
      }
    }
  }

  useEffect(() => { void loadGames(); const poll = window.setInterval(() => { void loadGames(); }, 8000); const tick = window.setInterval(() => setClock(Date.now()), 1000); return () => { window.clearInterval(poll); window.clearInterval(tick); }; }, [selected?.id]);
  useEffect(() => {
    const channel = supabase.channel("pickit-checkers-scheduled")
      .on("postgres_changes", { event: "*", schema: "public", table: "checkers_scheduled_games" }, payload => {
        const row = payload.new as Game;
        if (row?.id) {
          setGames(current => [row, ...current.filter(g => g.id !== row.id)]);
          setSelected(current => current?.id === row.id ? row : current);
        }
      }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [supabase]);

  async function createGame(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/games/checkers/scheduled", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, scheduledAt: new Date(scheduledAt).toISOString() }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not schedule game.");
      setNotice("Game created. Share this code with your opponent: " + data.game.code);
      setSelected(data.game); await loadGames();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not schedule game."); }
    finally { setBusy(false); }
  }

  async function joinGame(joinCode: string) {
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/games/checkers/scheduled/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: joinCode }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not join game.");
      setSelected(data.game); setNotice(data.message); await loadGames();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not join game."); }
    finally { setBusy(false); }
  }

  async function readyGame() {
    if (!selected) return;
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/games/checkers/scheduled/ready", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: selected.id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not confirm readiness.");
      setSelected(data.game); setNotice(data.message); await loadGames();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not ready up."); }
    finally { setBusy(false); }
  }

  async function moveTo(row: number, col: number) {
    if (!selected || !picked || !canPlay) return;
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/games/checkers/scheduled/move", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: selected.id, from: picked, to: [row, col] }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Move rejected.");
      setSelected(data.game); setPicked(data.game.turn_capture_piece ?? null); await loadGames();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Move failed."); }
    finally { setBusy(false); }
  }

  const mySide: Side | null = selected ? (selected.creator_id === userId ? "red" : selected.opponent_id === userId ? "black" : null) : null;
  const scheduledTime = selected ? new Date(selected.scheduled_at).getTime() : 0;
  const canPlay = Boolean(selected && selected.opponent_id && mySide && selected.status === "active" && !selected.winner_id && selected.current_turn === mySide);
  const minsUntil = selected ? Math.max(0, Math.ceil((scheduledTime - clock) / 60000)) : 0;
  const myReady = Boolean(selected && mySide === "red" ? selected.creator_ready : selected?.opponent_ready);
  const canReady = Boolean(selected && selected.status === "scheduled" && selected.opponent_id && mySide && scheduledTime <= clock && selected.ready_deadline_at && new Date(selected.ready_deadline_at).getTime() >= clock && !myReady);
  const turnSeconds = selected?.turn_expires_at ? Math.max(0, Math.ceil((new Date(selected.turn_expires_at).getTime() - clock) / 1000)) : null;

  function chooseSquare(row: number, col: number) {
    if (!selected || !canPlay) return;
    const piece = selected.board[row]?.[col];
    if (piece?.side === mySide) { setPicked([row, col]); return; }
    if (picked) void moveTo(row, col);
  }

  return <div className="online-checkers">
    <div className="page-intro"><span className="panel-kicker">GAME 02 / SCHEDULED ARENA</span><h1>PickIt <span>Checkers.</span></h1><p>Arrange a match, invite an opponent and play together on the same live 10×10 international draughts board. Every move is validated and saved by the server.</p></div>
    {notice && <div className="player-notice" role="status">{notice}<button onClick={() => setNotice("")}>×</button></div>}
    <div className="scheduled-grid">
      <section className="panel-card">
        <span className="panel-kicker">CREATE A MATCH</span><h2>Schedule a game</h2>
        <form className="stack-form" onSubmit={createGame}>
          <label>Match name<input value={title} onChange={e => setTitle(e.target.value)} maxLength={70} required /></label>
          <label>Start date and time<input type="datetime-local" value={scheduledAt} min={localDateTime(new Date(Date.now() + 5 * 60_000))} onChange={e => setScheduledAt(e.target.value)} required /></label>
          <small>Schedule at least 5 minutes ahead. You can schedule up to 30 days in advance. No entry fee or wallet deduction is involved.</small>
          <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Schedule match ↗"}</button>
        </form>
        <div className="join-scheduled"><span className="panel-kicker">JOIN WITH A CODE</span><form className="join-code-form" onSubmit={e => { e.preventDefault(); void joinGame(code); }}><input value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, "").slice(0, 6))} placeholder="6-character code" maxLength={6} required/><button className="btn btn-outline" disabled={busy || code.length !== 6}>Join ↗</button></form></div>
      </section>
      <section className="panel-card">
        <div className="section-heading"><div><span className="panel-kicker">COMMUNITY SCHEDULE</span><h2>Upcoming matches</h2></div><button className="text-action" onClick={() => void loadGames()}>Refresh ↻</button></div>
        <div className="scheduled-list">
          {games.length ? games.map(game => <article className={"scheduled-row " + (selected?.id === game.id ? "selected" : "")} key={game.id}>
            <button className="scheduled-row-main" onClick={() => { setSelected(game); setPicked(game.turn_capture_piece ?? null); }}><strong>{game.title}</strong><small>{game.creator_name ?? "Player"} vs {game.opponent_name ?? "Opponent needed"}</small><small>{new Date(game.scheduled_at).toLocaleString()} · Code {game.code}</small></button>
            <div className="scheduled-row-side"><span className={"challenge-status " + game.status}>{game.status}</span>{game.status === "open" && game.creator_id !== userId && <button className="btn btn-outline btn-small" onClick={() => void joinGame(game.code)} disabled={busy}>Join</button>}</div>
          </article>) : <p className="empty-copy">No scheduled games yet. Create one and invite a friend.</p>}
        </div>
      </section>
    </div>
    {selected && <section className="panel-card online-board-card">
      <div className="checkers-toolbar"><div><span className="panel-kicker">LIVE MATCH · {selected.code}</span><h2>{selected.title}</h2><p>{selected.creator_name ?? "Red"} (RED) vs {selected.opponent_name ?? "Waiting for opponent"} (BLACK)</p></div><span className="challenge-status">{selected.status}</span></div>
      <div className="online-match-meta">
        {selected.status === "open" ? "Waiting for an opponent to join. Share code " + selected.code + "." :
          selected.status === "completed" ? (selected.winner_id === userId ? "You won the match!" : "Match completed.") :
          selected.status === "cancelled" ? "The match was cancelled because both players did not ready up within five minutes." :
          minsUntil > 0 ? "Scheduled to begin in about " + minsUntil + " minute(s)." :
          selected.status === "scheduled" ? (myReady ? "You're ready. Waiting for your opponent to confirm." : "Both players must tap Ready within five minutes of the scheduled time.") :
          !mySide ? "You are viewing this match." :
          canPlay ? "Your turn (" + mySide.toUpperCase() + "). " + (turnSeconds ?? 10) + " seconds remaining." :
          "Opponent's turn. " + (turnSeconds ?? 10) + " seconds remaining. The board updates automatically."}
      </div>
      {canReady && <button className="btn btn-primary" onClick={() => void readyGame()} disabled={busy}>I'm ready ↗</button>}
      {selected.status === "scheduled" && selected.opponent_id && <div className="online-match-meta">Ready status · Red: {selected.creator_ready ? "Ready" : "Not ready"} · Black: {selected.opponent_ready ? "Ready" : "Not ready"}{selected.ready_deadline_at ? " · Ready window closes " + new Date(selected.ready_deadline_at).toLocaleTimeString() : ""}</div>}
      <div className="checkers-board international-board" role="grid" aria-label="Live international draughts board">{selected.board.map((line, row) => line.map((piece, col) => <button key={row + "-" + col} aria-label={"Row " + (row + 1) + " column " + (col + 1)} className={"checker-square " + ((row + col) % 2 ? "dark" : "light") + (picked?.[0] === row && picked?.[1] === col ? " selected" : "")} onClick={() => chooseSquare(row, col)} disabled={!canPlay || busy}>{piece && <span className={"checker-piece " + piece.side + (piece.king ? " king" : "")}>{piece.king ? "BOBO" : ""}</span>}</button>)))}</div>
      <div className="board-legend"><span>RED · {selected.board.flat().filter(p => p?.side === "red").length} pieces</span><span>BLACK · {selected.board.flat().filter(p => p?.side === "black").length} pieces</span></div>
      <small>Official-style international draughts rules: compulsory maximum captures, backward captures by men, flying kings and multi-capture turns. Both players must ready up within five minutes of the scheduled time. Each turn has a 10-second server timer.</small>
    </section>}
  </div>;
}
