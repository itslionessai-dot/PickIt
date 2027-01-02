import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { contipayConfig, contipayIsEnabled, contipayPaymentPayload, contipayRequest, unwrapContiPay } from "@/lib/contipay";
export const runtime = "nodejs";
function normalizePhone(value: unknown) { let d=String(value??"").replace(/\\D/g,""); if(d.startsWith("263")) d="0"+d.slice(3); if(!d.startsWith("0") && /^[78]/.test(d)) d="0"+d; return /^07[78]\\d{7}$/.test(d) ? d : null; }
export async function POST(request: Request) {
 const auth=await createClient(); const {data:{user}}=await auth.auth.getUser(); if(!user) return NextResponse.json({error:"Sign in required."},{status:401});
 if(!contipayIsEnabled()) return NextResponse.json({error:"ContiPay sandbox deposits are not enabled or configured yet."},{status:503});
 let body:any; try{body=await request.json()}catch{return NextResponse.json({error:"Invalid request body."},{status:400})}
 const amount=Number(body.amount); if(!Number.isFinite(amount)||amount<1||amount>500||Math.abs(amount*100-Math.round(amount*100))>1e-8) return NextResponse.json({error:"Enter an amount between $1 and $500 with up to two decimals."},{status:400});
 const db=createAdminClient(); const {data:profile,error:pe}=await db.from("profiles").select("status,econet_number,phone,username").eq("id",user.id).maybeSingle(); if(pe||!profile||!(["active","pending"].includes(profile.status))) return NextResponse.json({error:"PickIt profile could not be loaded or is not eligible."},{status:403});
 const phone=normalizePhone(body.msisdn||profile.econet_number||profile.phone); if(!phone) return NextResponse.json({error:"Enter a valid Econet number beginning 077 or 078."},{status:400});
 const {data:pending,error:pendingError}=await db.from("wallet_transactions").select("reference,provider_reference,metadata").eq("user_id",user.id).eq("provider","contipay").eq("kind","deposit").eq("status","pending").order("created_at",{ascending:false}).limit(1).maybeSingle();
 if(pendingError) return NextResponse.json({error:"Could not check pending deposits."},{status:500}); if(pending) return NextResponse.json({transaction_reference:pending.reference,status:pending.metadata?.contipay_status||"pending",message:"You already have a deposit awaiting confirmation. Check its status before starting another."});
 const reference="PKT-"+randomUUID().replace(/-/g,"").slice(0,24).toUpperCase();
 const {data:tx,error:insertError}=await db.from("wallet_transactions").insert({user_id:user.id,kind:"deposit",amount,status:"pending",reference,provider:"contipay",metadata:{source:"contipay_ecocash",currency_code:"USD",customer_phone:phone}}).select("id").single();
 if(insertError||!tx) return NextResponse.json({error:"Could not create PickIt deposit record."},{status:500});
 const c=contipayConfig(); const webhookUrl="https://www.pickit.co.zw/api/webhooks/contipay";
 try {
  const payload=contipayPaymentPayload({amount,phone,reference,merchantId:c.merchantId,webhookUrl});
  const result=unwrapContiPay(await contipayRequest<any>("acquire/payment",{method:"POST",body:JSON.stringify(payload)}));
  const echoedRef=String(result.merchantRef??result.transaction?.["reference"]??reference); const status=String(result.status??result.statusCode??"pending");
  if(echoedRef!==reference) throw new Error("ContiPay response reference did not match PickIt.");
  const {error:updateError}=await db.from("wallet_transactions").update({provider_reference:String(result.contiPayRef??result.correlator??reference),metadata:{source:"contipay_ecocash",currency_code:"USD",contipay_status:status,contipay_reference:result.contiPayRef??null}}).eq("id",tx.id);
  if(updateError) return NextResponse.json({error:"Payment was submitted but PickIt could not save its reference. Do not retry; contact support.",transaction_reference:reference},{status:500});
  return NextResponse.json({transaction_reference:reference,status,message:"EcoCash request sent. Approve the prompt on your phone, then refresh payment status."});
 } catch(error) {
  const outcome=(error as any)?.outcome;
  if(outcome==="failed") await db.from("wallet_transactions").update({status:"failed",metadata:{source:"contipay_ecocash",provider_error:"ContiPay rejected the request."}}).eq("id",tx.id).eq("status","pending");
  else await db.from("wallet_transactions").update({metadata:{source:"contipay_ecocash",provider_response_uncertain:true}}).eq("id",tx.id);
  return NextResponse.json({error:outcome==="failed"?"ContiPay could not start the payment.":"ContiPay's response is uncertain. Do not create another deposit; check this reference or contact support.",transaction_reference:reference},{status:502});
 }
}
