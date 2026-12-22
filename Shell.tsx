import Link from "next/link";
export function Shell({children}:{children:React.ReactNode}) {
  return <>
    <header className="wrap nav"><Link className="brand" href="/">pick<span>it</span>.</Link><nav className="links"><Link href="/place">Place</Link><Link href="/funds">Funds</Link><Link href="/you">You</Link><Link href="/login">Log in</Link></nav></header>
    <main className="wrap">{children}</main>
    <footer className="wrap footer"><div className="row"><span>© COPYRIGHT BY CLAN</span><span><a href="/how-to-play">How to play</a> · <a href="/rules">Rules</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/responsible-play">Responsible play</a> · <a href="/contact">Contact</a></span></div></footer>
  </>;
}
export function Menu(){return <nav className="menu"><Link href="/dashboard">Overview</Link><Link href="/place">Challenges</Link><Link href="/funds">Funds</Link><Link href="/you">Profile</Link><Link href="/admin">Admin</Link></nav>}
