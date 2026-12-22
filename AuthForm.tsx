"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
export function AuthForm({mode}:{mode:"login"|"signup"}) {
 const [phone,setPhone]=useState(""); const [pin,setPin]=useState(""); const [username,setUsername]=useState(""); const [idNumber,setIdNumber]=useState(""); const [busy,setBusy]=useState(false); const [message,setMessage]=useState("");
 async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setMessage("");
  try {
   const db=createClient();
   // Supabase password auth is used. Phone is the account identifier; PIN is the password.
   // Configure Supabase phone auth/provider policy in the dashboard before production.
   const emailAlias=`${phone.replace(/[^0-9]/g,"")}@phone.pickit.invalid`;
   if(mode==="signup"){
    const {error}=await db.auth.signUp({email:emailAlias,password:pin,options:{data:{phone,username,id_number:idNumber}}});
    if(error) throw error;
    setMessage("Account request submitted. If email confirmation is enabled, complete the confirmation step configured by your administrator. Do not use a real email address here.");
   } else {
    const {error}=await db.auth.signInWithPassword({email:emailAlias,password:pin});
    if(error) throw error; window.location.href="/dashboard";
   }
  } catch(err){setMessage(err instanceof Error?err.message:"Unable to complete request.");} finally{setBusy(false);}
 }
 return <form className="form" onSubmit={submit}>
  {mode==="signup"&&<label className="field">Username<input required minLength={3} maxLength={24} value={username} onChange={e=>setUsername(e.target.value)} /></label>}
  <label className="field">EcoCash / mobile number<input required inputMode="tel" placeholder="077..." value={phone} onChange={e=>setPhone(e.target.value)} /></label>
  {mode==="signup"&&<label className="field">National ID number<input required maxLength={32} value={idNumber} onChange={e=>setIdNumber(e.target.value)} /></label>}
  <label className="field">6-digit PIN<input required type="password" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} value={pin} onChange={e=>setPin(e.target.value)} /></label>
  <div className="notice">A PIN is a password. PickIt stores it through Supabase Auth, not as plain text. A national ID entry is not proof of age or identity.</div>
  <button className="btn" disabled={busy}>{busy?"Please wait…":mode==="signup"?"Create account":"Log in"}</button>
  {message&&<p className="muted">{message}</p>}
 </form>;
}
