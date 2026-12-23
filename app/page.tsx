"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import BannerStrip from "@/app/components/banner-strip";

type View = "home" | "login" | "register" | "rules";

const econetPattern = /^07[78][0-9]{7}$/;

function normalizeEconetInput(value: string) {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("263")) digits = "0" + digits.slice(3);
  else if (digits.length === 9 && /^[78]/.test(digits)) digits = "0" + digits;
  return digits.slice(0, 10);
}

function normalizeEconet(value: string) {
  const local = normalizeEconetInput(value);
  return "+263" + local.slice(1);
}

function phoneLoginEmail(phone: string) {
  // Internal identity only; players never need an email address.
  return `${phone.replace("+", "")}@phone.pickit.co.zw`.toLowerCase();
}

export default function HomePage() {
  const [view, setView] = useState<View>("home");
  const [phone, setPhone] = useState("");
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const phoneValid = useMemo(() => econetPattern.test(phone.replace(/[\s()-]/g, "")), [phone]);

  async function submitAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    if (!phoneValid) {
      setNotice("Enter a valid 9-digit Econet number after the Zimbabwe prefix: 77 or 78 followed by seven digits.");
      return;
    }
    if (pin.length !== 6 || !/^\d{6}$/.test(pin)) {
      setNotice("Your PIN must contain exactly six digits.");
      return;
    }
    if (view === "register" && username.trim().length < 3) {
      setNotice("Choose a username with at least 3 characters.");
      return;
    }
    setBusy(true);
    const mobile = normalizeEconet(phone);
    try {
      if (view === "register") {
        const { data, error } = await supabase.auth.signUp({
          email: phoneLoginEmail(mobile),
          password: pin,
          options: { data: { username: username.trim(), phone: mobile } }
        });
        if (error) throw error;
        if (data.session) router.push("/dashboard");
        else setNotice("Your account was created. If you are not signed in automatically, ask PickIt support to check the account confirmation settings.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: phoneLoginEmail(mobile), password: pin });
        if (error) throw error;
        router.push("/dashboard");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Account request could not be completed.";
      if (message.toLowerCase().includes("email signups are disabled") || message.toLowerCase().includes("signup is disabled")) {
        setNotice("PickIt registration needs the Email provider enabled in Supabase. Email confirmation must be OFF; players will still use only their Econet number and PIN. No email or SMS is sent.");
      } else {
        setNotice(message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="app-shell">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <header className="topbar wrap">
        <button className="brand" onClick={() => { setView("home"); setNotice(""); }} aria-label="PickIt home">
          <span className="brand-icon">P</span><span>pick<span className="brand-accent">it</span><i>.</i></span>
        </button>
        <nav className="desktop-nav" aria-label="Main navigation">
          <button onClick={() => setView("rules")}>How it works</button>
          <a href="#safety">Play responsibly</a>
        </nav>
        <div className="top-actions">
          <button className="btn btn-quiet" onClick={() => { setView("login"); setNotice(""); }}>Log in</button>
          <button className="btn btn-primary btn-small" onClick={() => { setView("register"); setNotice(""); }}>Create account <span>↗</span></button>
        </div>
      </header>

      {view === "home" && (
        <>
          <section className="hero wrap">
            <div className="hero-copy fade-up">
              <div className="eyebrow"><span className="pulse" /> THE CHALLENGE STARTS HERE</div>
              <h1>Make your pick.<br /><span>Back your side.</span></h1>
              <p>Zimbabwe’s P2P challenge platform. Challenge your people, choose BLACK or YELLOW, and bring the competition to life. Your side. Your people. Your call.</p>
              <div className="hero-buttons">
                <button className="btn btn-primary btn-large" onClick={() => { setView("register"); setNotice(""); }}>Get started <span>↗</span></button>
                <button className="btn btn-outline btn-large" onClick={() => setView("rules")}>Explore PickIt <span>↓</span></button>
              </div>
              <div className="trust-line"><span className="shield">✓</span> Econet numbers only <b>·</b> Built for Zimbabwe</div>
            </div>

            <div className="arena-wrap fade-in">
              <div className="orbit orbit-a" /><div className="orbit orbit-b" />
              <div className="arena-card">
                <div className="arena-top"><span className="live-tag"><i /> PICK YOUR SIDE</span><span className="arena-index">PKT / 001</span></div>
                <div className="arena-heading">THE FACE-OFF</div>
                <div className="arena-question">Who takes<br />the win?</div>
                <div className="versus">
                  <div className="team team-black"><small>TAKE SIDE</small><strong>BLACK</strong><span>01</span></div>
                  <div className="vs">VS</div>
                  <div className="team team-yellow"><small>TAKE SIDE</small><strong>YELLOW</strong><span>02</span></div>
                </div>
                <div className="arena-bottom"><span>YOUR CALL. YOUR SIDE.</span><span className="arrow-round">↗</span></div>
              </div>
              <div className="float-chip chip-top"><span className="chip-dot" /> YOUR NEXT CHALLENGE</div>
              <div className="float-chip chip-bottom">CLAN TECH <b>✳</b></div>
            </div>
          </section>

          <section className="ticker" aria-label="PickIt features"><div className="ticker-track"><span>CHOOSE YOUR SIDE</span><b>✳</b><span>CREATE A CHALLENGE</span><b>✳</b><span>INVITE YOUR OPPONENT</span><b>✳</b><span>CHOOSE YOUR SIDE</span><b>✳</b><span>CREATE A CHALLENGE</span><b>✳</b></div></section>

          <section className="steps wrap" id="how">
            <div className="section-intro"><div className="eyebrow">THE PLAYBOOK</div><h2>Three moves.<br /><span>One face-off.</span></h2><p>Getting into a challenge should be simple. PickIt keeps the experience clear from the first move.</p></div>
            <div className="step-grid">
              <article className="step-card"><span className="step-no">01 / CREATE</span><div className="step-icon">＋</div><h3>Set the challenge</h3><p>Give your challenge a title, set the terms and choose your side.</p></article>
              <article className="step-card"><span className="step-no">02 / INVITE</span><div className="step-icon step-icon-blue">⌁</div><h3>Share your code</h3><p>Invite one opponent with a unique challenge code to take the other side.</p></article>
              <article className="step-card"><span className="step-no">03 / FOLLOW</span><div className="step-icon step-icon-yellow">↗</div><h3>Follow the action</h3><p>Keep track of your challenge and its status from your PickIt space.</p></article>
            </div>
          </section>

          <section className="responsible wrap" id="safety"><div><div className="eyebrow">BUILT WITH CARE</div><h2>Good competition.<br /><span>Clear rules.</span></h2></div><p>PickIt is designed for fair play, transparent challenge terms and secure account handling. Real-money features will only operate where the required regulatory and payment approvals are in place.</p></section>
        </>
      )}

      {(view === "login" || view === "register") && (
        <><BannerStrip/><section className="auth-stage wrap">
          <div className="auth-aside"><div className="eyebrow"><span className="pulse" /> WELCOME TO PICKIT</div><h1>{view === "register" ? <>Your side.<br /><span>Your game.</span></> : <>Good to see<br /><span>you again.</span></>}</h1><p>{view === "register" ? "Create your PickIt account and get ready to choose your side." : "Sign in to get back to your challenges and your PickIt space."}</p><div className="auth-note"><span>✳</span> Econet mobile numbers only</div></div>
          <form className="auth-card" onSubmit={submitAccount}>
            <div className="auth-card-head"><span className="form-kicker">{view === "register" ? "NEW PLAYER" : "PLAYER ACCESS"}</span><h2>{view === "register" ? "Create account" : "Welcome back"}</h2><p>{view === "register" ? "A few details to get you started." : "Enter your details to continue."}</p></div>
            {view === "register" && <label>Username<input value={username} onChange={e => setUsername(e.target.value)} placeholder="Choose a username" autoComplete="username" minLength={3} maxLength={24} /></label>}
            <label>Econet mobile number<div className="phone-field"><span>🇿🇼 ZW</span><input value={phone} onChange={e => setPhone(normalizeEconetInput(e.target.value))} placeholder="0771234567" inputMode="numeric" autoComplete="tel" maxLength={12} /></div><small>Enter 9 digits after the local 0 (077 or 078). If you type the international prefix 263, PickIt converts it to 0 automatically. No SMS code is sent.</small></label>
            <label>6-digit PIN<div className="pin-field"><input value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="••••••" inputMode="numeric" type={showPin ? "text" : "password"} autoComplete={view === "register" ? "new-password" : "current-password"} maxLength={6} /><button type="button" onClick={() => setShowPin(!showPin)}>{showPin ? "HIDE" : "SHOW"}</button></div></label>
            {notice && <div className="form-notice" role="status">{notice}</div>}
            <button className="btn btn-primary submit-btn" type="submit" disabled={busy}>{busy ? "PLEASE WAIT…" : view === "register" ? "Create my account ↗" : "Log in ↗"}</button>
            <p className="switch-auth">{view === "register" ? "Already have an account?" : "New to PickIt?"} <button type="button" onClick={() => { setView(view === "register" ? "login" : "register"); setNotice(""); }}>{view === "register" ? "Log in" : "Create account"}</button></p>
            <p className="secure-copy">Your PIN should never be shared. PickIt will never ask you to disclose it to another player.</p>
          </form>
        </section></>
      )}

      {view === "rules" && <section className="rules-stage wrap"><button className="back-link" onClick={() => setView("home")}>← Back to PickIt</button><div className="eyebrow">THE PLAYBOOK</div><h1>Know the rules.<br /><span>Then make your pick.</span></h1><div className="rules-grid"><article><b>01</b><h3>Create</h3><p>Set a clear challenge title and description. Choose BLACK or YELLOW as your side.</p></article><article><b>02</b><h3>Invite</h3><p>Share your unique code with one opponent. They choose the other side to join.</p></article><article><b>03</b><h3>Play fair</h3><p>Challenge terms should be clear and agreed before the challenge begins.</p></article></div><button className="btn btn-primary btn-large" onClick={() => setView("register")}>Create account ↗</button></section>}

      <footer className="footer wrap"><a className="footer-brand" href="/">pick<span>it.</span></a><span>© {new Date().getFullYear()} PickIt · A Clan Tech experience</span><span className="footer-links"><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="mailto:betitforever@gmail.com">Support</a></span><span>Service To The Community</span></footer>
    </main>
  );
}
