// 오퍼 비교, 한국 수출(관세청), 북미 3국(UN Comtrade), 통관 지도
import { DATA, AppError, KCS_URL, COMTRADE_URL, CWT_PER_MT, agg, get, priceOf, pct, monthShift, hsFmt, num, httpGet, cachePath, cacheRead, cacheWrite, countryKr, sleep, secret, loadPorts, assignGroup, titleCase, today, Prog } from "../core";
import * as viz from "../viz";
import { r1, r2, tot } from "../ctx";

// ---------- 오퍼 비교 ----------
export function offer(ctx: any, S: any): string {
  const { focus, groups, rows } = ctx;
  let html = viz.tabNote("내 오퍼 가격을 넣으면 같은 품목의 국가별 실제 통관 단가와 비교합니다. 통계 단가는 강종과 두께가 섞인 평균이므로 방향성 확인용입니다.");
  const gnames = Object.keys(groups), bLabels = Object.keys(DATA.BASIS);
  const gsel = gnames.includes(S.offer_grp) ? S.offer_grp : gnames[0];
  const offerV = Math.max(0, Number(S.offer_price) || 0);
  const unit = S.offer_unit === "USD/CWT" ? "USD/CWT" : "USD/MT";
  const bLabel = bLabels.includes(S.offer_basis) ? S.offer_basis : bLabels[2];
  html += viz.row([[2.2, viz.sel("offer_grp", gnames, gsel, "품목")], [1.2, viz.inp("offer_price", offerV || "", "내 오퍼 가격", "number", "예: 950")], [1.2, viz.radio("offer_unit", ["USD/MT", "USD/CWT"], unit, "단위")], [1.6, viz.sel("offer_basis", bLabels, bLabel, "비교할 가격 조건")]], "ctl");
  const basis = DATA.BASIS[bLabel];
  const byC = agg(rows.filter((r: any) => r.g === gsel && ctx.last12.has(r.m)), "c");
  const total = [0, 1, 2, 3, 4, 5].map((i) => [...byC.values()].reduce((a, x) => a + x[i], 0));
  const tq = total[0] || 1;
  const offerMt = unit === "USD/CWT" ? offerV * CWT_PER_MT : offerV;
  const prices = [...byC.entries()].filter(([, a]) => a[0] >= tq * 0.01 && priceOf(a, basis)).map(([c, a]) => [c, priceOf(a, basis)!, a[0]] as [string, number, number]).sort((a, b) => a[1] - b[1]);
  if (!prices.length) return html + viz.alert("warn", "비교할 데이터가 없습니다.");
  const avg = priceOf(total, basis), fp = priceOf(get(byC, focus), basis), low = prices[0];
  const gap = (label: string, ref: number | null, color: string, sub: string): viz.Kpi => {
    const g = offerMt && ref ? pct(offerMt, ref) : null;
    return { label, value: g != null ? viz.sf(g, 1) : "-", unit: "%", color, sub: sub + (g != null ? ` / 차이 USD ${viz.sf(offerMt - ref!, 0)}/MT` : "") };
  };
  html += viz.kpiCards([
    { label: "내 오퍼", value: offerMt ? viz.fmt(offerMt) : "-", unit: "USD/MT", sub: offerMt ? `USD ${viz.nf(offerMt / CWT_PER_MT, 2)}/CWT` : "가격을 입력하면 비교가 표시됩니다" },
    gap(`${focus}산 평균 대비`, fp, "#002c5f", `${focus}산 USD ${viz.fmt(fp)}/MT`), gap("전체 평균 대비", avg, "#f59e0b", `전체 USD ${viz.fmt(avg)}/MT`), gap(`최저가 ${low[0]} 대비`, low[1], "#e11d48", `${low[0]} USD ${viz.fmt(low[1])}/MT`)]);
  let ranks: [string, number, string][] = prices.map(([c, p]) => [c, p, `USD ${viz.nf(p)}/MT / ${viz.nf(p / CWT_PER_MT, 2)} CWT`]);
  if (offerMt) { ranks.push(["내 오퍼", offerMt, `USD ${viz.nf(offerMt)}/MT / ${viz.nf(offerMt / CWT_PER_MT, 2)} CWT`]); ranks.sort((a, b) => a[1] - b[1]); }
  const tab = [...prices].sort((a, b) => b[2] - a[2]).map(([c, p, q]) => ({ "국가": c, "물량(MT)": Math.round(q), "점유율(%)": r1((q / tq) * 100), "단가(USD/MT)": Math.round(p), "USD/CWT": r2(p / CWT_PER_MT), "내 오퍼와 차이(%)": offerMt ? r1(pct(offerMt, p)!) : null }));
  const cols: viz.Col[] = [["국가", "국가", -1], ["물량(MT)", "물량(MT)", 0], ["점유율(%)", "M/S(%)", 1], ["단가(USD/MT)", "단가(USD/MT)", 0], ["USD/CWT", "USD/CWT", 2], ["내 오퍼와 차이(%)", "내 오퍼와 차이(%)", 1]];
  html += viz.row([[1.1, viz.card(`${gsel.split(" (")[0]} 국가별 단가 (${bLabel.split(" (")[0]}, 낮은 순)`, viz.hbarRank(ranks, offerMt ? "내 오퍼" : focus, "#002c5f"), `${ctx.plabel}, 품목 내 물량 1% 이상 공급국`)],
    [1, viz.card("국가별 상세", viz.dataTable(tab, cols, { focusCol: "국가", focusVal: focus, barCol: "물량(MT)", deltaCols: ["내 오퍼와 차이(%)"], maxHeight: 430 }), "내 오퍼와 차이가 +이면 내 오퍼가 해당 국가 평균보다 비쌈")]]);
  return html;
}

// ---------- 한국 수출통계 (관세청, 공공데이터포털) ----------
const tag = (xml: string, name: string) => { const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`)); return m ? m[1].trim() : ""; };
async function kcsCall(prefix: string, start: string, end: string, cnty: string, key: string): Promise<any[]> {
  const { status, text } = await httpGet(KCS_URL, [["serviceKey", key], ["strtYymm", start], ["endYymm", end], ["hsSgn", prefix], ["cntyCd", cnty]], 60);
  if (!text.trim()) return [];
  if (!/<\w+[\s>]/.test(text)) throw new AppError(`관세청 응답을 읽지 못했습니다 (HTTP ${status}): ${text.slice(0, 200)}`);
  const auth = tag(text, "returnAuthMsg");
  if (auth) throw new AppError(`공공데이터포털 오류: ${auth} (코드 ${tag(text, "returnReasonCode")}).${auth.includes("NOT_REGISTERED") ? " 활용신청 승인 직후에는 반영까지 1~2시간 걸릴 수 있습니다." : ""}`);
  const code = tag(text, "resultCode");
  if (code && code !== "00") throw new AppError(`관세청 오류 ${code}: ${tag(text, "resultMsg")}`);
  const out: any[] = [];
  for (const it of text.match(/<item>[\s\S]*?<\/item>/g) || []) {
    const ym = tag(it, "year"), hs = tag(it, "hsCd").replace(/\D/g, "");
    if (!/^\d{4}\.\d{2}$/.test(ym) || !hs) continue; // 총계 행 제외
    out.push({ m: ym.replace(".", "-"), hs, name: tag(it, "statKor"), q: num(tag(it, "expWgt")) / 1000, v: num(tag(it, "expDlr")) });
  }
  return out;
}
/** 한국 -> 대상국 수출 (HS 접두 코드 한 개). 1년 단위로 끊어서 호출, 하루 동안 디스크 저장 */
async function fetchKcs(prefix: string, start: string, end: string, cnty: string, key: string): Promise<any[]> {
  const p = cachePath("kcs", prefix, start, end, cnty, "v1");
  const hit = cacheRead(p);
  if (hit) return hit;
  const ym = (s: string) => `${s.slice(0, 4)}-${s.slice(4)}`;
  let rows: any[] = [], cur = start;
  while (cur <= end) {
    let chunkEnd = monthShift(ym(cur), 11).replace("-", "");
    if (chunkEnd > end) chunkEnd = end;
    rows = rows.concat(await kcsCall(prefix, cur, chunkEnd, cnty, key));
    cur = monthShift(ym(chunkEnd), 1).replace("-", "");
  }
  // 같은 월에 상위 코드 합계와 세부 코드가 함께 오면 가장 세부 단위만 사용 (이중 집계 방지)
  const byM = new Map<string, any[]>();
  for (const r of rows) byM.set(r.m, [...(byM.get(r.m) || []), r]);
  const out: any[] = [];
  for (const rs of byM.values()) { const mx = Math.max(...rs.map((r) => r.hs.length)); out.push(...rs.filter((r) => r.hs.length === mx)); }
  cacheWrite(p, out);
  return out;
}
export async function kcs(ctx: any, S: any, prog: Prog, tables: any): Promise<string> {
  const { groups, months: monthsAll, period, comp, by_cm } = ctx;
  let html = viz.tabNote("한국 관세청 수출통계입니다. 미국 Census보다 먼저 발표되어 다음 달 미국 통관 물량을 미리 가늠할 수 있습니다. 수출 신고 시점과 미국 통관 시점은 운송 기간만큼 차이가 납니다.");
  const key = secret("DATA_GO_KR_KEY", "KCS_KEY");
  if (!key) return html + viz.alert("warn", "관세청 키를 찾지 못했습니다. hyundaicorp-ai-dashboard/.env에 DATA_GO_KR_KEY=키 를 추가하고 저장해 주세요.");
  const dests = Object.keys(DATA.KCS_DEST);
  const destName = dests.includes(S.kcs_dest) ? S.kcs_dest : dests[0], dest = DATA.KCS_DEST[destName];
  html += viz.row([[1, viz.sel("kcs_dest", dests, destName, "수출 向地")], [3, ""]], "ctl");
  // 한국 HSK와 미국 HTS는 6자리까지만 같으므로 6자리로 맞춤
  const todo: [string, string][] = [];
  for (const [g, ps] of Object.entries<string[]>(groups)) for (const p of [...new Set(ps.map((x) => x.slice(0, 6)))].sort()) todo.push([g, p]);
  const start = monthsAll[0].replace("-", ""), end = today().slice(0, 7).replace("-", "");
  let rows: any[] = [];
  try {
    let i = 0;
    for (const [g, p] of todo) { prog(`관세청 수출통계 조회 중: HS ${hsFmt(p)} (${++i}/${todo.length})`); rows = rows.concat((await fetchKcs(p, start, end, dest, key)).map((r) => ({ ...r, g }))); }
  } catch (e: any) {
    return html + viz.alert("error", e instanceof AppError ? e.message : `네트워크 오류: ${e.message}. 사내망이면 apis.data.go.kr 차단 여부를 확인해 주세요.`);
  }
  if (!rows.length) return html + viz.alert("warn", `${destName}向 수출 실적이 없습니다. 품목이나 기간을 확인해 주세요.`);
  const ksum = (rs: any[]) => [rs.reduce((a, r) => a + r.q, 0), rs.reduce((a, r) => a + r.v, 0)];
  const kMonths = [...new Set(rows.map((r) => r.m))].sort(), kLatest = kMonths[kMonths.length - 1];
  const km = new Map<string, number[]>();
  for (const r of rows) { const a = km.get(r.m) || [0, 0]; a[0] += r.q; a[1] += r.v; km.set(r.m, a); }
  const K0 = (m: string) => km.get(m) || [0, 0];
  const pset = new Set(period), cset = new Set(comp);
  const [pq, pv] = ksum(rows.filter((r) => pset.has(r.m)));
  const [cq, cv] = comp.length ? ksum(rows.filter((r) => cset.has(r.m))) : [0, 0];
  const [lq] = K0(kLatest), prevM = monthShift(kLatest, -1), yago = monthShift(kLatest, -12), us = dest === "US";
  const cP = us ? tot(ctx, period, "한국")[0] : null;
  const ahead = kMonths.filter((m) => m > monthsAll[monthsAll.length - 1]);
  const cards: viz.Kpi[] = [
    { label: `${destName}向 수출량 (${ctx.pname})`, value: viz.fmt(pq), unit: "MT", delta: cq ? pct(pq, cq) : null, delta_text: cq ? `${Math.abs(pct(pq, cq) || 0).toFixed(1)}% ${ctx.cmp_name} 대비` : "", sub: ctx.plabel, spark: kMonths.map((m) => K0(m)[0]) },
    { label: "수출 단가 (FOB 신고가)", value: pq ? viz.fmt(pv / pq) : "-", unit: "USD/MT", color: "#f59e0b", delta: pq && cq ? pv / pq - cv / cq : null, delta_text: pq && cq ? `${viz.nf(Math.abs(pv / pq - cv / cq))} ${ctx.cmp_name} 대비` : "", sub: pq ? `USD ${viz.nf(pv / pq / CWT_PER_MT, 2)}/CWT` : "", spark: kMonths.map((m) => (K0(m)[0] ? K0(m)[1] / K0(m)[0] : null)) },
    { label: `관세청 최신월 ${kLatest}`, value: viz.fmt(lq), unit: "MT", color: "#10b981", delta: K0(prevM)[0] ? pct(lq, K0(prevM)[0]) : null, delta_text: K0(prevM)[0] ? `${Math.abs(pct(lq, K0(prevM)[0]) || 0).toFixed(1)}% 전월 대비` : "", sub: K0(yago)[0] ? `전년 동월 대비 ${viz.sf(pct(lq, K0(yago)[0])!, 1)}%` : "" },
  ];
  if (us) cards.push({ label: "미국 통관 대비 (같은 기간)", value: cP ? viz.sf(pct(pq, cP)!, 1) : "-", unit: "%", color: "#8b5cf6", sub: `Census 한국산 ${viz.fmt(cP)} MT` + (ahead.length ? ` / Census보다 ${ahead.length}개월 앞선 데이터 있음` : "") });
  html += viz.kpiCards(cards);
  const allM = [...new Set([...monthsAll, ...kMonths])].sort(), labels = allM.map((m) => m.slice(2));
  const band: [number, number] = [allM.indexOf(period[0]), allM.indexOf(period[period.length - 1])];
  const n1 = `한국 수출 (관세청, ${destName}向)`, n2 = "한국 수출 신고가 (관세청)";
  const s1: any = { [n1]: allM.map((m) => (km.has(m) ? K0(m)[0] : null)) }, c1: any = { [n1]: viz.CYAN };
  const s2: any = { [n2]: allM.map((m) => (km.has(m) && K0(m)[0] ? K0(m)[1] / K0(m)[0] : null)) }, c2: any = { [n2]: viz.CYAN };
  if (us) {
    s1["미국 수입 한국산 (Census)"] = allM.map((m) => (monthsAll.includes(m) ? get(by_cm, "한국", m)[0] : null)); c1["미국 수입 한국산 (Census)"] = "#002c5f";
    s2["미국 통관가 FOB (Census)"] = allM.map((m) => (monthsAll.includes(m) ? priceOf(get(by_cm, "한국", m), "fob") : null)); c2["미국 통관가 FOB (Census)"] = "#002c5f";
  }
  html += viz.row([[1, viz.card(us ? "월별 물량: 한국 수출 대 미국 통관" : `월별 ${destName}向 수출량`, viz.lineChart(s1, labels, c1, { unit: " MT", zeroBase: true, band, focus: n1 }), "단위 MT. 한국 수출이 먼저 움직이고 미국 통관이 1~2개월 뒤따르는지 확인")],
    [1, viz.card("월별 단가 (USD/MT)", viz.lineChart(s2, labels, c2, { unit: " USD/MT", band, focus: n2 }), "두 통계 모두 FOB 성격의 신고 가격")]]);
  const gm = new Map<string, number[]>();
  for (const r of rows) { const k = r.g + "\u0001" + r.m; const a = gm.get(k) || [0, 0]; a[0] += r.q; a[1] += r.v; gm.set(k, a); }
  const G0 = (g: string, m: string) => gm.get(g + "\u0001" + m) || [0, 0];
  const gcolors: any = {}, mix: any = {};
  Object.keys(groups).forEach((g, i) => { const n = g.split(" (")[0]; gcolors[n] = i ? viz.PALETTE[i % viz.PALETTE.length] : viz.CYAN; mix[n] = kMonths.map((m) => G0(g, m)[0]); });
  const kb: [number, number] = [kMonths.includes(period[0]) ? kMonths.indexOf(period[0]) : 0, kMonths.includes(period[period.length - 1]) ? kMonths.indexOf(period[period.length - 1]) : kMonths.length - 1];
  html += viz.more("📊 더 보기: 품목별 수출량 추이", viz.card(`${destName}向 품목별 수출량`, viz.stackedBars(mix, kMonths.map((m) => m.slice(2)), gcolors, { height: 270, band: kb }), "단위 MT"));
  const cg = us ? agg(ctx.rows.filter((r: any) => pset.has(r.m) && r.c === "한국"), "g") : new Map();
  const tab = Object.keys(groups).map((g) => {
    const [gq, gv] = ksum(rows.filter((r) => r.g === g && pset.has(r.m)));
    const [gcq] = comp.length ? ksum(rows.filter((r) => r.g === g && cset.has(r.m))) : [0];
    const la = G0(g, kLatest);
    const row: any = { "품목": g, "수출량(MT)": Math.round(gq), "증감(%)": gcq ? r1(pct(gq, gcq)!) : null, "수출 단가(USD/MT)": gq ? Math.round(gv / gq) : null, "USD/CWT": gq ? r2(gv / gq / CWT_PER_MT) : null, [`${kLatest}(MT)`]: Math.round(la[0]), [`${kLatest} 단가`]: la[0] ? Math.round(la[1] / la[0]) : null };
    if (us) { const a = get(cg, g); row["Census 통관(MT)"] = Math.round(a[0]); row["Census FOB"] = priceOf(a, "fob") ? Math.round(priceOf(a, "fob")!) : null; }
    return row;
  });
  tables["한국 수출(관세청)"] = tab;
  const cols: viz.Col[] = [["품목", "품목", -1], ["수출량(MT)", "수출량(MT)", 0], ["증감(%)", "증감(%)", 1], ["수출 단가(USD/MT)", "수출 단가", 0], ["USD/CWT", "USD/CWT", 2], [`${kLatest}(MT)`, `${kLatest}(MT)`, 0], [`${kLatest} 단가`, `${kLatest} 단가`, 0]];
  if (us) cols.push(["Census 통관(MT)", "Census 통관(MT)", 0], ["Census FOB", "Census FOB", 0]);
  html += viz.more("📋 더 보기: 품목별 수출 상세 표", viz.card(`품목별 ${destName}向 수출 (${ctx.pname})`, viz.dataTable(tab, cols, { barCol: "수출량(MT)", deltaCols: ["증감(%)"] }), `${ctx.plabel}, 증감은 ${ctx.cmp_name} 대비. HS 6자리 기준 (한국과 미국 코드는 6자리까지만 같음)`));
  return html + viz.caption("자료: 관세청 수출입무역통계 (공공데이터포털). 수출 중량은 순중량, 금액은 신고 금액(USD).");
}

// ---------- 캐나다, 멕시코 수입통계 (UN Comtrade) ----------
async function fetchComtrade(reporter: string, codes: string[], periods: string[], key: string): Promise<any[]> {
  const p = cachePath("comtrade", reporter, codes.join(","), periods[0], periods[periods.length - 1], "v1");
  const hit = cacheRead(p);
  if (hit) return hit;
  const out: any[] = [];
  for (let i = 0; i < periods.length; i += 12) {
    const params: [string, string][] = [["reporterCode", reporter], ["period", periods.slice(i, i + 12).join(",")], ["cmdCode", codes.join(",")], ["flowCode", "M"], ["partner2Code", "0"], ["customsCode", "C00"], ["motCode", "0"], ["includeDesc", "true"]];
    const { status, text } = await httpGet(COMTRADE_URL, params, 90, { "Ocp-Apim-Subscription-Key": key });
    if (status !== 200) { let msg = text.slice(0, 200); try { msg = JSON.parse(text).message || msg; } catch { /* 그대로 */ } throw new Error(`UN Comtrade 오류 (HTTP ${status}): ${msg}`); }
    for (const d of JSON.parse(text).data || []) {
      if (String(d.partnerCode) === "0") continue; // World 합계 제외
      const per = String(d.period || "");
      let wgt = d.netWgt;
      if (!wgt && String(d.qtyUnitAbbr || "").toLowerCase() === "kg") wgt = d.qty;
      out.push({ m: `${per.slice(0, 4)}-${per.slice(4, 6)}`, hs: String(d.cmdCode || ""), c: countryKr(String(d.partnerDesc || d.partnerCode)), q: num(wgt) / 1000, v: num(d.primaryValue), cif: num(d.cifvalue) });
    }
    await sleep(1100); // 무료 키 호출 간격
  }
  cacheWrite(p, out);
  return out;
}
export async function na3(ctx: any, S: any, prog: Prog, tables: any): Promise<string> {
  const { groups, months: monthsAll, period, focus } = ctx;
  let html = viz.tabNote("미국(Census), 캐나다, 멕시코(UN Comtrade) 세 시장의 수입을 같은 품목 기준으로 비교합니다. Comtrade는 각국 세관 보고를 모은 것이라 미국 통계보다 몇 달 늦게 올라올 수 있습니다.");
  const key = secret("COMTRADE_KEY");
  if (!key) return html + viz.alert("warn", "UN Comtrade 키를 찾지 못했습니다. .env에 COMTRADE_KEY=키 를 추가하고 저장해 주세요.");
  const codeGroup: Record<string, string> = {};
  for (const [g, ps] of Object.entries<string[]>(groups)) for (const p of ps) codeGroup[p.slice(0, 6)] = g;
  const codes = Object.keys(codeGroup).sort(), periods = monthsAll.map((m: string) => m.replace("-", ""));
  const data: Record<string, any[]> = {};
  for (const [name, rc] of Object.entries<string>(DATA.REPORTERS)) {
    prog(`UN Comtrade 조회 중: ${name}`);
    try { data[name] = (await fetchComtrade(rc, codes, periods, key)).filter((r) => codeGroup[r.hs]).map((r) => ({ ...r, g: codeGroup[r.hs] })); }
    catch (e: any) { html += viz.alert("error", `${name}: ${e.message}`); data[name] = []; }
  }
  const summarize = (rows: any[], months: string[]) => {
    const ms = new Set(months), sub = rows.filter((r) => ms.has(r.m));
    const byC = new Map<string, number[]>();
    for (const r of sub) { const a = byC.get(r.c) || [0, 0]; a[0] += r.q; a[1] += r.v; byC.set(r.c, a); }
    const totQ = [...byC.values()].reduce((a, x) => a + x[0], 0), totV = [...byC.values()].reduce((a, x) => a + x[1], 0);
    const f = byC.get(focus) || [0, 0];
    // 중량이 신고된 금액 비중. 낮으면 (멕시코 등) 물량과 단가를 믿을 수 없어 금액 기준으로만 본다.
    const cov = totV ? sub.filter((r) => r.q > 0).reduce((a, r) => a + r.v, 0) / totV : 1;
    const byVal = cov < 0.7, k = byVal ? 1 : 0, base = byVal ? totV : totQ;
    const top = [...byC.entries()].sort((a, b) => b[1][k] - a[1][k])[0] || ["-", [0, 0]];
    return { byC, tot: totQ, totV, fq: f[0], fv: f[1], fp: f[0] && !byVal ? f[1] / f[0] : null, top: top[0], topShare: base ? (top[1][k] / base) * 100 : 0, byVal, share: base ? (f[k] / base) * 100 : 0 };
  };
  const markets: Record<string, [any[], string]> = { "미국": [ctx.rows, monthsAll[monthsAll.length - 1]] };
  for (const name of Object.keys(DATA.REPORTERS)) { const ms = [...new Set(data[name].map((r) => r.m))].sort(); markets[name] = [data[name], ms.length ? ms[ms.length - 1] : "-"]; }
  const comp: any[] = [], cards: viz.Kpi[] = [], unreliable: string[] = [];
  const palette: any = { "미국": viz.CYAN, "캐나다": "#002c5f", "멕시코": "#f59e0b" };
  const fk = `${focus}산(MT)`;
  for (const [name, [rows, latest]] of Object.entries(markets)) {
    const avail = latest !== "-" ? period.filter((m: string) => m <= latest) : [];
    const sm = summarize(rows, avail), bv = sm.byVal;
    comp.push({ "시장": `${name}向`, "집계 월": avail.length ? `${avail[0]} ~ ${avail[avail.length - 1]}` : "데이터 없음", "전체 수입(MT)": bv ? null : Math.round(sm.tot), [fk]: bv ? null : Math.round(sm.fq), [`${focus}산 M/S(%)`]: r1(sm.share),
      [`${focus}산 단가(USD/MT)`]: sm.fp ? Math.round(sm.fp) : null, "USD/CWT": sm.fp ? r2(sm.fp / CWT_PER_MT) : null, "1위 공급국": `${sm.top} (${sm.topShare.toFixed(0)}%)`, "최신 월": latest, "수입액(USD백만)": r1(sm.totV / 1e6), "기준": bv ? "금액 (중량 미신고 많음)" : "물량" });
    cards.push({ label: `${name}向 ${focus}산 M/S` + (bv ? " (금액 기준)" : ""), value: sm.share.toFixed(1), unit: "%", color: palette[name],
      sub: bv ? `USD ${viz.nf(sm.fv / 1e6, 1)}백만 / 전체 USD ${viz.nf(sm.totV / 1e6, 1)}백만, 최신 ${latest}` : `${viz.fmt(sm.fq)} MT / 전체 ${viz.fmt(sm.tot)} MT, 최신 ${latest}` });
    if (bv) unreliable.push(name);
  }
  html += viz.kpiCards(cards);
  if (unreliable.length) html += viz.alert("info", `${unreliable.join(", ")}는 UN Comtrade에 중량이 신고되지 않은 건이 많아 물량과 단가 대신 금액 기준 M/S만 표시합니다.`);
  const cols: viz.Col[] = [["시장", "시장", -1], ["집계 월", "집계 월", -1], ["전체 수입(MT)", "전체 수입(MT)", 0], [fk, fk, 0], [`${focus}산 M/S(%)`, "M/S(%)", 1], [`${focus}산 단가(USD/MT)`, "단가(USD/MT)", 0], ["USD/CWT", "USD/CWT", 2], ["수입액(USD백만)", "수입액(USD백만)", 1], ["1위 공급국", "1위 공급국", -1], ["기준", "M/S 기준", -1], ["최신 월", "최신 월", -1]];
  html += viz.card(`북미 3국 비교 (${ctx.pname})`, viz.dataTable(comp, cols, { barCol: fk }), "시장마다 최신 월이 달라 집계 월이 다를 수 있음. 미국은 FOB 통관가격, 캐나다와 멕시코는 Comtrade 신고 금액 기준");
  tables["북미 3국"] = comp;
  const labels = monthsAll.map((m: string) => m.slice(2)), series: any = {}, lc: any = {};
  for (const [name, [rows]] of Object.entries(markets)) {
    if (unreliable.includes(name)) continue;
    const bm = new Map<string, number>();
    for (const r of rows) if (r.c === focus) bm.set(r.m, (bm.get(r.m) || 0) + r.q);
    series[`${name}向`] = monthsAll.map((m: string) => (bm.has(m) ? bm.get(m)! : null)); lc[`${name}向`] = palette[name];
  }
  html += viz.card(`${focus}산 월별 물량: 시장별`, viz.lineChart(series, labels, lc, { unit: " MT", zeroBase: true, band: ctx.band, focus: "미국向" }), "단위 MT");
  const rk = Object.keys(DATA.REPORTERS).map((name) => {
    const [rows, latest] = markets[name];
    if (!rows.length) return [1, viz.card(`${name} 공급국 순위`, viz.empty("데이터가 없습니다."))] as [number, string];
    const avail = period.filter((m: string) => m <= latest), sm = summarize(rows, avail), k = sm.byVal ? 1 : 0, base = (sm.byVal ? sm.totV : sm.tot) || 1;
    const ranks: [string, number, string][] = [...sm.byC.entries()].sort((a, b) => b[1][k] - a[1][k]).slice(0, 10).map(([c, a]) => [c, a[k], sm.byVal ? `USD ${viz.nf(a[1] / 1e6, 1)}백만 / ${((a[1] / base) * 100).toFixed(1)}%` : a[0] ? `${viz.nf(a[0])} MT / ${((a[0] / base) * 100).toFixed(1)}% / USD ${viz.nf(a[1] / a[0])}` : "-"]);
    return [1, viz.card(`${name} 공급국 순위`, viz.hbarRank(ranks, focus), avail.length ? `${avail[0]} ~ ${avail[avail.length - 1]}, ${sm.byVal ? "수입액 / M/S (금액 기준)" : "물량 / M/S / 단가(USD/MT)"}` : "")] as [number, string];
  });
  html += viz.more("🏆 더 보기: 캐나다, 멕시코 공급국 순위", viz.row(rk));
  return html + viz.caption("자료: UN Comtrade (각국 세관 보고), U.S. Census Bureau.");
}

// ---------- 통관 지도 ----------
export async function ports(ctx: any, S: any, prog: Prog, tables: any): Promise<string> {
  const { focus, basis } = ctx;
  let html = viz.tabNote("미국 어느 항만으로 통관되는지 봅니다. 원 크기가 물량이며 Houston은 강조 표시됩니다.");
  const names: string[] = ctx.country_table.map((r: any) => r["국가"]);
  const selC = names.includes(S.port_cty) ? S.port_cty : names.includes(focus) ? focus : names[0];
  const gAll = Object.keys(ctx.groups);
  const gsel: string[] = Array.isArray(S.port_grp) ? S.port_grp.filter((g: string) => gAll.includes(g)) : [];
  html += viz.row([[1.2, viz.sel("port_cty", names.slice(0, 40), selC, "국가")], [2.6, viz.multi("port_grp", gAll, gsel, "품목", "고르지 않으면 전체")], [1, `<div class="vz-ctl"><span>&nbsp;</span>${viz.btn("🗺️ 통관 지역 불러오기", "ports_on", "1", "primary")}</div>`]], "ctl");
  if (!S.ports_on) return html + `<div class="vz-card">${viz.empty("통관 지역 조회는 추가 API 호출이 필요합니다. 위 버튼을 누르면 지도가 표시됩니다.")}</div>`;
  const codes: Record<string, string> = {};
  for (const r of ctx.rows) if (!codes[r.c]) codes[r.c] = r.cc;
  const m12 = [...ctx.last12].sort();
  const use: any = {};
  for (const g of gsel.length ? gsel : gAll) use[g] = ctx.groups[g];
  const hs4s = [...new Set(Object.values<string[]>(use).flat().map((p) => p.slice(0, 4)))].sort();
  let dist: any[], failed: string[];
  try { ({ rows: dist, failed } = await loadPorts(hs4s, m12[0], m12[m12.length - 1], codes[selC], secret("CENSUS_KEY", "CENSUS_API_KEY"), `${selC}산`, prog)); }
  catch (e: any) { return html + viz.alert("error", e.message); }
  if (failed.length) html += viz.alert("warn", `Census 응답 지연으로 HS ${failed.join(", ")} 은(는) 빠져 있습니다. 받은 구간은 저장되어 있으니 '통관 지역 불러오기'를 다시 누르면 빠진 부분만 이어서 받습니다.`);
  dist = dist.filter((r) => assignGroup(r.hs, use));
  if (!dist.length) return html + viz.alert("warn", failed.length ? "아직 받은 데이터가 없습니다. 잠시 후 다시 눌러 주세요." : "통관 지역 데이터가 없습니다.");
  const da = agg(dist, "dist");
  const total = [...da.values()].reduce((a, x) => a + x[0], 0) || 1;
  const pts: [string, number, number | null][] = [...da.entries()].map(([n, a]) => [n, a[0], priceOf(a, basis)] as [string, number, number | null]).sort((a, b) => b[1] - a[1]);
  const reg = new Map<string, number>();
  for (const [n, q] of pts) { const k = (Object.entries<string[]>(DATA.REGIONS).find(([, keys]) => keys.some((x) => n.toUpperCase().startsWith(x))) || ["기타"])[0]; reg.set(k, (reg.get(k) || 0) + q); }
  const hou = (pts.find(([n]) => n.toUpperCase().startsWith("HOUSTON")) || ["", 0])[1] as number, gulf = reg.get("걸프 (Gulf)") || 0;
  const city = (n: string) => titleCase(n.split(",")[0]);
  html += viz.kpiCards([{ label: `${selC}산 통관 물량 (${ctx.pname})`, value: viz.fmt(total), unit: "MT" }, { label: "Houston-Galveston", value: viz.fmt(hou), unit: "MT", sub: `비중 ${((hou / total) * 100).toFixed(1)}%`, color: "#002c5f" },
    { label: "걸프 지역 합계", value: ((gulf / total) * 100).toFixed(1), unit: "%", sub: `${viz.nf(gulf)} MT`, color: "#f59e0b" }, { label: "1위 통관 지역", value: city(pts[0][0]), sub: `${viz.nf(pts[0][1])} MT / ${((pts[0][1] / total) * 100).toFixed(1)}%`, color: "#10b981" }]);
  const regRanks: [string, number, string][] = [...reg.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, `${viz.nf(v)} MT / ${((v / total) * 100).toFixed(1)}%`]);
  const portRanks: [string, number, string][] = pts.slice(0, 8).map(([n, q]) => [city(n), q, `${viz.nf(q)} MT / ${((q / total) * 100).toFixed(1)}%`]);
  html += viz.row([[1.7, viz.card(`${selC}산 통관 지역 지도`, viz.usPortMap(pts), `${ctx.plabel}. 원 크기 = 물량. Houston은 강조 표시. 원에 마우스를 올리면 물량, 비중, 단가 표시`)],
    [1, viz.card("권역별 비중", viz.hbarRank(regRanks, null, "#002c5f")) + viz.card("통관 지역 순위", viz.hbarRank(portRanks, "Houston-Galveston"))]]);
  const pk = `단가(${ctx.basis_label})`;
  const dtab = pts.filter((p) => p[1] > 0).map(([n, q, p]) => ({ "통관 지역": titleCase(n), "물량(MT)": Math.round(q), "비중(%)": r1((q / total) * 100), [pk]: p ? Math.round(p) : null, "USD/CWT": p ? r2(p / CWT_PER_MT) : null }));
  tables["통관지역"] = dtab;
  html += viz.more("📋 더 보기: 통관 지역 상세 표", viz.card("통관 지역 상세", viz.dataTable(dtab, [["통관 지역", "통관 지역", -1], ["물량(MT)", "물량(MT)", 0], ["비중(%)", "비중(%)", 1], [pk, "단가(USD/MT)", 0], ["USD/CWT", "USD/CWT", 2]], { barCol: "물량(MT)", maxHeight: 380 })));
  return html;
}
