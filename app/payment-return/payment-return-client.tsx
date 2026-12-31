"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

export default function PaymentReturnClient() {
  const [reference, setReference] = useState("");
  const [status, setStatus] = useState("checking");
  const [message, setMessage] = useState("Checking the verified ContiPay payment status…");
  const [busy, setBusy] = useState(false);

  const check = useCallback(async (referenceValue: string) => {
    if (!referenceValue) {
      setStatus("missing");
      setMessage("No PickIt deposit reference was supplied. Open your wallet to review any pending deposit.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(
        "/api/payments/contipay/status?reference=" + encodeURIComponent(referenceValue),
        { cache: "no-store" }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not verify the payment status.");
      if (data.status === "succeeded" && data.credited) {
        setStatus("succeeded");
        setMessage("ContiPay has confirmed your payment and your PickIt wallet has been credited.");
      } else if (data.status === "failed" || data.status === "expired") {
        setStatus("failed");
        setMessage("ContiPay reports that this payment did not complete. If money was deducted, contact PickIt support with your reference.");
      } else {
        setStatus("pending");
        setMessage(data.message ?? "Your EcoCash payment is still being confirmed. Do not create another deposit while this one is pending.");
      }
    } catch (error) {
      setStatus("pending");
      setMessage(error instanceof Error ? error.message : "The payment status could not be checked. Your deposit remains pending.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("reference") ?? "";
    setReference(value);
    void check(value);
  }, [check]);

  return <main className="workspace"><div className="workspace-inner"><section className="panel-card bootstrap-card">
    <div className="eyebrow">PICKIT · LANGO PAYMENT STATUS</div>
    <h1>{status === "succeeded" ? "Payment confirmed." : status === "failed" ? "Payment not completed." : "Checking your payment."}</h1>
    <p>{message}</p>
    {reference && <p><strong>Deposit reference: {reference}</strong></p>}
    {status !== "succeeded" && <button className="btn btn-outline" type="button" disabled={busy} onClick={() => void check(reference)}>{busy ? "Checking…" : "Check payment again ↻"}</button>}
    <Link className="btn btn-primary" href="/dashboard">Return to PickIt</Link>
  </section></div></main>;
}
