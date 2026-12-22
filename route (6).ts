import {NextRequest,NextResponse} from "next/server";
import {currentUser} from "@/lib/auth";
import {createAdminClient} from "@/lib/supabase/admin";
import {z} from "zod";
export async function POST(req:NextRequest,{params}:{params:Promise<{id:string}>}){
 const user=await currentUser(); if(!user)return NextResponse.json({error:"Log in first."},{status:401});
 const body=z.object({side:z.enum(["black","yellow"])}).safeParse(await req.json().catch(()=>null));
 if(!body.success)return NextResponse.json({error:"Choose black or yellow."},{status:400});
 const {id}=await params;
 try{
  const db=createAdminClient(); const {data:profile}=await db.from("profiles").select("status").eq("id",user.id).maybeSingle();
  if(profile?.status!=="active")return NextResponse.json({error:"Your account is awaiting administrator approval."},{status:403});
  const {data:challenge,error}=await db.from("challenges").select("id,creator_id,status").eq("id",id).single();
  if(error||!challenge||challenge.status!=="open")return NextResponse.json({error:"Challenge is not available."},{status:404});
  if(challenge.creator_id===user.id)return NextResponse.json({error:"You cannot join your own challenge."},{status:400});
  const {error:insertError}=await db.from("picks").insert({challenge_id:id,user_id:user.id,side:body.data.side,status:"pending"});
  if(insertError)throw insertError;
  return NextResponse.json({message:"Your pick has been recorded as pending. No money has been collected or wagered."},{status:201});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Server error."},{status:500})}
}
