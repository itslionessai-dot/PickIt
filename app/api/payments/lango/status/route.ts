import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to check this deposit." }, { status: 401 });
  const reference = new URL(request.url).searchParams.get("reference")?.trim() ?? "";
  if (!/^PIT-LG-[A-F0-9]{16}$/.test(reference)) {
    return NextResponse.json({ error: "Invalid deposit reference." }, { status: 400 });
  }
  const db = createAdminClient();
  const { data, error } = await db.from("wallet_transactions")
    .select("reference,status,amount,created_at")
    .eq("user_id", user.id).eq("provider", "lango").eq("kind", "deposit")
    .eq("reference", reference).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not retrieve deposit status." }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Deposit reference not found." }, { status: 404 });
  return NextResponse.json({
    reference: data.reference,
    amount: Number(data.amount),
    status: data.status === "succeeded" ? "succeeded" : data.status === "failed" ? "failed" : "pending",
    created_at: data.created_at
  }, { headers: { "Cache-Control": "no-store" } });
}
