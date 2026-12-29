"use client";

import Link from "next/link";

export default function PaymentReturnClient() {
  return <main className="workspace"><div className="workspace-inner"><section className="panel-card bootstrap-card">
    <div className="eyebrow">PICKIT · PAYMENT STATUS</div>
    <h1>Checking your payment.</h1>
    <p>PickIt credits your wallet only after Linkwa confirms the payment through its verified server callback. Returning to this page alone does not confirm a payment. If your balance has not updated, please wait for confirmation or contact support with your deposit reference.</p>
    <Link className="btn btn-primary" href="/dashboard">Return to PickIt</Link>
  </section></div></main>;
}
