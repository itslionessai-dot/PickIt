import { createClient as createHttpClient } from "node:http";

export type ContiPayTransaction = {
  status?: string | number;
  statusCode?: string | number;
  merchantRef?: string;
  contiPayRef?: string;
  correlator?: string;
  merchantId?: string | number;
  amount?: string | number;
  currencyCode?: string;
  providerCode?: string;
  providerName?: string;
  message?: string;
  transaction?: Record<string, unknown>;
  [key: string]: unknown;
};

export function contipayConfig() {
  const mode = (process.env.CONTIPAY_MODE || "dev").toLowerCase();
  return {
    mode,
    baseUrl: mode === "live" ? "https://api.contipay.net" : "https://api-uat.contipay.net",
    apiKey: process.env.CONTIPAY_API_KEY || "",
    apiSecret: process.env.CONTIPAY_API_SECRET || "",
    merchantId: Number(process.env.CONTIPAY_MERCHANT_ID || 0),
    enabled: process.env.CONTIPAY_ENABLED === "true" && mode === "dev"
  };
}

export function contipayConfigured() {
  const c = contipayConfig();
  return Boolean(c.apiKey && c.apiSecret && Number.isSafeInteger(c.merchantId) && c.merchantId > 0);
}

export function contipayIsEnabled() {
  return contipayConfigured() && contipayConfig().enabled;
}

export async function contipayRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const c = contipayConfig();
  if (!contipayConfigured()) throw new Error("ContiPay sandbox credentials are not configured.");
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  headers.set("Authorization", "Basic " + Buffer.from(c.apiKey + ":" + c.apiSecret).toString("base64"));
  if (init.body) headers.set("Content-Type", "application/json");
  const response = await fetch(c.baseUrl + "/" + path.replace(/^\\/+/, ""), {
    ...init, headers, cache: "no-store", signal: init.signal ?? AbortSignal.timeout(25000)
  });
  const body = await response.json().catch(() => ({})) as T & { message?: string; outcome?: string };
  if (!response.ok) {
    const error = new Error(body?.message || "ContiPay request failed.");
    Object.assign(error, { status: response.status, outcome: body?.outcome || (response.status >= 500 ? "unknown" : "failed") });
    throw error;
  }
  return body;
}

export function unwrapContiPay(value: any): ContiPayTransaction {
  const transaction = value?.transaction && typeof value.transaction === "object" ? { ...value.transaction, ...value } : value;
  if (!transaction || typeof transaction !== "object") throw new Error("ContiPay returned an invalid transaction.");
  return transaction as ContiPayTransaction;
}

export function contipayStatus(value: ContiPayTransaction) {
  const raw = value.statusCode ?? value.status;
  if (raw === 1 || raw === 5 || ["1", "5", "PAID", "CONFIRMED"].includes(String(raw).toUpperCase())) return "paid";
  if (raw === 0 || raw === 6 || raw === 7 || raw === 8 || ["0", "6", "7", "8", "PENDING", "QUEUED", "APPROVED", "SUBMITTED"].includes(String(raw).toUpperCase())) return "pending";
  if (raw === 2 || String(raw).toUpperCase() === "REFUNDED") return "refunded";
  return "failed";
}

export function contipayPaymentPayload(args: { amount:number; phone:string; reference:string; merchantId:number; webhookUrl:string }) {
  const local = args.phone.replace(/^263/, "0");
  return {
    customer: {
      nationalId: "-", firstName: "PickIt Player", middleName: "-", surname: "Player",
      email: local + "@contipay.co.zw", cell: local, countryCode: "ZW"
    },
    transaction: {
      providerCode: "EC", providerName: "Ecocash", amount: args.amount, currencyCode: "USD",
      description: "PickIt wallet deposit " + args.reference, webhookUrl: args.webhookUrl,
      successUrl: "https://www.pickit.co.zw/payment-return?reference=" + encodeURIComponent(args.reference),
      cancelUrl: "https://www.pickit.co.zw/payment-return?reference=" + encodeURIComponent(args.reference),
      merchantId: args.merchantId, reference: args.reference
    },
    accountDetails: {
      accountNumber: local, accountName: "-", accountExtra: { smsNumber: local, expiry: "-", cvv: "003" }
    }
  };
}
