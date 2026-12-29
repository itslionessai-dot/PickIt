import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  const configured = Boolean(
    process.env.LANGO_BASE_URL &&
    process.env.LANGO_SK &&
    process.env.LANGO_WEBHOOK_SECRET &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
  // Deposits are independently gated; do not unlock unrelated wagering features.
  const enabled = configured && process.env.LANGO_ENABLED === "true";
  return NextResponse.json({ enabled, configured, provider: "lango", currency: "USD" }, {
    headers: { "Cache-Control": "no-store" }
  });
}
