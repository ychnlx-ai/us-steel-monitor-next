import { NextResponse } from "next/server";
import { progress } from "@/lib/core";
import { renderView } from "@/lib/render";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  const { filters, view, state, sid, reqId } = await req.json();
  const id = String(reqId || "");
  try {
    const out = await renderView(filters || {}, String(view || "상황판"), state || {}, String(sid || "default"), (t) => { if (id) progress.set(id, t); });
    return NextResponse.json({ ok: true, ...out });
  } catch (e: any) {
    console.error(e);
    return NextResponse.json({ ok: false, error: String(e?.message || e) });
  } finally {
    if (id) progress.delete(id);
  }
}
