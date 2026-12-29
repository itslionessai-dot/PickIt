import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  const configured = Boolean(
    process.env.LINKWA_BASE_URL &&
    process.env.LINKWA_API_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
  const enabled =
    configured &&
    process.env.LINKWA_ENABLED === "true" &&
    process.env.REAL_MONEY_FEATURES_ENABLED === "true";

  return NextResponse.json(
    { enabled, provider: "linkwa", currency: "USD" },
    { headers: { "Cache-Control": "no-store" } }
  );
}
