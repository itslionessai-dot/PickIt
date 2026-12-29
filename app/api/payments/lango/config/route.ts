import { NextResponse } from "next/server";
import { langoIsEnabled } from "@/lib/lango";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    { enabled: langoIsEnabled(), walletOperationsEnabled: langoIsEnabled(), provider: "lango", method: "ecocash", currency: "USD" },
    { headers: { "Cache-Control": "no-store" } }
  );
}
