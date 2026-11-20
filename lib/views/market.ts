// 상황판, 공급국, 품목 및 HS 화면
import { DATA, agg, get, priceOf, dutyRate, pct, monthShift, hsFmt, titleCase, CWT_PER_MT, ZERO } from "../core";
import * as viz from "../viz";
import { tot, r1 } from "../ctx";
import { adcvdChips } from "./adcvd";

const top3 = (m: Map<string, number[]>) => [...m.entries()].sort((a, b) => b[1][0] - a[1][0]);

export async function headline(ctx: any): Promise<string> {
  const { focus, period, comp, category } = ctx;
  const fq = tot(ctx, period, focus)[0], cq = comp.length ? tot(ctx, comp, focus)[0] : 0, tq = tot(ctx, period)[0];
  const share = tq ? (fq / tq) * 100 : 0;
  const rank: string[] = ctx.country_table.map((r: any) => r["국가"]);
  const pos = rank.includes(focus) ? rank.indexOf(focus) + 1 : null;
  const chg = cq ? pct(fq, cq) : null;
  const chgTxt = chg != null ? `, ${ctx.cmp_name} 대비 <span class="${chg >= 0 ? "up" : "dn"}">${viz.sf(chg, 1)}%</span>` : "";
  const rival = ctx.country_table.find((r: any) => r["국가"] !== focus);
  const rivalTxt = rival ? ` 최대 경쟁국은 <em>${viz.esc(rival["국가"])}</em>(${rival["점유율(%)"].toFixed(1)}%).` : "";
  const product = DATA.CATEGORY_ORDER_DEFAULT[category];
  let chips = "";
  if (product && focus === "한국") { try { chips = await adcvdChips(product); } catch { chips = ""; } }
  const chipHtml = chips ? `<div class="vz-chiprow"><span class="vz-tag">${viz.esc(product)} 한국産 AD/CVD</span>${chips}</div>` : "";
  return `<div class="vz-headline"><div class="h3">📌 ${viz.esc(category)} / ${viz.esc(ctx.pname)} (${ctx.plabel}) 요약</div>` +
    `<p>미국向 ${viz.flag(focus)}<em>${viz.esc(focus)}산</em> 통관 ${viz.nf(fq)} MT${chgTxt}, M/S ${share.toFixed(1)}%로 ${pos ? `공급국 ${pos}위` : "순위 밖"}.${rivalTxt}</p>${chipHtml}</div>`;
}

export function ranking(ctx: any): string {
  const { focus, by_cm, latest } = ctx;
  const mRank: [string, number][] = [];
  for (const [k, a] of by_cm as Map<string, number[]>) { const [c, m] = k.split("\u0001"); if (m === latest && a[0] > 0) mRank.push([c, a[0]]); }
  mRank.sort((a, b) => b[1] - a[1]);
  const mTotal = mRank.reduce((a, x) => a + x[1], 0) || 1;
  const rows = ctx.country_table.slice(0, 10).map((r: any) => ({ "순위": r["순위"], "순위 변동": r["순위 변동"], "국가": r["국가"], "물량(MT)": r["기간 물량(MT)"], "점유율(%)": r["점유율(%)"], "점유율 변동(%p)": r["점유율 변동(%p)"] }));
  const cols: viz.Col[] = [["순위", "순위", 0], ["순위 변동", "변동", 0], ["국가", "국가", -1], ["물량(MT)", "물량(MT)", 0], ["점유율(%)", "M/S(%)", 1], ["점유율 변동(%p)", "M/S 변동(%p)", 1]];
  const left = viz.card(`공급국 랭킹 Top 10 (${ctx.pname})`, viz.dataTable(rows, cols, { focusCol: "국가", focusVal: focus, barCol: "물량(MT)", deltaCols: ["순위 변동", "점유율 변동(%p)"] }), `${ctx.plabel}. 변동은 ${ctx.cmp_name} 대비, +는 순위 상승`);
  const right = viz.card(`${latest} 월간 랭킹 Top 10`, viz.hbarRank(mRank.slice(0, 10).map(([c, q]) => [c, q, `${viz.nf(q)} MT / ${((q / mTotal) * 100).toFixed(1)}%`]), focus), "최신월 한 달 물량 / M/S");
  return viz.row([[1, left], [1, right]]);
}

export async function overview(ctx: any): Promise<string> {
  const { focus, basis, months: monthsAll, latest, prev, by_cm, by_m, by_c12, period, comp, pname } = ctx;
  const unitLb = ctx.basis_label;
  const fP = tot(ctx, period, focus), tP = tot(ctx, period);
  const fC = comp.length ? tot(ctx, comp, focus) : null, tC = comp.length ? tot(ctx, comp) : null;
  const shareP = tP[0] ? (fP[0] / tP[0]) * 100 : 0, shareC = fC && tC![0] ? (fC[0] / tC![0]) * 100 : null;
  const pP = priceOf(fP, basis), pC = fC ? priceOf(fC, basis) : null;
  const fNow = get(by_cm, focus, latest), fPrev = get(by_cm, focus, prev), tNow = get(by_m, latest);
  const mom = pct(fNow[0], fPrev[0]), yoy = pct(fNow[0], get(by_cm, focus, monthShift(latest, -12))[0]);
  const vs = ctx.cmp_name + " 대비", noComp = "비교 기간 데이터 없음";
  const sparkQ = monthsAll.map((m: string) => get(by_cm, focus, m)[0]);
  const sparkS = monthsAll.map((m: string) => (get(by_m, m)[0] ? (get(by_cm, focus, m)[0] / get(by_m, m)[0]) * 100 : null));
  const sparkP = monthsAll.map((m: string) => priceOf(get(by_cm, focus, m), basis));
  const dq = fC ? pct(fP[0], fC[0]) : null;
  const cards: viz.Kpi[] = [
    { label: `미국向 ${focus}산 통관 물량 (${pname})`, value: viz.fmt(fP[0]), unit: "MT", delta: dq, delta_text: dq != null ? `${Math.abs(dq).toFixed(1)}% ${vs}` : "", spark: sparkQ, sub: `전체 ${viz.fmt(tP[0])} MT` + (comp.length ? "" : ` / ${noComp}`) },
    { label: `${focus}산 M/S (${pname})`, value: shareP.toFixed(1), unit: "%", delta: shareC != null ? shareP - shareC : null, delta_text: shareC != null ? `${Math.abs(shareP - shareC).toFixed(1)}%p ${vs}` : "", spark: sparkS, color: "#002c5f", sub: shareC != null ? `비교 기간 ${shareC.toFixed(1)}%` : noComp },
    { label: `${focus}산 단가 (${unitLb}, ${pname})`, value: viz.fmt(pP), unit: "USD/MT", delta: pP && pC ? pP - pC : null, delta_text: pP && pC ? `${viz.nf(Math.abs(pP - pC))} ${vs}` : "", spark: sparkP, color: "#f59e0b", sub: pP ? `USD ${viz.nf(pP / CWT_PER_MT, 2)}/CWT` : "" },
    { label: `최신월 ${latest} 통관 물량`, value: viz.fmt(fNow[0]), unit: "MT", color: "#10b981", delta: mom, delta_text: mom != null ? `${Math.abs(mom).toFixed(1)}% 전월 대비` : "", sub: `전체 ${viz.fmt(tNow[0])} MT` + (yoy != null ? ` / 전년 동월 대비 ${viz.sf(yoy, 1)}%` : "") },
  ];
  // 자동 요약
  const ins: [string, string][] = [];
  const m3 = monthsAll.slice(-3), m3p = monthsAll.slice(-6, -3);
  const movers: [string, number, number][] = [];
  for (const [c, a] of by_c12 as Map<string, number[]>) {
    if (a[0] > ctx.total12 * 0.01) { const now3 = tot(ctx, m3, c)[0], prev3 = tot(ctx, m3p, c)[0]; movers.push([c, now3 - prev3, now3]); }
  }
  if (movers.length && monthsAll.length >= 6) {
    const up = movers.reduce((a, b) => (b[1] > a[1] ? b : a)), dn = movers.reduce((a, b) => (b[1] < a[1] ? b : a));
    ins.push([up[0] === focus ? "good" : "", `<b>최근 3개월 증가 1위</b> ${viz.esc(up[0])}: ${viz.nf(up[2])} MT (직전 3개월 대비 ${viz.sf(up[1], 0)} MT)`]);
    if (dn[1] < 0) ins.push([dn[0] === focus ? "warn" : "", `<b>최근 3개월 감소 1위</b> ${viz.esc(dn[0])}: ${viz.nf(dn[2])} MT (직전 3개월 대비 ${viz.sf(dn[1], 0)} MT)`]);
  }
  const priced = [...(by_c12 as Map<string, number[]>).entries()].filter(([, a]) => a[0] > ctx.total12 * 0.02 && priceOf(a, basis)).map(([c, a]) => [c, priceOf(a, basis)!] as [string, number]);
  if (priced.length) {
    const lowp = priced.reduce((a, b) => (b[1] < a[1] ? b : a)), fp = priceOf(get(by_c12, focus), basis);
    ins.push(["warn", `<b>주요국 최저 단가</b> ${viz.esc(lowp[0])} USD ${viz.nf(lowp[1])}/MT` + (fp && lowp[0] !== focus ? ` (${viz.esc(focus)}산 대비 ${viz.sf((lowp[1] / fp - 1) * 100, 1)}%)` : "")]);
  }
  const rank = top3(by_c12).map(([c]) => c);
  if (rank.includes(focus)) ins.push(["", `<b>${viz.esc(focus)}산 순위</b> ${pname} ${rank.indexOf(focus) + 1}위 / ${rank.length}개국, 물량 ${viz.nf(get(by_c12, focus)[0])} MT`]);
  const insHtml = ins.length ? `<div class="vz-insights">${ins.map(([c, t]) => `<div class="vz-insight ${c}">${t}</div>`).join("")}</div><div style="height:14px"></div>` : "";
  // 차트
  let top = rank.slice(0, 6);
  if (rank.includes(focus) && !top.includes(focus)) top = [...top.slice(0, 5), focus];
  const names = [...top, "기타"], colors = viz.colorMap(names, focus);
  const series: Record<string, number[]> = {};
  for (const c of top) series[c] = monthsAll.map((m: string) => get(by_cm, c, m)[0]);
  series["기타"] = monthsAll.map((m: string, i: number) => Math.max(0, get(by_m, m)[0] - top.reduce((a, c) => a + series[c][i], 0)));
  const labels = monthsAll.map((m: string) => m.slice(2));
  const parts: [string, number][] = top.map((c) => [c, get(by_c12, c)[0]]);
  parts.push(["기타", Math.max(0, ctx.total12 - parts.reduce((a, p) => a + p[1], 0))]);
  const chartRow = viz.row([[1.75, viz.card("월별 통관 물량과 국가 구성", viz.stackedBars(series, labels, colors, { band: ctx.band }), "단위 MT, 막대에 마우스를 올리면 국가별 물량과 비중 표시")],
    [1, viz.card(`${pname} M/S`, viz.donut(parts, colors, `${ctx.share12.toFixed(1)}%`, `${focus}산 M/S`), `${ctx.plabel} / 전체 ${viz.nf(ctx.total12)} MT`)]]);
  const shareSeries: Record<string, (number | null)[]> = {}, pser: Record<string, (number | null)[]> = {};
  for (const c of top.slice(0, 5)) {
    shareSeries[c] = monthsAll.map((m: string) => (get(by_m, m)[0] ? (get(by_cm, c, m)[0] / get(by_m, m)[0]) * 100 : null));
    pser[c] = monthsAll.map((m: string) => (get(by_cm, c, m)[0] >= 200 ? priceOf(get(by_cm, c, m), basis) : null));
  }
  const moreBody = insHtml + viz.row([[1, viz.card("국가별 M/S 추이", viz.lineChart(shareSeries, labels, colors, { unit: "%", focus, zeroBase: true, dec: 1, band: ctx.band }), "단위 %")],
    [1, viz.card(`국가별 단가 추이 (${unitLb})`, viz.lineChart(pser, labels, colors, { unit: " USD/MT", focus, band: ctx.band }), "단위 USD/MT, 월 200 MT 미만은 제외")]]);
  return (await headline(ctx)) + viz.kpiCards(cards) + chartRow + ranking(ctx) + viz.more("📈 더 보기: 자동 요약, 국가별 M/S와 단가 추이", moreBody);
}

export function countries(ctx: any, S: any): string {
  const { focus, basis, months: monthsAll, by_cm } = ctx;
  const table: any[] = ctx.country_table;
  const mv = (r: any) => (r["순위 변동"] == null ? "" : r["순위 변동"] > 0 ? " ▲" + r["순위 변동"] : r["순위 변동"] < 0 ? " ▼" + -r["순위 변동"] : " -");
  const ranks: [string, number, string][] = table.slice(0, 12).map((r) => [r["국가"], r["기간 물량(MT)"], `${viz.nf(r["기간 물량(MT)"])} MT / ${r["점유율(%)"].toFixed(1)}%${mv(r)}`]);
  const pr = table.slice(0, 12).map((r) => [r["국가"], priceOf(get(ctx.by_c12, r["국가"]), basis)] as [string, number | null]).filter((x) => x[1]).sort((a, b) => a[1]! - b[1]!) as [string, number][];
  const pranks: [string, number, string][] = pr.map(([c, p]) => [c, p, `USD ${viz.nf(p)}/MT / ${viz.nf(p / CWT_PER_MT, 2)} CWT`]);
  let html = viz.tabNote(`공급국별 물량과 단가를 비교합니다. 순위와 표는 분석 기간 <b>${ctx.plabel}</b> 합계이고, 변동은 비교 기간 ${ctx.clabel} 대비입니다.`);
  html += viz.row([[1, viz.card(`공급국 순위 (${ctx.pname})`, viz.hbarRank(ranks, focus), `${ctx.plabel}. 물량 MT / 점유율 / ${ctx.cmp_name} 대비 순위 변동`)],
    [1.25, viz.card(`단가 비교 (${ctx.basis_label}, 낮은 순)`, viz.hbarRank(pranks, focus, "#f59e0b"), `상위 12개 공급국, ${ctx.plabel} 평균`)]]);
  const names: string[] = table.map((r) => r["국가"]);
  const def = [...new Set([...(names.includes(focus) ? [focus] : []), ...names.slice(0, 4)])].slice(0, 5);
  const picked: string[] = Array.isArray(S.cmp_countries) ? S.cmp_countries.filter((c: string) => names.includes(c)) : def;
  html += viz.multi("cmp_countries", names.slice(0, 16), picked, "추이 비교 국가", "눌러서 넣고 빼기");
  if (picked.length) {
    const colors = viz.colorMap(picked, focus), labels = monthsAll.map((m: string) => m.slice(2));
    const s1: any = {}, s2: any = {};
    for (const c of picked) { s1[c] = monthsAll.map((m: string) => get(by_cm, c, m)[0]); s2[c] = monthsAll.map((m: string) => (get(by_cm, c, m)[0] >= 100 ? priceOf(get(by_cm, c, m), basis) : null)); }
    html += viz.row([[1, viz.card("월별 통관 물량", viz.lineChart(s1, labels, colors, { unit: " MT", focus, zeroBase: true, band: ctx.band }), "단위 MT")],
      [1, viz.card(`월별 단가 (${ctx.basis_label})`, viz.lineChart(s2, labels, colors, { unit: " USD/MT", focus, band: ctx.band }), "단위 USD/MT, 월 100 MT 미만은 제외")]]);
  }
  const hm = names.slice(0, 14), values = new Map<string, number>();
  for (const c of hm) for (const m of monthsAll) values.set(c + "\u0001" + m, get(by_cm, c, m)[0]);
  html += viz.more("🔥 더 보기: 월별 물량 히트맵", viz.card("월별 물량 히트맵", viz.heatmap(hm, monthsAll, values, focus), "색이 진할수록 물량이 많음, 칸에 마우스를 올리면 MT 표시"));
  const cols: viz.Col[] = [["순위", "순위", 0], ["순위 변동", "순위 변동", 0], ["국가", "국가", -1], ["기간 물량(MT)", "분석 기간(MT)", 0], ["점유율(%)", "M/S(%)", 1], ["점유율 변동(%p)", "M/S 변동(%p)", 1], ["비교 기간(MT)", "비교 기간(MT)", 0],
    ["증감(%)", "증감(%)", 1], ["FOB(USD/MT)", "FOB", 0], ["CIF(USD/MT)", "CIF", 0], ["Landed(USD/MT)", "Landed", 0], ["실효 관세율(%)", "실효 관세율(%)", 1], ["단가(USD/CWT)", "USD/CWT", 2]];
  html += viz.more("📋 더 보기: 국가별 상세 표 (단가, 관세율 포함)", viz.card("국가별 상세", viz.dataTable(table.slice(0, 40), cols, { focusCol: "국가", focusVal: focus, barCol: "기간 물량(MT)", deltaCols: ["증감(%)", "순위 변동", "점유율 변동(%p)"], maxHeight: 520 }),
    `분석 기간 ${ctx.plabel}, 비교 기간 ${ctx.clabel}. 단가 단위 USD/MT. Landed = CIF + 산정 관세 (AD/CVD 예치금 제외)`));
  return html;
}

export function groupTable(ctx: any): any[] {
  const { rows, focus, basis, groups, last12 } = ctx;
  const r12 = rows.filter((r: any) => last12.has(r.m));
  const ga = agg(r12, "g"), gf = agg(r12.filter((r: any) => r.c === focus), "g");
  return Object.keys(groups).map((name) => {
    const a = get(ga, name), f = get(gf, name), pa = priceOf(a, basis), pf = priceOf(f, basis), dr = dutyRate(f);
    return { "품목": name, "HS 코드": groups[name].map(hsFmt).join(", "), "전체(MT)": Math.round(a[0]), [`${focus}산(MT)`]: Math.round(f[0]), "점유율(%)": a[0] ? r1((f[0] / a[0]) * 100) : 0,
      "전체 단가": pa ? Math.round(pa) : null, [`${focus}산 단가`]: pf ? Math.round(pf) : null, "단가 차이(%)": pf && pa ? r1(pct(pf, pa)!) : null, [`${focus}산 관세율(%)`]: dr != null ? r1(dr) : null };
  });
}
export function hsTable(ctx: any, gsel: string): any[] {
  const { rows, focus, basis, last12 } = ctx;
  const g12 = rows.filter((r: any) => last12.has(r.m) && r.g === gsel);
  const ha = agg(g12, "hs"), hf = agg(g12.filter((r: any) => r.c === focus), "hs"), hc = agg(g12, "hs", "c");
  const desc: Record<string, string> = {};
  for (const r of g12) if (r.desc) desc[r.hs] = r.desc;
  const sup = new Map<string, [string, number]>();
  for (const [k, v] of hc) { const [h, c] = k.split("\u0001"); const cur = sup.get(h); if (!cur || v[0] > cur[1]) sup.set(h, [c, v[0]]); }
  const ftotal = [...hf.values()].reduce((a, x) => a + x[0], 0);
  return [...ha.entries()].sort((x, y) => (get(hf, y[0])[0] || y[1][0] * 1e-9) - (get(hf, x[0])[0] || x[1][0] * 1e-9)).map(([hs, a]) => {
    const f = get(hf, hs), pa = priceOf(a, basis), pf = priceOf(f, basis), s = sup.get(hs) || ["", 0];
    return { HS10: hsFmt(hs), "품명": titleCase(desc[hs] || ""), [`${focus}산(MT)`]: Math.round(f[0]), "품목 내 비중(%)": ftotal ? r1((f[0] / ftotal) * 100) : 0, "전체(MT)": Math.round(a[0]),
      [`${focus}산 점유율(%)`]: a[0] ? r1((f[0] / a[0]) * 100) : 0, [`${focus}산 단가`]: pf ? Math.round(pf) : null, "전체 단가": pa ? Math.round(pa) : null, "단가 차이(%)": pf && pa ? r1(pct(pf, pa)!) : null,
      "최대 공급국": a[0] && s[0] ? `${s[0]} (${((s[1] / a[0]) * 100).toFixed(0)}%)` : "" };
  });
}
export function products(ctx: any, S: any): string {
  const { rows, focus, basis, groups, months: monthsAll } = ctx;
  const gtab = groupTable(ctx);
  const fk = `${focus}산(MT)`;
  let html = viz.tabNote("품목별 한국산 M/S와 HS 10단위 코드별 물량, 단가를 봅니다. '상세 설정'의 HS 코드 직접 입력으로 원하는 코드를 추가할 수 있습니다.");
  const cols: viz.Col[] = [["품목", "품목", -1], ["HS 코드", "HS 코드", -1], ["전체(MT)", "전체(MT)", 0], [fk, fk, 0], ["점유율(%)", "M/S(%)", 1], ["전체 단가", "전체 단가", 0], [`${focus}산 단가`, `${focus}산 단가`, 0], ["단가 차이(%)", "단가 차이(%)", 1], [`${focus}산 관세율(%)`, "실효 관세율(%)", 1]];
  html += viz.card(`품목별 요약 (${ctx.pname})`, viz.dataTable(gtab, cols, { barCol: fk, deltaCols: ["단가 차이(%)"] }), `${ctx.plabel}. 단가 ${ctx.basis_label} USD/MT. 단가 차이 = ${focus}산 / 전체 평균 - 1`);
  const gnames = Object.keys(groups);
  const gsel = gnames.includes(S.grp_sel) ? S.grp_sel : gnames[0];
  const ranks: [string, number, string][] = [...gtab].sort((a, b) => b["점유율(%)"] - a["점유율(%)"]).map((g) => [g["품목"].split(" (")[0], g["점유율(%)"], `${g["점유율(%)"].toFixed(1)}% / ${viz.nf(g[fk])} MT`]);
  const gAll = agg(rows.filter((r: any) => r.g === gsel), "m"), gF = agg(rows.filter((r: any) => r.g === gsel && r.c === focus), "m");
  const labels = monthsAll.map((m: string) => m.slice(2));
  const s = { [focus]: monthsAll.map((m: string) => (get(gF, m)[0] >= 50 ? priceOf(get(gF, m), basis) : null)), "전체 평균": monthsAll.map((m: string) => priceOf(get(gAll, m), basis)) };
  html += viz.row([[1, viz.card(`품목별 ${focus}산 M/S`, viz.hbarRank(ranks, null, viz.CYAN), ctx.plabel)],
    [1, viz.sel("grp_sel", gnames, gsel, "품목 선택 (추이와 HS10 상세)") + viz.card(`${gsel.split(" (")[0]} 단가 추이`, viz.lineChart(s, labels, { [focus]: viz.CYAN, "전체 평균": "#94a3b8" }, { unit: " USD/MT", focus, height: 250, band: ctx.band }), `${ctx.basis_label} USD/MT`)]]);
  const fgm = agg(rows.filter((r: any) => r.c === focus), "g", "m");
  const gcolors: any = {}, mix: any = {};
  gnames.forEach((g, i) => { const n = g.split(" (")[0]; gcolors[n] = i ? viz.PALETTE[i % viz.PALETTE.length] : viz.CYAN; mix[n] = monthsAll.map((m: string) => get(fgm, g, m)[0]); });
  html += viz.more(`📊 더 보기: ${focus}산 품목 구성 추이`, viz.card(`${focus}산 품목 구성 추이`, viz.stackedBars(mix, labels, gcolors, { height: 270, band: ctx.band }), "단위 MT, 월별 품목별 통관 물량"));
  if (ctx.collapsed) html += viz.alert("info", "품목이 많아 HS 4단위로 묶어 표시 중입니다. HS 10단위 상세는 위쪽 품목군을 좁히면 볼 수 있습니다.");
  const htab = hsTable(ctx, gsel);
  const hcols: viz.Col[] = [["HS10", "HS10", -1], ["품명", "품명 (Census)", -1], [fk, fk, 0], ["품목 내 비중(%)", "품목 내 비중(%)", 1], ["전체(MT)", "전체(MT)", 0], [`${focus}산 점유율(%)`, "M/S(%)", 1], [`${focus}산 단가`, `${focus}산 단가`, 0], ["전체 단가", "전체 단가", 0], ["단가 차이(%)", "단가 차이(%)", 1], ["최대 공급국", "최대 공급국", -1]];
  html += viz.card(`HS 10단위 상세: ${gsel}`, viz.dataTable(htab, hcols, { barCol: fk, deltaCols: ["단가 차이(%)"], maxHeight: 520 }), `${ctx.plabel}. 두께와 폭 구간별 HS10 코드 단위로 물량과 단가 확인`);
  return html;
}
