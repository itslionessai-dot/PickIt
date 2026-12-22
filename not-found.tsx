import Link from "next/link";
import { Shell } from "@/components/Shell";
export default function NotFound() {
  return <Shell><section className="section"><h2>Page not found</h2><Link className="btn" href="/">Return home</Link></section></Shell>;
}
