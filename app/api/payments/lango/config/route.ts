import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  const required = [
    "LANGO_BASE_URL",
    "LANGO_SK",
    "LANGO_WEBHOOK_SECRET",
    "SUPABASE_SERVICE_ROLE_KEY",
    "NEXT_PUBLIC_SUPABASE_URL"
  ];
  const missing = required.filter(key => !process.env[key]?.trim());
  const enabled = missing.length === 0 && process.env.LANGO_ENABLED === "true";
  return NextResponse.json({
    enabled,
    configured: missing.length === 0,
    missing,
    featureSwitch: process.env.LANGO_ENABLED === "true",
    provider: "lango",
    currency: "USD"
  }, { headers: { "Cache-Control": "no-store" } });
}
