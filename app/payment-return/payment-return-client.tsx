"use client";

import Link from "next/link";

export default function PaymentReturnClient() {
  return <main className="workspace"><div className="workspace-inner"><section className="panel-card bootstrap-card">
    <div className="eyebrow">PICKIT · PAYMENT STATUS</div>
    <h1>Payment confirmation is being connected.</h1>
    <p>PickIt will credit your wallet only after Lango confirms the payment through its verified server callback. Returning to this page alone does not confirm a payment.</p>
    <Link className="btn btn-primary" href="/dashboard">Return to PickIt</Link>
  </section></div></main>;
}
