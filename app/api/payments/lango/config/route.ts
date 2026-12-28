import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    provider: "Lango",
    enabled: false,
    message: "Lango checkout and verified callback are not yet implemented."
  });
}
