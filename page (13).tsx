import Link from "next/link";
import {Shell} from "@/components/Shell";
import {AuthForm} from "@/components/AuthForm";
export default function Signup(){return <Shell><section className="section"><div className="eyebrow">Join PickIt</div><h2>Create your account</h2><p className="muted">Use your mobile number and a private six-digit PIN.</p><AuthForm mode="signup"/><p className="muted">Already registered? <Link href="/login">Log in</Link></p></section></Shell>}
