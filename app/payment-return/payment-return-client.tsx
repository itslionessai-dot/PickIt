"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

type PaymentStatus = "pending" | "succeeded" | "failed" | "unknown";

export default function PaymentReturnClient() {
  const searchParams = useSearchParams();
  const reference = searchParams.get("reference") ?? "";
  const [status, setStatus] = useState<PaymentStatus>("pending");
  const [message, setMessage] = useState("Waiting for Lango to confirm your payment…");
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (!reference) {
      setStatus("unknown");
      setMessage("No deposit reference was supplied. Open your wallet to check your deposit history.");
      setChecking(false);
      return;
    }
    let active = true;
    let attempts = 0;
    const check = async () => {
      try {
        const response = await fetch("/api/payments/lango/status?reference=" + encodeURIComponent(reference), { cache: "no-store" });
        const data = await response.json();
        if (!active) return;
        if (!response.ok) throw new Error(data.error ?? "Could not check payment status.");
        setStatus(data.status ?? "pending");
        if (data.status === "succeeded") {
          setMessage("Payment confirmed. Your PickIt wallet has been credited.");
          setChecking(false);
        } else if (data.status === "failed") {
          setMessage("Lango did not complete this payment. Your PickIt wallet has not been credited.");
          setChecking(false);
        } else {
          setMessage("Payment request received. Approve the mobile-money prompt on your phone. PickIt will credit your wallet after Lango confirms it.");
          attempts += 1;
          if (attempts >= 36) setChecking(false);
        }
      } catch (error) {
        if (!active) return;
        setMessage(error instanceof Error ? error.message : "Payment status is temporarily unavailable.");
        attempts += 1;
        if (attempts >= 36) setChecking(false);
      }
    };
    void check();
    const timer = window.setInterval(() => { if (active && attempts < 36) void check(); }, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [reference]);

  return <main className="workspace"><div className="workspace-inner"><section className="panel-card bootstrap-card payment-return-card">
    <div className="eyebrow">PICKIT · PAYMENT STATUS</div>
    <div className={"payment-status-orb " + status} aria-live="polite">
      {status === "succeeded" ? "✓" : status === "failed" ? "!" : <span className="payment-spinner large" />}
    </div>
    <h1>{status === "succeeded" ? "Payment confirmed." : status === "failed" ? "Payment not completed." : "Processing your payment."}</h1>
    <p>{message}</p>
    {reference && <div className="payment-reference"><small>DEPOSIT REFERENCE</small><strong>{reference}</strong></div>}
    {checking && <div className="payment-live-note"><span className="payment-pulse"/> Checking Lango confirmation automatically</div>}
    <div className="payment-return-actions"><Link className="btn btn-primary" href="/dashboard">Return to PickIt</Link><button className="btn btn-quiet" onClick={() => window.location.reload()}>Check again</button></div>
  </section></div></main>;
}
