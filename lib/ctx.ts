// 조회 조건(F)으로 수입통계를 불러와 화면 계산에 쓰는 묶음(ctx)을 만든다.
import { DATA, AppError, Groups, Row, agg, get, priceOf, dutyRate, pct, monthShift, parseCustomGroups, loadImports, secret, CWT_PER_MT, Prog } from "./core";

export type Filters = { category: string; items?: string[] | null; custom?: string; months?: number; basis?: string; focus?: string; period?: string; cmp?: string; lo?: string; hi?: string };
export const r1 = (v: number) => Math.round(v * 10) / 10;
export const r2 = (v: number) => Math.round(v * 100) / 100;

export function resolveGroups(F: Filters): { groups: Groups; errors: string[]; category: string; presets: Groups } {
  const category = DATA.CATALOG[F.category] ? F.category : DATA.CATEGORY_DEFAULT;
  const presets: Groups = DATA.CATALOG[category];
  const picked = (F.items && F.items.length ? F.items : Object.keys(presets)).filter((n) => presets[n]);
  const { groups: custom, errors } = parseCustomGroups(F.custom || "");
  const groups: Groups = { ...custom };
  for (const n of F.items ? picked : Object.keys(presets)) groups[n] = presets[n];
  return { groups, errors, category, presets };
}

export function pickPeriod(monthsAll: string[], F: Filters) {
  const latest = monthsAll[monthsAll.length - 1];
  const name = DATA.PERIOD_OPTIONS.includes(F.period) ? F.period! : "최근 12개월";
  const cmpName = DATA.COMPARE_OPTIONS.includes(F.cmp) ? F.cmp! : "전년 동기";
  let period: string[];
  if (name === "직접 선택") {
    const lo = F.lo && monthsAll.includes(F.lo) ? F.lo : monthsAll[Math.max(0, monthsAll.length - 6)];
    const hi = F.hi && monthsAll.includes(F.hi) && F.hi >= lo ? F.hi : latest;
    period = monthsAll.filter((m) => m >= lo && m <= hi);
  } else if (name === "올해 누계") period = monthsAll.filter((m) => m.slice(0, 4) === latest.slice(0, 4));
  else if (name === "작년 전체") { const y = String(parseInt(latest.slice(0, 4)) - 1); period = monthsAll.filter((m) => m.slice(0, 4) === y); if (!period.length) period = monthsAll.slice(-12); }
  else period = monthsAll.slice(-parseInt(name.match(/\d+/)![0]));
  const shift = cmpName === "전년 동기" ? -12 : -period.length;
  let comp = period.map((m) => monthShift(m, shift));
  if (!comp.every((m) => monthsAll.includes(m))) comp = [];
  return { period, comp, pname: name, cmpName };
}

export function countryTable(ctx: any): any[] {
  const { by_cm, by_c12, total12, comp } = ctx;
  const prevQ = new Map<string, number>();
  for (const [k, a] of by_cm as Map<string, number[]>) { const [c, m] = k.split("\u0001"); if (comp.includes(m)) prevQ.set(c, (prevQ.get(c) || 0) + a[0]); }
  const prevTotal = [...prevQ.values()].reduce((a, b) => a + b, 0);
  const prevRank = new Map([...prevQ.entries()].sort((a, b) => b[1] - a[1]).map(([c], i) => [c, i + 1]));
  return [...(by_c12 as Map<string, number[]>).entries()].sort((a, b) => b[1][0] - a[1][0]).map(([c, a], i) => {
    const rankNo = i + 1, share = total12 ? (a[0] / total12) * 100 : 0;
    const pq = comp.length ? prevQ.get(c) || 0 : null;
    const pshare = comp.length && prevTotal ? (pq! / prevTotal) * 100 : null;
    const fob = priceOf(a, "fob"), cif = priceOf(a, "cif"), landed = priceOf(a, "landed"), pb = priceOf(a, ctx.basis), dr = dutyRate(a);
    return {
      "순위": rankNo, "순위 변동": prevRank.has(c) ? prevRank.get(c)! - rankNo : null, "국가": c, "기간 물량(MT)": Math.round(a[0]), "점유율(%)": r1(share),
      "점유율 변동(%p)": pshare != null ? r1(share - pshare) : null, "비교 기간(MT)": pq != null ? Math.round(pq) : null, "증감(%)": pq ? r1(pct(a[0], pq)!) : null,
      "FOB(USD/MT)": fob ? Math.round(fob) : null, "CIF(USD/MT)": cif ? Math.round(cif) : null, "Landed(USD/MT)": landed ? Math.round(landed) : null,
      "실효 관세율(%)": dr != null ? r1(dr) : null, "단가(USD/CWT)": pb ? r2(pb / CWT_PER_MT) : null,
    };
  });
}

export async function buildCtx(F: Filters, prog: Prog): Promise<any> {
  const { groups, errors, category, presets } = resolveGroups(F);
  const basisLabel = DATA.BASIS[F.basis || ""] ? F.basis! : Object.keys(DATA.BASIS)[0];
  const meta: any = { category, itemsAll: Object.keys(presets), items: Object.keys(groups).filter((g) => presets[g]), errors, basisLabel, nGroups: Object.keys(groups).length };
  if (!Object.keys(groups).length) throw Object.assign(new AppError("품목을 고르거나 HS 코드를 직접 입력해 주세요."), { meta });
  const key = secret("CENSUS_KEY", "CENSUS_API_KEY");
  if (!key) throw Object.assign(new AppError("Census API 키를 찾지 못했습니다. hyundaicorp-ai-dashboard/.env 또는 이 폴더의 .env.local에 CENSUS_KEY=키 한 줄을 추가하고 저장해 주세요."), { meta });
  const months = Math.min(36, Math.max(12, Number(F.months) || 24));
  const imp = await loadImports(groups, months, key, prog);
  const rows: Row[] = imp.rows;
  if (!rows.length) throw Object.assign(new AppError("조회된 데이터가 없습니다. HS 코드나 기간을 확인해 주세요."), { meta });
  const monthsAll = [...new Set(rows.map((r) => r.m))].sort();
  const { period, comp, pname, cmpName } = pickPeriod(monthsAll, F);
  const pset = new Set(period);
  const by_c12 = agg(rows.filter((r) => pset.has(r.m)), "c");
  const names = [...by_c12.entries()].sort((a, b) => b[1][0] - a[1][0]).map(([c]) => c);
  const focus = F.focus && names.includes(F.focus) ? F.focus : names.includes(DATA.FOCUS_DEFAULT) ? DATA.FOCUS_DEFAULT : names[0];
  const total12 = [...by_c12.values()].reduce((a, x) => a + x[0], 0);
  const basis = DATA.BASIS[basisLabel];
  const ctx: any = {
    rows, groups, category, focus, basis, basis_label: basisLabel.split(" (")[0], months: monthsAll, latest: monthsAll[monthsAll.length - 1], prev: monthsAll[monthsAll.length - 2] || monthsAll[monthsAll.length - 1],
    period, comp, pname, cmp_name: cmpName, plabel: period.length > 1 ? `${period[0]} ~ ${period[period.length - 1]}` : period[0],
    clabel: comp.length ? (comp.length > 1 ? `${comp[0]} ~ ${comp[comp.length - 1]}` : comp[0]) : "데이터 없음",
    band: [monthsAll.indexOf(period[0]), monthsAll.indexOf(period[period.length - 1])], last12: pset, by_cm: agg(rows, "c", "m"), by_m: agg(rows, "m"), by_c12, total12,
    share12: total12 ? (get(by_c12, focus)[0] / total12) * 100 : 0, collapsed: imp.collapsed, census_at: imp.at, warning: imp.warning, names,
  };
  ctx.country_table = countryTable(ctx);
  ctx.meta = { ...meta, focus, names, months: monthsAll, latest: ctx.latest, period: pname, cmp: cmpName, plabel: ctx.plabel, clabel: comp.length ? ctx.clabel : "", nPeriod: period.length,
    lo: period[0], hi: period[period.length - 1], censusAt: imp.at, basisShort: ctx.basis_label, monthsRange: months };
  return ctx;
}
/** 여러 달 합계. country가 없으면 전체 */
export function tot(ctx: any, months: string[], country?: string | null): number[] {
  const out = [0, 0, 0, 0, 0, 0];
  for (const m of months) { const a = country ? get(ctx.by_cm, country, m) : get(ctx.by_m, m); for (let k = 0; k < 6; k++) out[k] += a[k]; }
  return out;
}
