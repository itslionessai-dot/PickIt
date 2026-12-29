import { NextResponse } from "next/server";
import { langoBaseUrl, langoIsEnabled } from "@/lib/lango";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  let methodAvailable = false;
  let environment = "unknown";
  try {
    const response = await fetch(`${langoBaseUrl()}/v1/payment-methods?currency=USD`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000)
    });
    const body = await response.json().catch(() => ({})) as any;
    environment = String(body?.environment ?? "unknown");
    methodAvailable = response.ok && (body?.data ?? []).some((method: any) =>
      method?.method === "ecocash" && method?.available === true &&
      method?.status === "active" && Array.isArray(method?.currencies) &&
      method.currencies.includes("USD")
    );
  } catch {
    methodAvailable = false;
  }
  const enabled = langoIsEnabled() && methodAvailable && environment === "production";
  return NextResponse.json(
    { enabled, walletOperationsEnabled: true, provider: "lango", method: "ecocash", currency: "USD", methodAvailable, environment },
    { headers: { "Cache-Control": "no-store" } }
  );
}
