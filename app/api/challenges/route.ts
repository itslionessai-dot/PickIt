import { NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const stakes=[1,5,10,20,30,50];
const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZ";
function makeCode(){let code="";for(let i=0;i<6;i++)code+=alphabet[randomInt(alphabet.length)];return code;}

export async function GET(){
 const supabase=await createClient();const {data:{user}}=await supabase.auth.getUser();
 if(!user)return NextResponse.json({error:"Sign in required."},{status:401});
 const db=createAdminClient();
 const {data,error}=await db.from("challenges").select("id,code,title,description,stake,status,creator_side,created_at").or("status.in.(open,active),creator_id.eq."+user.id).order("created_at",{ascending:false}).limit(50);
 if(error)return NextResponse.json({error:error.message},{status:400});
 return NextResponse.json({challenges:data??[]});
}

export async function POST(request:Request){
 const supabase=await createClient();const {data:{user}}=await supabase.auth.getUser();
 if(!user)return NextResponse.json({error:"Sign in required."},{status:401});
 const db=createAdminClient();
 const {data:profile}=await db.from("profiles").select("status").eq("id",user.id).maybeSingle();
 if(profile?.status!=="active")return NextResponse.json({error:"Your account is awaiting approval or is not active."},{status:403});
 const body=await request.json();const title=String(body.title??"").trim();const description=String(body.description??"").trim();const stake=Number(body.stake);const side=body.side==="yellow"?"yellow":"black";
 if(title.length<3||title.length>80||description.length>500||!stakes.includes(stake))return NextResponse.json({error:"Enter a valid title, description and challenge amount."},{status:400});
 let inserted:any=null;let lastError:any=null;
 for(let attempt=0;attempt<4;attempt++){const {data,error}=await db.from("challenges").insert({creator_id:user.id,code:makeCode(),title,description,stake,creator_side:side,status:"pending_review"}).select("id,code,title,status").single();if(!error){inserted=data;break;}lastError=error;}
 if(!inserted)return NextResponse.json({error:lastError?.message??"Could not create a unique challenge code."},{status:400});
 await db.from("admin_audit_log").insert({actor_id:user.id,action:"challenge_submitted",target_type:"challenges",target_id:inserted.id});
 return NextResponse.json({challenge:inserted,note:"Challenge submitted for review. No money has been collected or reserved."});
}
