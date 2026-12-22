import {NextResponse} from "next/server";
/**
 * Deliberately fail closed. The exact Payonify webhook signature algorithm and event schema
 * must be taken from the merchant's current Payonify documentation before accepting events.
 * Never credit a wallet from an unverified or guessed webhook payload.
 */
export async function POST(){return NextResponse.json({error:"Webhook processing is not enabled. Configure and verify the official Payonify signature and event contract first."},{status:503})}
