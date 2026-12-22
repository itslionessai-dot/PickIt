import Link from "next/link";
import {Shell,Menu} from "@/components/Shell";
import {createClient} from "@/lib/supabase/server";
import {redirect} from "next/navigation";
export default async function Dashboard(){
 const db=await createClient(); const {data:{user}}=await db.auth.getUser(); if(!user)redirect("/login");
 const {data:profile}=await db.from("profiles").select("username,phone,status").eq("id",user.id).maybeSingle();
 const {data:challenges}=await db.from("challenges").select("id,code,title,stake,status,created_at").eq("creator_id",user.id).order("created_at",{ascending:false}).limit(8);
 return <Shell><section className="section"><div className="eyebrow">Your PickIt space</div><h2>Welcome, {profile?.username||"player"}.</h2><Menu/>
 <div className="grid"><div className="panel"><div className="small">Account status</div><div className="stat">{profile?.status||"pending"}</div></div><div className="panel"><div className="small">Wallet</div><div className="stat">USD · 0.00</div><div className="small">Wallet ledger activates after payment approval.</div></div><div className="panel"><div className="small">Your challenges</div><div className="stat">{challenges?.length||0}</div></div></div>
 <h3>Recent challenges</h3>{challenges?.length?<div className="panel">{challenges.map((c:any)=><div className="row" style={{padding:"10px 0",borderBottom:"1px solid var(--line)"}} key={c.id}><span>{c.title} <span className="pill">{c.code}</span></span><span className="small">${c.stake} · {c.status}</span></div>)}</div>:<div className="empty">No challenges yet. <Link href="/place">Explore or create one.</Link></div>}</section></Shell>;
}
