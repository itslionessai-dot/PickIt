import {NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {createAdminClient} from "@/lib/supabase/admin";

export async function POST(request:Request){
 const auth=await createClient();const {data:{user}}=await auth.auth.getUser();
 if(!user)return NextResponse.json({error:"Sign in required."},{status:401});
 const body=await request.json();const code=String(body.code??"").trim().toUpperCase();
 if(!/^[A-Z]{6}$/.test(code))return NextResponse.json({error:"Enter a valid six-letter challenge code."},{status:400});
 const db=createAdminClient();
 const {data:profile}=await db.from("profiles").select("status").eq("id",user.id).maybeSingle();
 if(profile?.status!=="active")return NextResponse.json({error:"Your account is awaiting approval or is not active."},{status:403});
 const {data:challenge,error:lookupError}=await db.from("challenges").select("id,creator_id,status,creator_side").eq("code",code).maybeSingle();
 if(lookupError)return NextResponse.json({error:lookupError.message},{status:400});
 if(!challenge)return NextResponse.json({error:"Challenge code not found."},{status:404});
 if(challenge.creator_id===user.id)return NextResponse.json({error:"You cannot join your own challenge."},{status:400});
 if(!["open","active"].includes(challenge.status))return NextResponse.json({error:"This challenge is not open for joining."},{status:409});
 const side=challenge.creator_side==="black"?"yellow":"black";
 const {data:entry,error}=await db.from("challenge_entries").insert({challenge_id:challenge.id,user_id:user.id,side,status:"pending"}).select("id,status").single();
 if(error)return NextResponse.json({error:"This challenge already has an opponent, or your request could not be accepted."},{status:409});
 await db.from("admin_audit_log").insert({actor_id:user.id,action:"challenge_join_requested",target_type:"challenge_entries",target_id:entry.id});
 return NextResponse.json({ok:true,entry,message:"Your request to join was sent. It is awaiting review."});
}
