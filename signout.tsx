"use client";
import {createClient} from "@/lib/supabase/client";
export default function SignOut(){return <button className="btn secondary" onClick={async()=>{const db=createClient();await db.auth.signOut();window.location.href="/";}}>Sign out</button>}
