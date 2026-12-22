import Link from "next/link"; import {Shell} from "@/components/Shell"; import {AuthForm} from "@/components/AuthForm";
export default function Login(){return <Shell><section className="section"><div className="eyebrow">Welcome back</div><h2>Log in to PickIt</h2><AuthForm mode="login"/><p className="muted">New to PickIt? <Link href="/signup">Create an account</Link></p></section></Shell>}
