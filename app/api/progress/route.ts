import { NextResponse } from "next/server";
import { progress } from "@/lib/core";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") || "";
  return NextResponse.json({ text: progress.get(id) || "" });
}
