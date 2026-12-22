import {Shell,Menu} from "@/components/Shell";
import {requireAdmin} from "@/lib/auth";
import {redirect} from "next/navigation";
import {createAdminClient} from "@/lib/supabase/admin";
export default async function Admin(){
 const gate=await requireAdmin(); if(!gate.user)redirect("/login"); const db=createAdminClient();
 const [{count:users},{count:challenges},{data:pending},{data:events}]=await Promise.all([
  db.from("profiles").select("*",{count:"exact",head:true}),
  db.from("challenges").select("*",{count:"exact",head:true}),
  db.from("profiles").select("id,username,phone,status,created_at").eq("status","pending").limit(30),
  db.from("payment_events").select("id,provider,event_type,status,created_at").order("created_at",{ascending:false}).limit(20)
 ]);
 return <Shell><section className="section"><div className="eyebrow">Restricted operations</div><h2>Admin control room</h2><Menu/>
 <div className="notice">Inspection mode. All money movement is disabled. This dashboard shows database records; it does not fabricate payment success. Grant admin access through the private admin_users table using a trusted operator account.</div>
 <div className="grid"><div className="panel"><div className="small">Registered profiles</div><div className="stat">{users||0}</div></div><div className="panel"><div className="small">Challenges</div><div className="stat">{challenges||0}</div></div><div className="panel"><div className="small">Pending reviews</div><div className="stat">{pending?.length||0}</div></div></div>
 <h3>Pending account reviews</h3><div className="panel">{pending?.length?<table className="table"><thead><tr><th>Username</th><th>Mobile</th><th>Status</th><th>Joined</th></tr></thead><tbody>{pending.map((p:any)=><tr key={p.id}><td>{p.username||"—"}</td><td>{p.phone||"—"}</td><td>{p.status}</td><td>{new Date(p.created_at).toLocaleDateString()}</td></tr>)}</tbody></table>:<div className="empty">No pending reviews.</div>}</div>
 <h3 style={{marginTop:28}}>Payment event audit</h3><div className="panel">{events?.length?<table className="table"><thead><tr><th>Provider</th><th>Event</th><th>Status</th><th>Date</th></tr></thead><tbody>{events.map((e:any)=><tr key={e.id}><td>{e.provider}</td><td>{e.event_type}</td><td>{e.status}</td><td>{new Date(e.created_at).toLocaleString()}</td></tr>)}</tbody></table>:<div className="empty">No provider events recorded.</div>}</div>
 </section></Shell>;
}
