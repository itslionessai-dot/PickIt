import Link from "next/link";
import { Shell } from "@/components/Shell";
export default function Home() {
  return <Shell>
    <section className="hero">
      <div className="eyebrow">Clan Tech presents</div>
      <h1>Make a challenge.<br/><span style={{color:"var(--green)"}}>Pick your side.</span></h1>
      <p>PickIt brings people together through simple, code-based challenges. Browse open challenges, choose a side and follow every activity from your account.</p>
      <div className="actions"><Link className="btn" href="/signup">Get started</Link><Link className="btn secondary" href="/place">Explore challenges</Link></div>
    </section>
    <section className="grid">
      <article className="panel"><h3>01 · Create</h3><p>Set a challenge, choose one of the available stakes and share your six-letter code.</p></article>
      <article className="panel"><h3>02 · Pick</h3><p>Join an available challenge and choose the black or yellow card.</p></article>
      <article className="panel"><h3>03 · Track</h3><p>See your challenge status and account activity in one place.</p></article>
    </section>
    <div className="notice">PickIt inspection build: payment and real-money wagering remain disabled until provider credentials, payment documentation, operational controls and required approvals are configured. No demo balance is redeemable.</div>
  </Shell>;
}
