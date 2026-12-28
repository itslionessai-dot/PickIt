"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Result = { status?: string; credited?: boolean; duplicate?: boolean; error?: string };

export default function PaymentReturnClient({
  shortUrl,
  paymentReference
}: {
  shortUrl: string;
  paymentReference: string;
}) {
  const [state, setState] = useState<"checking" | "paid" | "pending" | "failed" | "error">("checking");
  const [message, setMessage] = useState("Checking your payment directly with Linkwa…");

  useEffect(() => {
    let cancelled = false;

    async function verify() {
      if (!shortUrl || !paymentReference) {
        setState("error");
        setMessage("The payment return details are missing. Open your PickIt wallet and check your transaction history or contact support.");
        return;
      }

      try {
        const query = new URLSearchParams({
          short_url: shortUrl,
          payment_reference: paymentReference
        });
        const response = await fetch(`/api/payments/linkwa/verify?${query.toString()}`, {
          method: "GET",
          cache: "no-store"
        });
        const result = await response.json() as Result;
        if (cancelled) return;

        if (!response.ok) {
          setState("error");
          setMessage(result.error ?? "PickIt could not verify this payment. Please contact support.");
          return;
        }

        if (result.status === "PAID") {
          setState("paid");
          setMessage(result.duplicate ? "This payment was already recorded." : "Your payment has been confirmed and your PickIt wallet has been updated.");
        } else if (result.status === "PENDING") {
          setState("pending");
          setMessage("Linkwa has not confirmed the payment yet. Your wallet has not been credited. Refresh this page in a moment.");
        } else {
          setState("failed");
          setMessage("Linkwa did not complete this payment. Your PickIt wallet has not been credited.");
        }
      } catch {
        if (!cancelled) {
          setState("error");
          setMessage("We could not reach PickIt to verify your payment. Please try again.");
        }
      }
    }

    void verify();
    return () => { cancelled = true; };
  }, [shortUrl, paymentReference]);

  return (
    <main className="app-shell">
      <section className="auth-stage wrap">
        <div className="panel-card" style={{ width: "100%", maxWidth: 560, margin: "48px auto", padding: 32 }}>
          <div className="eyebrow">PICKIT · LINKWA PAYMENT</div>
          <h1 style={{ marginTop: 16 }}>
            {state === "paid" ? "Payment confirmed." : state === "checking" ? "Checking payment." : "Payment update."}
          </h1>
          <p role="status" aria-live="polite">{message}</p>
          <p style={{ marginTop: 24 }}>
            <Link href="/dashboard">Return to PickIt</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
