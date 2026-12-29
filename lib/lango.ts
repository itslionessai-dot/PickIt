import { createHmac, timingSafeEqual } from "node:crypto";

export type LangoPayment = {
  id: string;
  status: string;
  currency: string;
  amount: number;
  reference: string;
  method?: string;
  customer_msisdn_masked?: string | null;
  checkout_url?: string | null;
};

export function langoBaseUrl() {
  return (process.env.LANGO_BASE_URL || "https://api.lango.co.zw").trim().replace(/\/+$/, "");
}

export function langoIsConfigured() {
  return Boolean(
    process.env.LANGO_SK &&
    process.env.LANGO_WEBHOOK_SECRET &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

export function langoIsEnabled() {
  return langoIsConfigured() &&
    process.env.LANGO_ENABLED === "true" &&
    process.env.REAL_MONEY_FEATURES_ENABLED === "true";
}

export async function langoRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const apiKey = process.env.LANGO_SK;
  if (!apiKey) throw new Error("Lango API key is not configured.");

  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  headers.set("Authorization", `Bearer ${apiKey}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  const response = await fetch(`${langoBaseUrl()}/v1${path.startsWith("/") ? path : `/${path}`}`, {
    ...init,
    headers,
    cache: "no-store",
    signal: init.signal ?? AbortSignal.timeout(15000)
  });
  const body = await response.json().catch(() => ({})) as any;
  if (!response.ok) {
    const error = new Error(String(body?.error?.message ?? body?.message ?? "Lango request failed."));
    Object.assign(error, { status: response.status, requestId: body?.error?.request_id ?? null });
    throw error;
  }
  return body as T;
}

export function unwrapLangoPayment(value: any): LangoPayment {
  const payment = value?.payment ?? value?.data ?? value;
  if (!payment || typeof payment.id !== "string" || typeof payment.status !== "string") {
    throw new Error("Lango returned an incomplete payment response.");
  }
  return payment as LangoPayment;
}

export function verifyLangoSignature(rawBody: string, header: string, secret: string) {
  const parts = new Map<string, string>();
  for (const item of header.split(",")) {
    const separator = item.indexOf("=");
    if (separator > 0) parts.set(item.slice(0, separator).trim(), item.slice(separator + 1).trim());
  }

  const timestampText = parts.get("t") ?? "";
  const signatureText = parts.get("v1") ?? "";
  if (!/^\d+$/.test(timestampText) || !/^[a-f0-9]{64}$/i.test(signatureText)) return false;

  const timestamp = Number(timestampText);
  if (!Number.isSafeInteger(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300) return false;

  const expected = createHmac("sha256", secret).update(`${timestampText}.${rawBody}`, "utf8").digest();
  const supplied = Buffer.from(signatureText, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function isFinalLangoPayment(status: string) {
  return status === "completed" || status === "settled";
}

export function isFailedLangoPayment(status: string) {
  return status === "failed" || status === "expired";
}
