import { NextResponse } from "next/server";

export async function GET() {
  const enabled = process.env.LANGO_ENABLED === "true" &&
    process.env.REAL_MONEY_FEATURES_ENABLED === "true" &&
    Boolean(process.env.LANGO_BASE_URL && process.env.LANGO_API_KEY && process.env.LANGO_WEBHOOK_SECRET);
  return NextResponse.json({ provider: "Lango", enabled });
}
