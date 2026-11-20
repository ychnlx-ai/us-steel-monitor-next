import { NextResponse } from "next/server";
import { clearAllCache } from "@/lib/core";
export const dynamic = "force-dynamic";
/** 저장해 둔 데이터를 지운다. 다음 조회 때 각 API에서 새로 받아온다. */
export async function POST() {
  clearAllCache();
  return NextResponse.json({ ok: true });
}
