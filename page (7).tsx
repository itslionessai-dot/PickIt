import {Shell,Menu} from "@/components/Shell";
import {createClient} from "@/lib/supabase/server";
import {redirect} from "next/navigation";
import SignOut from "@/components/signout";
export default async function You(){
 const db=await createClient(); const {data:{user}}=await db.auth.getUser(); if(!user)redirect("/login");
 const {data:p}=await db.from("profiles").select("username,phone,status,created_at").eq("id",user.id).maybeSingle();
 return <Shell><section className="section"><div className="eyebrow">Your account</div><h2>You</h2><Menu/><div className="panel stack"><div><div className="small">Username</div><strong>{p?.username||"Not set"}</strong></div><div><div className="small">Mobile</div><strong>{p?.phone||"Not set"}</strong></div><div><div className="small">Account status</div><span className="pill">{p?.status||"pending"}</span></div><div><div className="small">Member since</div><strong>{p?.created_at?new Date(p.created_at).toLocaleDateString():"—"}</strong></div><SignOut/></div></section></Shell>;
}
