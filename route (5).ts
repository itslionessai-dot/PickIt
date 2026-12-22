import {NextRequest,NextResponse} from "next/server";
import {currentUser} from "@/lib/auth";
import {createAdminClient} from "@/lib/supabase/admin";
import {z} from "zod";
const schema=z.object({title:z.string().trim().min(3).max(80),description:z.string().max(500).optional().default(""),stake:z.union([z.literal(1),z.literal(5),z.literal(10),z.literal(20),z.literal(30),z.literal(50)])});
export async function POST(req:NextRequest){
 const user=await currentUser(); if(!user)return NextResponse.json({error:"Log in first."},{status:401});
 const parsed=schema.safeParse(await req.json().catch(()=>null)); if(!parsed.success)return NextResponse.json({error:"Invalid challenge details."},{status:400});
 try{
  const db=createAdminClient(); const {data:profile}=await db.from("profiles").select("status").eq("id",user.id).maybeSingle();
  if(profile?.status!=="active")return NextResponse.json({error:"Your account is awaiting administrator approval."},{status:403});
  const code=Array.from({length:6},()=>"ABCDEFGHIJKLMNOPQRSTUVWXYZ"[Math.floor(Math.random()*26)]).join("");
  const {data,error}=await db.from("challenges").insert({creator_id:user.id,code,title:parsed.data.title,description:parsed.data.description,stake:parsed.data.stake,status:"open"}).select("id,code").single();
  if(error)throw error; return NextResponse.json(data,{status:201});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Server error."},{status:500})}
}
