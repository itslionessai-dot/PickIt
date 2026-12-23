import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = createAdminClient();
    const now = new Date().toISOString();
    const { data, error } = await db.from("site_banners").select("id,title,body,background,link_url,starts_at,ends_at")
      .eq("kind", "text")
      .eq("enabled", true).lte("starts_at", now).gt("ends_at", now).order("created_at", { ascending: true }).limit(4);
    if (error) throw error;
    return NextResponse.json({ banners: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ banners: [] }, { status: 200 });
  }
}
