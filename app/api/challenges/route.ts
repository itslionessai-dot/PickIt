import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const stakes = [1, 5, 10, 20, 30, 50];

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const { data, error } = await supabase.from("challenges").select("id,code,title,description,stake,status,creator_side,created_at").in("status", ["open","active","pending_review"]).order("created_at", { ascending: false }).limit(50);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ challenges: data ?? [] });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const { data: profile } = await supabase.from("profiles").select("status").eq("id", user.id).maybeSingle();
  if (profile?.status !== "active") return NextResponse.json({ error: "Your account is awaiting approval or is not active." }, { status: 403 });
  const body = await request.json();
  const title = String(body.title ?? "").trim();
  const description = String(body.description ?? "").trim();
  const stake = Number(body.stake);
  const side = body.side === "yellow" ? "yellow" : "black";
  if (title.length < 3 || title.length > 80 || description.length > 500 || !stakes.includes(stake)) {
    return NextResponse.json({ error: "Enter a valid title, description and challenge amount." }, { status: 400 });
  }
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < 6; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  const { data, error } = await supabase.from("challenges").insert({
    creator_id: user.id, code, title, description, stake, creator_side: side, status: "pending_review"
  }).select("id,code,title,status").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ challenge: data, note: "Challenge submitted for review. No money has been collected or reserved." });
}
