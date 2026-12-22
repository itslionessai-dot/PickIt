import {NextResponse} from "next/server";
export async function GET(){
 const configured=!!(process.env.PAYONIFY_PUBLISHABLE_KEY&&process.env.PAYONIFY_SECRET_KEY&&process.env.PAYONIFY_WEBHOOK_SECRET);
 return NextResponse.json({provider:"Payonify",configured,mode:"locked",message:configured?"Credentials exist; live payment remains disabled until the exact charge and webhook contract is implemented and verified.":"Payonify credentials are not configured. Add server-side secrets when supplied by Payonify."});
}
