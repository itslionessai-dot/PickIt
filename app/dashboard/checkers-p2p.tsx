"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { countPieces, legalMoves, type Board, type Side } from "@/lib/checkers-international";

type Match = {
  id: string;
  red_player_id: string;
  black_player_id: string | null;
  board: Board;
  current_turn: Side;
  status: "waiting" | "active" | "completed" | "cancelled";
  winner_id: string | null;
  turn_capture_piece: [number, number] | null;
  turn_captured: [number, number][];
  turn_expires_at: string | null;
  turn_number: number;
  updated_at: string;
};
type Player = { id: string; username: string };
type MatchResponse = { match: Match | null; players?: Player[]; mySide?: Side; error?: string };

export default function CheckersP2P() {
  const [match, setMatch] = useState<Match | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [mySide, setMySide] = useState<Side | null>(null);
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Find an opponent to start a live 12×12 match.");
  const [secondsLeft, setSecondsLeft] = useState(10);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/checkers/matches", { cache: "no-store" });
      const data = await response.json() as MatchResponse;
      if (response.ok) {
        setMatch(data.match);
        setPlayers(data.players ?? []);
        setMySide(data.mySide ?? null);
        if (!data.match) setSelected(null);
        else if (data.match.status === "waiting") setMessage("Searching for an opponent… keep this screen open.");
        else if (data.match.status === "completed") setMessage(data.match.winner_id === data.match.red_player_id ? "Red wins the match." : "Black wins the match.");
      }
    } catch { setMessage("Connection interrupted. Reconnecting to the match…"); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!match || !["waiting", "active"].includes(match.status)) return;
    const poll = window.setInterval(() => { void refresh(); }, 2000);
    return () => window.clearInterval(poll);
  }, [match?.id, match?.status, refresh]);

  useEffect(() => {
    if (!match?.turn_expires_at || match.status !== "active") { setSecondsLeft(10); return; }
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((new Date(match.turn_expires_at!).getTime() - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [match?.turn_expires_at, match?.status]);

  const board = match?.board;
  const pieces = useMemo(() => board ? countPieces(board) : { red: 0, black: 0 }, [board]);
  const isMyTurn = Boolean(match && match.status === "active" && mySide === match.current_turn);
  const continuing = Boolean(match?.turn_capture_piece);
  const possibleMoves = useMemo(() => {
    if (!board || !match || !mySide || !selected || !isMyTurn) return [];
    return legalMoves(board, mySide, selected, continuing, match.turn_captured ?? [], false);
  }, [board, match, mySide, selected, isMyTurn, continuing]);

  async function findOpponent() {
    setBusy(true); setMessage("Finding an opponent…");
    try {
      const response = await fetch("/api/checkers/matches", { method: "POST" });
      const data = await response.json() as MatchResponse;
      if (!response.ok) throw new Error(data.error ?? "Could not join matchmaking.");
      setMatch(data.match); setPlayers(data.players ?? []); setMySide(data.mySide ?? null); setSelected(null);
      setMessage(data.match?.status === "active" ? "Opponent found. Red moves first." : "You're in the queue. Waiting for another player…");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not find a match."); }
    finally { setBusy(false); }
  }

  async function playSquare(row: number, col: number) {
    if (!match || !board || !mySide || !isMyTurn || busy) return;
    const piece = board[row][col];
    if (piece?.side === mySide) {
      if (continuing && (match.turn_capture_piece?.[0] !== row || match.turn_capture_piece?.[1] !== col)) return;
      setSelected([row, col]); return;
    }
    if (!selected || !possibleMoves.some(move => move.to[0] === row && move.to[1] === col)) return;
    setBusy(true);
    try {
      const response = await fetch("/api/checkers/matches/move", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matchId: match.id, from: selected, to: [row, col] })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Move could not be saved.");
      setMatch(data.match);
      setSelected(data.turnFinished ? null : [row, col]);
      setMessage(data.match.status === "completed" ? "Match completed." : data.turnFinished ? "Move saved. Waiting for your opponent." : "Capture chain: continue with the same piece.");
      void refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Move could not be saved.");
      void refresh();
    } finally { setBusy(false); }
  }

  const redName = players.find(player => player.id === match?.red_player_id)?.username ?? "Red player";
  const blackName = players.find(player => player.id === match?.black_player_id)?.username ?? (match?.status === "waiting" ? "Searching…" : "Black player");
  const isWinner = Boolean(match?.winner_id && (match.winner_id === (mySide === "red" ? match.red_player_id : match.black_player_id)));

  return <div className="checkers-p2p">
    <div className="checkers-p2p-head">
      <div><span className="panel-kicker">LIVE PLAYER VS PLAYER</span><h2>12×12 Checkers Arena</h2><p>Match against another PickIt player. Moves are saved on the server and synced automatically.</p></div>
      <button className="btn btn-primary" onClick={findOpponent} disabled={busy || Boolean(match && ["waiting","active"].includes(match.status))}>{busy ? "Connecting…" : match?.status === "waiting" ? "Searching…" : match?.status === "active" ? "Match in progress" : "Find an opponent ↗"}</button>
    </div>
    {match && <div className="checkers-scorebar">
      <div className={match.current_turn === "red" && match.status === "active" ? "active-player red-player" : "red-player"}><i/> <span>{redName}</span><b>{pieces.red}</b></div>
      <div className="checkers-vs">VS</div>
      <div className={match.current_turn === "black" && match.status === "active" ? "active-player black-player" : "black-player"}><i/> <span>{blackName}</span><b>{pieces.black}</b></div>
    </div>}
    <div className="checkers-live-status" role="status"><span className={match?.status === "active" ? "online-dot" : "status-dot"}/>{match?.status === "active" ? isMyTurn ? "Your turn" : "Opponent's turn" : match?.status === "waiting" ? "Matchmaking queue" : match?.status === "completed" ? isWinner ? "You won" : "Match finished" : "No active match"}<b>{match?.status === "active" ? secondsLeft + "s" : match?.status === "waiting" ? "LIVE QUEUE" : match?.status?.toUpperCase() ?? "READY"}</b></div>
    {match?.status === "waiting" && <div className="checkers-searching"><span className="searching-ring"/>Looking for another player. This screen updates automatically every two seconds.</div>}
    {board && match?.status !== "waiting" && <div className="checkers-board-wrap">
      <div className="checkers-board checkers-board-12" role="grid" aria-label="12 by 12 checkers board">
        {board.map((line, r) => line.map((piece, c) => {
          const isSelected = selected?.[0] === r && selected?.[1] === c;
          const isTarget = possibleMoves.some(move => move.to[0] === r && move.to[1] === c);
          return <button key={r + "-" + c} type="button" role="gridcell" aria-label={"Row " + (r+1) + ", column " + (c+1)} className={"checker-square " + ((r+c)%2 ? "dark" : "light") + (isSelected ? " selected" : "") + (isTarget ? " move-target" : "")} onClick={() => void playSquare(r,c)} disabled={!isMyTurn || busy}>
            {piece && <span className={"checker-piece " + piece.side + (piece.king ? " king" : "")}>{piece.king ? "B" : ""}</span>}
          </button>;
        }))}
      </div>
    </div>}
    <p className="checkers-p2p-message">{message}</p>
    <div className="checkers-p2p-footer"><span>Board: 12×12 · 30 pieces per side</span><span>Turn clock: 10 seconds</span><span>Free online play · no wallet stake</span></div>
    <div className="checkers-p2p-rules"><b>Rules</b><span>Compulsory captures · maximum-capture routes · multi-capture chains · flying kings · ten-second turns.</span></div>
  </div>;
}
