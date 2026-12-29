import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  const required = [
    "LANGO_BASE_URL",
    "LANGO_SK",
    "SUPABASE_SERVICE_ROLE_KEY",
    "NEXT_PUBLIC_SUPABASE_URL"
  ];
  const missing = required.filter(key => !process.env[key]?.trim());
  const secretKey = process.env.LANGO_SK?.trim() ?? "";
  const credentialMode = secretKey.startsWith("sk_live_") ? "live" : secretKey.startsWith("sk_test_") ? "test" : secretKey ? "invalid" : "missing";
  const enabled = missing.length === 0 && credentialMode !== "invalid" && credentialMode !== "missing" && process.env.LANGO_ENABLED === "true";
  return NextResponse.json({
    enabled,
    configured: missing.length === 0,
    missing,
    featureSwitch: process.env.LANGO_ENABLED === "true",
    webhookConfigured: Boolean(process.env.LANGO_WEBHOOK_SECRET?.trim()),
    credentialMode,
    provider: "lango",
    currency: "USD"
  }, { headers: { "Cache-Control": "no-store" } });
}
