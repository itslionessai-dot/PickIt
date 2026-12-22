const features = [
  {
    number: "01",
    title: "Create a challenge",
    description: "Set up a challenge and choose the side you believe will win."
  },
  {
    number: "02",
    title: "Invite an opponent",
    description: "Share your challenge code and let one opponent take the other side."
  },
  {
    number: "03",
    title: "Follow the outcome",
    description: "Track your challenge as PickIt develops its verified challenge workflow."
  }
];

export default function HomePage() {
  return (
    <main className="site-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="PickIt home">
          <span className="brand-mark">P</span>
          <span>pick<span>it.</span></span>
        </a>
        <div className="top-note">A Clan Tech experience</div>
      </header>

      <section className="hero">
        <div>
          <div className="eyebrow">Choose your side</div>
          <h1>Think you know? <em>PickIt.</em></h1>
          <p className="hero-copy">
            Create a challenge, choose your side and invite someone to take the
            other. A new way to turn friendly competition into a moment worth
            watching.
          </p>
          <div className="hero-actions">
            <a className="btn btn-primary" href="#how-it-works">Discover how it works <span aria-hidden="true">&nbsp;↗</span></a>
            <a className="btn btn-secondary" href="#status">Platform status</a>
          </div>
          <p className="notice">
            PickIt is currently being built. Account registration, deposits,
            withdrawals and real-money play are not enabled on this preview.
          </p>
        </div>

        <div className="preview" aria-label="Illustration of a PickIt challenge">
          <div className="preview-head">
            <span><i className="live-dot" /> CHALLENGE PREVIEW</span>
            <span>01 / 01</span>
          </div>
          <div className="challenge-card">
            <div className="card-label">The face-off</div>
            <div className="challenge-title">Which side are you on?</div>
            <div className="sides">
              <div className="side side-black">SIDE A<strong>BLACK</strong></div>
              <div className="side side-yellow">SIDE B<strong>YELLOW</strong></div>
            </div>
            <div className="code-row">
              <span>DEMO CHALLENGE CODE</span>
              <strong>PKT-••••</strong>
            </div>
          </div>
          <div className="code-row">
            <span>Made for friendly competition</span>
            <span>Pick your side ↗</span>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="feature-strip" aria-label="How PickIt works">
        {features.map((feature) => (
          <article className="feature" key={feature.number}>
            <div className="feature-number">{feature.number}</div>
            <h2>{feature.title}</h2>
            <p>{feature.description}</p>
          </article>
        ))}
      </section>

      <footer id="status" className="footer">
        <span>© {new Date().getFullYear()} <strong>PickIt</strong> · A Clan Tech project</span>
        <span>Service To The Community</span>
      </footer>
    </main>
  );
}
