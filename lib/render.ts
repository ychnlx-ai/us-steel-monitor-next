// 화면 한 개를 서버에서 그려 HTML로 돌려준다. (Streamlit의 "조건이 바뀌면 다시 그리기"와 같은 방식)
import { AppError, Prog } from "./core";
import * as viz from "./viz";
import { buildCtx, Filters } from "./ctx";
import { overview, countries, products, groupTable, hsTable } from "./views/market";
import { offer, kcs, na3, ports } from "./views/trade";
import { adcvdView } from "./views/adcvd";
import { frView } from "./views/fr";
import { report } from "./views/report";

const g: any = globalThis as any;
g.__tables = g.__tables || new Map<string, Record<string, any[]>>();
export const tablesBySession: Map<string, Record<string, any[]>> = g.__tables;
const NO_DATA_VIEWS = ["AD/CVD 현황", "규제 공시"];

export async function renderView(F: Filters, view: string, S: any, sid: string, prog: Prog): Promise<{ html: string; meta: any }> {
  const tables = tablesBySession.get(sid) || {};
  tablesBySession.set(sid, tables);
  let ctx: any = null, problem = "", meta: any = {};
  try { ctx = await buildCtx(F, prog); meta = ctx.meta; }
  catch (e: any) { if (!(e instanceof AppError)) throw e; problem = e.message; meta = (e as any).meta || {}; }
  let html = "";
  if (ctx?.warning) html += viz.alert("warn", ctx.warning);
  if (!ctx && !NO_DATA_VIEWS.includes(view)) return { html: html + viz.alert("warn", problem), meta: { ...meta, problem } };
  if (ctx) {
    tables["국가별"] = ctx.country_table;
    tables["월별"] = [...(ctx.by_cm as Map<string, number[]>).entries()].map(([k, a]) => { const [c, m] = k.split("\u0001"); return { "월": m, "국가": c, "물량(MT)": Math.round(a[0] * 10) / 10, "FOB(USD)": Math.round(a[1]), "CIF(USD)": Math.round(a[2]), "산정 관세(USD)": Math.round(a[5]) }; })
      .sort((a, b) => a["월"].localeCompare(b["월"]) || b["물량(MT)"] - a["물량(MT)"]);
    tables["품목별"] = groupTable(ctx);
  }
  switch (view) {
    case "상황판": html += await overview(ctx); break;
    case "공급국": html += countries(ctx, S); break;
    case "품목 및 HS": { html += products(ctx, S); const gn = Object.keys(ctx.groups); tables["HS10 상세"] = hsTable(ctx, gn.includes(S.grp_sel) ? S.grp_sel : gn[0]); break; }
    case "한국 수출": html += await kcs(ctx, S, prog, tables); break;
    case "북미 3국": html += await na3(ctx, S, prog, tables); break;
    case "AD/CVD 현황": html += await adcvdView(ctx?.category || meta.category || F.category, S, prog, tables); break;
    case "통관 지도": html += await ports(ctx, S, prog, tables); break;
    case "오퍼 비교": html += offer(ctx, S); break;
    case "규제 공시": html += await frView(S, prog, tables); break;
    case "1장 리포트": html += await report(ctx); break;
    default: html += viz.alert("warn", "알 수 없는 화면입니다.");
  }
  return { html, meta: { ...meta, problem, sheets: Object.keys(tables).filter((k) => tables[k]?.length) } };
}
