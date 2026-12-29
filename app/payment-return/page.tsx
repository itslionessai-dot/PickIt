import { Suspense } from "react";
import PaymentReturnClient from "./payment-return-client";

export default function PaymentReturnPage() {
  return <Suspense fallback={<main className="workspace"><div className="workspace-inner"><section className="panel-card bootstrap-card">Loading payment status…</section></div></main>}>
    <PaymentReturnClient />
  </Suspense>;
}
