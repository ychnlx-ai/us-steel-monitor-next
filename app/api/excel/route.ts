import * as XLSX from "xlsx";
import { tablesBySession } from "@/lib/render";
export const dynamic = "force-dynamic";
/** 지금까지 열어 본 화면의 표를 시트별로 담은 엑셀 파일 */
export async function GET(req: Request) {
  const sid = new URL(req.url).searchParams.get("sid") || "default";
  const tables = tablesBySession.get(sid) || {};
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(tables)) {
    if (!rows?.length) continue;
    const ws = XLSX.utils.json_to_sheet(rows);
    const cols = Object.keys(rows[0]);
    ws["!cols"] = cols.map((c) => ({ wch: Math.min(70, Math.max(10, c.length * 1.6 + 2, ...rows.slice(0, 200).map((r) => String(r[c] ?? "").length + 2))) }));
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  }
  if (!wb.SheetNames.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["아직 열어 본 화면이 없습니다."]]), "안내");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  const d = new Date(), stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return new Response(buf, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`미국_철강_수입통계_${stamp}.xlsx`)}` } });
}
