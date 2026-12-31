import { NextResponse } from "next/server";
import { contipayConfigured, contipayIsEnabled, contipayConfig } from "@/lib/contipay";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  const c = contipayConfig();
  return NextResponse.json({ enabled: contipayIsEnabled(), configured: contipayConfigured(), walletOperationsEnabled: true, provider: "contipay", method: "ecocash", currency: "USD", environment: c.mode }, { headers: { "Cache-Control": "no-store" } });
}
