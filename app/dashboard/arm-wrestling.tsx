"use client";

import { useCallback, useEffect, useState } from "react";

type Round = {
  roundNo: number;
  secondsRemaining: number;
  frozen: boolean;
  redCount: number;
  blueCount: number;
  myEntry: { side: "red" | "blue"; practice_amount: number; round_no: number } | null;
  previousRound: { roundNo: number; red: number; blue: number; outcome: string; winnerSide: "red" | "blue" | null };
};

function Wrestler({ side, eyeMode, lean }: { side: "red" | "blue"; eyeMode: boolean; lean: number }) {
  const skin = "#f0bd91";
  const accent = side === "red" ? "#ff535b" : "#4b9eff";
  const flip = side === "blue" ? "translate(240 0) scale(-1 1)" : "";
  return <svg viewBox="0 0 240 205" role="img" aria-label={side + " stickman wrestler"} className={"arm-wrestler " + side}>
    <defs><filter id={"eye-glow-" + side}><feGaussianBlur stdDeviation="3.2" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
    <g transform={flip}>
      <circle cx="73" cy="37" r="20" fill={skin} stroke="#10243b" strokeWidth="5"/>
      <path d="M55 31 Q73 8 91 31" fill="none" stroke="#10243b" strokeWidth="7" strokeLinecap="round"/>
      <circle cx="66" cy="38" r="2.8" fill={eyeMode ? accent : "#26384a"} filter={eyeMode ? "url(#eye-glow-" + side + ")" : undefined}/>
      <circle cx="80" cy="38" r="2.8" fill={eyeMode ? accent : "#26384a"} filter={eyeMode ? "url(#eye-glow-" + side + ")" : undefined}/>
      <path d="M72 59 L76 119 L49 169 M76 119 L105 169" fill="none" stroke="#e2eaf2" strokeWidth="11" strokeLinecap="round"/>
      <path d="M73 72 L40 99 L112 99" fill="none" stroke="#e2eaf2" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round"/>
      <g transform={"rotate(" + lean + " 112 99)"} className="arm-wrestler-arm">
        <path d="M112 99 L150 68 L179 94" fill="none" stroke={accent} strokeWidth="13" strokeLinecap="round" strokeLinejoin="round"/>
        <circle cx="181" cy="95" r="11" fill={skin} stroke="#10243b" strokeWidth="4"/>
      </g>
    </g>
  </svg>;
}

export default function ArmWrestlingGame() {
  const [round, setRound] = useState<Round | null>(null);
  const [amount, setAmount] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Connecting to the live arena…");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/arm-wrestling/round", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Arena is unavailable.");
      setRound(data as Round);
      setMessage(data.myEntry ? "Your pick is locked for this round." : data.frozen ? "Entries are frozen. Get ready for the next round." : "Choose your side before the final three seconds.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not connect to the arena.");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 1000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function enter(side: "red" | "blue") {
    if (!round || round.frozen || round.myEntry || busy) return;
    setBusy(true); setMessage("Locking your pick…");
    try {
      const response = await fetch("/api/arm-wrestling/round", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ side, amount })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not enter this round.");
      setMessage(data.message ?? "Pick locked.");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not enter this round.");
      await refresh();
    } finally { setBusy(false); }
  }

  const seconds = round?.secondsRemaining ?? 10;
  const eyeMode = seconds === 3 ? "red" : seconds <= 2 ? "blue" : "none";
  const goMode = seconds === 1;
  const redLean = round && round.redCount < round.blueCount ? -14 : round && round.redCount > round.blueCount ? 14 : 0;
  const blueLean = -redLean;
  const previous = round?.previousRound;
  const previousText = !previous || previous.outcome === "no_contest" ? "No entries last round" :
    previous.outcome === "one_sided" ? "One-sided round · no winner" :
    previous.outcome === "draw" ? "Equal sides · round cancelled" :
    (previous.winnerSide === "red" ? "Red" : "Blue") + " won the previous round";

  return <section className="arm-arena panel-card">
    <div className="arm-arena-head"><div><span className="panel-kicker">LIVE COMMUNITY ROUND</span><h2>Stickman Arm Wrestling</h2><p>Pick Red or Blue during the 10-second entry window. The smaller side wins the round.</p></div><div className="arm-round-badge"><small>ROUND</small><strong>#{round?.roundNo ?? "—"}</strong></div></div>
    <div className={"arm-arena-stage " + (goMode ? "full-camera" : "") + (eyeMode !== "none" ? " eye-closeup " + eyeMode : "")}>
      <div className="arm-arena-vignette"/>
      <div className="arm-wrestler-side red-side"><Wrestler side="red" eyeMode={eyeMode === "red"} lean={redLean}/><b>RED</b><span>{round?.redCount ?? 0} players</span></div>
      <div className="arm-vs-mark">{goMode ? "GO!" : eyeMode === "red" ? "3" : eyeMode === "blue" ? String(seconds) : "VS"}</div>
      <div className="arm-wrestler-side blue-side"><Wrestler side="blue" eyeMode={eyeMode === "blue"} lean={blueLean}/><b>BLUE</b><span>{round?.blueCount ?? 0} players</span></div>
      <div className="arm-camera-label">{eyeMode === "red" ? "RED EYES · ACTION CAM" : eyeMode === "blue" ? "BLUE EYES · ACTION CAM" : goMode ? "FULL ARENA · ROUND LOCKED" : "ARENA CAMERA"}</div>
    </div>
    <div className="arm-round-clock"><div><small>TIME TO LOCK</small><strong className={seconds <= 3 ? "urgent" : ""}>{seconds}s</strong></div><div className="arm-clock-track"><span style={{width: ((seconds / 10) * 100) + "%"}}/></div><b>{round?.frozen ? "ENTRIES FROZEN" : "PICK WINDOW OPEN"}</b></div>
    <div className="arm-side-cards">
      <button className={"arm-side-card red " + (round?.myEntry?.side === "red" ? "chosen" : "")} onClick={() => void enter("red")} disabled={!round || round.frozen || Boolean(round.myEntry) || busy}><span>RED SIDE</span><strong>{round?.redCount ?? 0}</strong><small>{round?.myEntry?.side === "red" ? "YOUR PICK" : "JOIN RED"}</small></button>
      <button className={"arm-side-card blue " + (round?.myEntry?.side === "blue" ? "chosen" : "")} onClick={() => void enter("blue")} disabled={!round || round.frozen || Boolean(round.myEntry) || busy}><span>BLUE SIDE</span><strong>{round?.blueCount ?? 0}</strong><small>{round?.myEntry?.side === "blue" ? "YOUR PICK" : "JOIN BLUE"}</small></button>
    </div>
    <div className="arm-entry-row"><div><small>PRESET ENTRY</small><div className="arm-presets"><button className={amount === 1 ? "selected" : ""} onClick={() => setAmount(1)} disabled={Boolean(round?.myEntry)}>$1</button><button className={amount === 5 ? "selected" : ""} onClick={() => setAmount(5)} disabled={Boolean(round?.myEntry)}>$5</button></div></div><div className="arm-entry-note">{round?.myEntry ? "Pick locked for this round" : "Choose a side before 3 seconds remain"}</div></div>
    <p className="arm-arena-message" role="status">{message}</p>
    <div className="arm-previous-result"><span>LAST ROUND</span><b>{previousText}</b></div>
    <small className="arm-practice-note">Live multiplayer practice mode. The $1/$5 presets are not charged and do not affect your PickIt wallet. Cash stakes and payouts are not enabled.</small>
  </section>;
}
