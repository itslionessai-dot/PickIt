"use client";

import { useEffect, useRef, useState } from "react";

type Phase = "ready" | "playing" | "won" | "lost";

function StickFigure({ side, lean }: { side: "player" | "opponent"; lean: number }) {
  const flip = side === "opponent" ? "translate(220 0) scale(-1 1)" : "";
  return <svg viewBox="0 0 220 190" role="img" aria-label={side === "player" ? "Your stickman wrestler" : "Opponent stickman wrestler"} style={{ width: "100%", maxWidth: 230, height: 180, overflow: "visible" }}>
    <g transform={flip}>
      <circle cx="70" cy="31" r="18" fill="#f2c49a" stroke="#17202b" strokeWidth="5"/>
      <path d="M53 27 Q70 5 87 27" fill="none" stroke="#17202b" strokeWidth="6" strokeLinecap="round"/>
      <path d="M70 50 L72 111" stroke="#17202b" strokeWidth="9" strokeLinecap="round"/>
      <path d="M72 108 L48 157 M72 108 L98 157" stroke="#17202b" strokeWidth="9" strokeLinecap="round"/>
      <path d="M70 66 L35 91 L110 93" fill="none" stroke="#17202b" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round"/>
      <g transform={`rotate(${side === "player" ? -lean : lean} 110 93)`}>
        <path d="M110 93 L145 62 L170 85" fill="none" stroke={side === "player" ? "#16a36a" : "#e26b55"} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round"/>
        <circle cx="170" cy="85" r="10" fill="#f2c49a" stroke="#17202b" strokeWidth="4"/>
      </g>
    </g>
  </svg>;
}

export default function ArmWrestlingGame() {
  const [phase, setPhase] = useState<Phase>("ready");
  const [power, setPower] = useState(50);
  const [round, setRound] = useState(1);
  const [wins, setWins] = useState(0);
  const [losses, setLosses] = useState(0);
  const [message, setMessage] = useState("Ready to challenge the opponent?");
  const [seconds, setSeconds] = useState(20);
  const [difficulty, setDifficulty] = useState("Normal");
  const powerRef = useRef(50);
  const phaseRef = useRef<Phase>("ready");
  const roundRef = useRef(1);

  useEffect(() => { powerRef.current = power; }, [power]);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { roundRef.current = round; }, [round]);

  useEffect(() => {
    if (phase !== "playing") return;
    const timer = window.setInterval(() => {
      setSeconds(s => {
        if (s <= 1) {
          const p = powerRef.current;
          const won = p >= 50;
          phaseRef.current = won ? "won" : "lost";
          setPhase(won ? "won" : "lost");
          setMessage(won ? "Time! You held your ground and won the round." : "Time! Your opponent pushed your arm down.");
          if (won) setWins(v => v + 1); else setLosses(v => v + 1);
          return 0;
        }
        return s - 1;
      });
      setPower(p => {
        const cpu = difficulty === "Hard" ? 2.2 : difficulty === "Easy" ? 0.9 : 1.5;
        const next = Math.max(0, Math.min(100, p - cpu * (0.65 + Math.random() * 0.8)));
        if (next <= 0 || next >= 100) {
          const won = next >= 100;
          phaseRef.current = won ? "won" : "lost";
          setPhase(won ? "won" : "lost");
          setMessage(won ? "PIN! You smashed the opponent!" : "PIN! Your opponent won this round.");
          if (won) setWins(v => v + 1); else setLosses(v => v + 1);
        }
        return next;
      });
    }, 450);
    return () => window.clearInterval(timer);
  }, [phase, difficulty]);

  function start() {
    setPower(50); powerRef.current = 50; setSeconds(20);
    setPhase("playing"); phaseRef.current = "playing";
    setMessage("Tap PULL! Build power and pin your opponent.");
  }
  function pull() {
    if (phaseRef.current !== "playing") return;
    setPower(p => {
      const next = Math.min(100, p + (difficulty === "Hard" ? 3.0 : 3.8) + Math.random() * 2.5);
      powerRef.current = next;
      if (next >= 100) {
        setPhase("won"); phaseRef.current = "won"; setMessage("PIN! You smashed the opponent!");
        setWins(v => v + 1);
      }
      return next;
    });
  }
  function nextRound() {
    if (round >= 3 || wins >= 2 || losses >= 2) {
      setRound(1); roundRef.current = 1; setWins(0); setLosses(0);
      setMessage("New match! Ready for another best-of-three?");
    } else {
      setRound(r => r + 1); roundRef.current = round + 1;
      setMessage("Next round. Can you take the match?");
    }
    setPower(50); powerRef.current = 50; setSeconds(20); setPhase("ready"); phaseRef.current = "ready";
  }
  const tilt = (power - 50) * 0.72;
  const matchOver = wins >= 2 || losses >= 2;
  return <section className="panel-card" style={{ display: "grid", gap: 16 }}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
      <div><span className="panel-kicker">ARCADE CHALLENGE</span><h2 style={{ margin: "4px 0" }}>Stickman arm wrestling</h2><p style={{ margin: 0 }}>Best of three · 20 seconds per round</p></div>
      <label style={{ display: "grid", gap: 5, fontSize: 13 }}>Difficulty<select value={difficulty} onChange={e => setDifficulty(e.target.value)} disabled={phase === "playing"} style={{ padding: 9, borderRadius: 8 }}><option>Easy</option><option>Normal</option><option>Hard</option></select></label>
    </div>
    <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "end", gap: 8, background: "linear-gradient(180deg,#eef5f1,#dce9e2)", borderRadius: 16, padding: "18px 8px 8px", overflow: "hidden" }}>
      <div style={{ textAlign: "center" }}><StickFigure side="player" lean={tilt}/><strong style={{ color: "#087c50" }}>YOU</strong></div>
      <div style={{ alignSelf: "center", fontWeight: 900, fontSize: 22, color: "#24342d" }}>VS</div>
      <div style={{ textAlign: "center" }}><StickFigure side="opponent" lean={-tilt}/><strong style={{ color: "#bd5945" }}>OPPONENT</strong></div>
    </div>
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 700 }}><span>Your power</span><span>{seconds}s remaining</span><span>Opponent</span></div>
    <div style={{ height: 16, borderRadius: 20, background: "#e8e9eb", overflow: "hidden", display: "flex" }}><div style={{ width: power + "%", background: "linear-gradient(90deg,#0b9b66,#37c98d)", transition: "width .2s" }}/><div style={{ flex: 1, background: "#df755f" }}/></div>
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#667085" }}><span>YOU {Math.round(power)}%</span><span>OPPONENT {Math.round(100-power)}%</span></div>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", fontWeight: 700 }}><span>Round {round}/3</span><span>Score: {wins} – {losses}</span></div>
    <p role="status" aria-live="polite" style={{ margin: 0, textAlign: "center", fontWeight: 650 }}>{message}</p>
    {phase === "ready" ? <button className="btn btn-primary" onClick={start}>Start wrestling</button> : phase === "playing" ? <button className="btn btn-primary" onClick={pull} style={{ minHeight: 62, fontSize: 20, touchAction: "manipulation" }}>💪 PULL! TAP FAST!</button> : <button className="btn btn-primary" onClick={nextRound}>{matchOver ? "Play another match" : "Next round"}</button>}
    <small style={{ color: "#667085" }}>Arcade-only game. No entry fee, wallet deduction or cash prizes. Tap the PULL button to overpower the opponent.</small>
  </section>;
}
