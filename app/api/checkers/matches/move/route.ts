import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { applyMove, countPieces, legalMoves, type Board, type Side } from "@/lib/checkers-international";

export const runtime = "nodejs";

const isSquare = (value: unknown): value is [number, number] =>
  Array.isArray(value) && value.length === 2 &&
  Number.isInteger(value[0]) && Number.isInteger(value[1]) &&
  value[0] >= 0 && value[0] < 12 && value[1] >= 0 && value[1] < 12;

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  let body: { matchId?: string; from?: unknown; to?: unknown };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid move request." }, { status: 400 });
  }
  if (!body.matchId || !isSquare(body.from) || !isSquare(body.to)) {
    return NextResponse.json({ error: "Choose a valid square and match." }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: match, error: readError } = await db.from("checkers_matches")
    .select("*").eq("id", body.matchId).maybeSingle();
  if (readError || !match) return NextResponse.json({ error: "Match not found." }, { status: 404 });
  if (match.status !== "active" || !match.black_player_id) {
    return NextResponse.json({ error: "Waiting for another player to join." }, { status: 409 });
  }

  const side: Side | null = match.red_player_id === user.id ? "red" :
    match.black_player_id === user.id ? "black" : null;
  if (!side) return NextResponse.json({ error: "You are not a player in this match." }, { status: 403 });
  if (match.current_turn !== side) return NextResponse.json({ error: "It is your opponent's turn." }, { status: 409 });

  const from = body.from as [number, number];
  const to = body.to as [number, number];
  if (match.turn_expires_at && new Date(match.turn_expires_at).getTime() <= Date.now()) {
    return NextResponse.json({ error: "Your turn expired. The match will be closed when the board refreshes." }, { status: 409 });
  }
  const board = match.board as Board;
  if (!Array.isArray(board) || board.length !== 12 || board.some(row => !Array.isArray(row) || row.length !== 12)) {
    return NextResponse.json({ error: "The match board is invalid. Cancel and start a new match." }, { status: 500 });
  }

  const continuing = Array.isArray(match.turn_capture_piece);
  const forcedFrom = continuing ? match.turn_capture_piece as [number, number] : null;
  if (forcedFrom && (from[0] !== forcedFrom[0] || from[1] !== forcedFrom[1])) {
    return NextResponse.json({ error: "Continue the capture with the same piece." }, { status: 409 });
  }
  const alreadyCaptured = (match.turn_captured ?? []) as [number, number][];
  const legal = legalMoves(board, side, from, continuing, alreadyCaptured, false);
  const move = legal.find(candidate => candidate.to[0] === to[0] && candidate.to[1] === to[1]);
  if (!move) return NextResponse.json({ error: "That move is not legal." }, { status: 400 });

  let nextBoard: Board;
  let nextTurn: Side = side === "red" ? "black" : "red";
  let nextCapturePiece: [number, number] | null = null;
  let nextCaptured: [number, number][] = [];
  let turnFinished = true;

  if (move.captured.length) {
    const captured = [...alreadyCaptured, ...move.captured];
    const interim = applyMove(board, move, false);
    const further = legalMoves(interim, side, to, true, captured, false);
    if (further.length) {
      nextBoard = interim;
      nextTurn = side;
      nextCapturePiece = to;
      nextCaptured = captured;
      turnFinished = false;
    } else {
      nextBoard = applyMove(board, move, true);
    }
  } else {
    nextBoard = applyMove(board, move, true);
  }

  let winnerId: string | null = null;
  let status = "active";
  if (turnFinished) {
    const counts = countPieces(nextBoard);
    const opponentCount = nextTurn === "red" ? counts.red : counts.black;
    if (opponentCount === 0 || legalMoves(nextBoard, nextTurn).length === 0) {
      winnerId = user.id;
      status = "completed";
    }
  }

  const now = new Date().toISOString();
  const { data: updated, error: updateError } = await db.from("checkers_matches").update({
    board: nextBoard,
    current_turn: nextTurn,
    turn_capture_piece: nextCapturePiece,
    turn_captured: nextCaptured,
    turn_number: Number(match.turn_number ?? 0) + (turnFinished ? 1 : 0),
    turn_expires_at: status === "active" ? new Date(Date.now() + 10_000).toISOString() : null,
    status,
    winner_id: winnerId,
    completed_at: status === "completed" ? now : null,
    updated_at: now
  }).eq("id", match.id).eq("updated_at", match.updated_at).select("*").maybeSingle();

  if (updateError || !updated) {
    return NextResponse.json({ error: "The board changed before your move was saved. Refresh the match." }, { status: 409 });
  }
  return NextResponse.json({ match: updated, turnFinished, winnerId }, { headers: { "Cache-Control": "no-store" } });
}
