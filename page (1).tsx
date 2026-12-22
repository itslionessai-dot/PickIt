import {Shell,Menu} from "@/components/Shell";
import {createClient} from "@/lib/supabase/server";
import {redirect} from "next/navigation";
export default async function Funds(){
 const db=await createClient(); const {data:{user}}=await db.auth.getUser(); if(!user)redirect("/login");
 const {data:tx}=await db.from("wallet_transactions").select("id,kind,amount,status,reference,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(30);
 return <Shell><section className="section"><div className="eyebrow">Wallet and records</div><h2>Funds</h2><Menu/>
 <div className="notice">Payment operations are currently locked. Add Payonify credentials only as server-side secrets after your Payonify project is enabled. No deposit, withdrawal or wallet credit is processed until the provider contract and webhook verification are configured.</div>
 <div className="panel" style={{marginTop:18}}><h3>Wallet ledger</h3><p className="muted">Your balance is calculated from verified ledger entries. There is no editable balance field.</p>
 {tx?.length?<table className="table"><thead><tr><th>Type</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead><tbody>{tx.map((t:any)=><tr key={t.id}><td>{t.kind}</td><td>${Number(t.amount).toFixed(2)}</td><td>{t.status}</td><td>{new Date(t.created_at).toLocaleDateString()}</td></tr>)}</tbody></table>:<div className="empty">No wallet transactions.</div>}</div></section></Shell>;
}
