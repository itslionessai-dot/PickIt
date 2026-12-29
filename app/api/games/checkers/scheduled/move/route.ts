import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { applyMove, countPieces, legalMoves, piecesWithAvailableCapture, type Board, type Side } from "@/lib/checkers-international";

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const id = String(body.gameId ?? "");
  const from = body.from as [number, number];
  const to = body.to as [number, number];
  if (!/^[0-9a-f-]{36}$/i.test(id) || !Array.isArray(from) || !Array.isArray(to) || from.length !== 2 || to.length !== 2 || [...from, ...to].some(n => !Number.isInteger(n) || n < 0 || n > 9)) {
    return NextResponse.json({ error: "Invalid move." }, { status: 400 });
  }
  const db = createAdminClient();
  const { data: game, error: readError } = await db.from("checkers_scheduled_games").select("*").eq("id", id).maybeSingle();
  if (readError || !game) return NextResponse.json({ error: "Game not found." }, { status: 404 });
  const side: Side | null = user.id === game.creator_id ? "red" : user.id === game.opponent_id ? "black" : null;
  if (!side) return NextResponse.json({ error: "You are not a player in this game." }, { status: 403 });
  if (!game.opponent_id) return NextResponse.json({ error: "Waiting for an opponent to join." }, { status: 409 });
  const now = new Date();
  if (new Date(game.scheduled_at).getTime() > now.getTime()) return NextResponse.json({ error: "This game has not reached its scheduled start time." }, { status: 409 });
  if (game.status === "completed" || game.status === "cancelled") return NextResponse.json({ error: "This game has ended." }, { status: 409 });
  if (game.turn_expires_at && new Date(game.turn_expires_at).getTime() <= now.getTime()) {
    const timeoutWinner = game.current_turn === "red" ? game.opponent_id : game.creator_id;
    const { data: timedOut } = await db.from("checkers_scheduled_games").update({ status: "completed", winner_id: timeoutWinner, completed_at: now.toISOString(), updated_at: now.toISOString() }).eq("id", id).eq("turn_number", game.turn_number).select("*").maybeSingle();
    return NextResponse.json({ error: "The 10-second turn timer expired.", game: timedOut ?? game }, { status: 409 });
  }
  if (game.status === "scheduled") {
    await db.from("checkers_scheduled_games").update({ status: "active", started_at: now.toISOString(), turn_expires_at: new Date(now.getTime() + 10_000).toISOString() }).eq("id", id).eq("status", "scheduled");
  }
  if (game.current_turn !== side) return NextResponse.json({ error: "It is your opponent's turn." }, { status: 409 });
  const board = game.board as Board;
  const continuing = Boolean(game.turn_capture_piece);
  const origin = (continuing ? game.turn_capture_piece : from) as [number, number];
  if (origin[0] !== from[0] || origin[1] !== from[1]) return NextResponse.json({ error: "Continue the capture with the same piece." }, { status: 400 });
  const used = (game.turn_captured ?? []) as [number, number][];
  const move = legalMoves(board, side, origin, continuing, used, !continuing).find(m => m.to[0] === to[0] && m.to[1] === to[1]);
  if (!move) return NextResponse.json({ error: "That move is not legal." }, { status: 400 });
  const captured = [...used, ...move.captured];
  if (move.captured.length) {
    const interim = applyMove(board, move, false);
    if (legalMoves(interim, side, to, true, captured).length > 0) {
      const { data, error } = await db.from("checkers_scheduled_games").update({
        board: interim, turn_capture_piece: to, turn_captured: captured,
        turn_expires_at: new Date(Date.now() + 10_000).toISOString(), updated_at: new Date().toISOString()
      }).eq("id", id).eq("turn_number", game.turn_number).select("*").maybeSingle();
      if (error || !data) return NextResponse.json({ error: "The board changed. Refresh and try again." }, { status: 409 });
      return NextResponse.json({ game: data });
    }
  }
  let next = applyMove(board, move, true);
  if (!move.captured.length) {
    const punish = piecesWithAvailableCapture(board, side);
    for (const [r, c] of punish) next[r][c] = null;
  }
  const opponent: Side = side === "red" ? "black" : "red";
  const counts = countPieces(next);
  const winner = counts[opponent] === 0 || legalMoves(next, opponent).length === 0 ? user.id : null;
  const nextTurn = winner ? side : opponent;
  const update = {
    board: next, current_turn: nextTurn, turn_capture_piece: null, turn_captured: [],
    turn_number: game.turn_number + 1, turn_expires_at: winner ? null : new Date(Date.now() + 10_000).toISOString(),
    status: winner ? "completed" : "active", winner_id: winner,
    completed_at: winner ? new Date().toISOString() : null, updated_at: new Date().toISOString()
  };
  const { data, error } = await db.from("checkers_scheduled_games").update(update).eq("id", id).eq("turn_number", game.turn_number).eq("current_turn", side).select("*").maybeSingle();
  if (error || !data) return NextResponse.json({ error: "The board changed. Refresh and try again." }, { status: 409 });
  return NextResponse.json({ game: data });
}
