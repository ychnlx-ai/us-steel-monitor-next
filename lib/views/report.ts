// 인쇄용 A4 1장 리포트: 핵심 요약, KPI, 공급국, 품목, 월별 추이, AD/CVD
import { DATA, CWT_PER_MT, agg, get, priceOf, dutyRate, pct, today } from "../core";
import * as viz from "../viz";
import { tot } from "../ctx";
import { fetchOrderDocs, orderStatus, millRates, stageTxt } from "./adcvd";

export async function report(ctx: any): Promise<string> {
  const { focus, period, comp, basis, by_cm, by_m, months: monthsAll, by_c12, category } = ctx;
  let html = viz.row([[3.4, '<div class="vz-tabnote no-print">아래가 A4 세로 1장입니다. 위쪽 품목군, 기준 국가, 기간을 바꾸면 리포트도 같이 바뀝니다. <b>인쇄 / PDF 저장</b>을 누르면 메뉴와 버튼은 빠지고 리포트만 나옵니다 (PDF는 인쇄 대상에서 "PDF로 저장").</div>'],
    [1, '<button type="button" class="vz-btn navy no-print" data-print="1">🖨️ 인쇄 / PDF 저장</button>']], "ctl no-print");
  const chip = (v: number | null, unit = "%", goodUp = true) => (v == null ? "" : `<i class="${(v >= 0) === goodUp ? "up" : "dn"}">${v >= 0 ? "▲" : "▼"} ${viz.nf(Math.abs(v), 1)}${unit}</i>`);
  const fP = tot(ctx, period, focus), tP = tot(ctx, period), fC = comp.length ? tot(ctx, comp, focus) : null, tC = comp.length ? tot(ctx, comp) : null;
  const share = tP[0] ? (fP[0] / tP[0]) * 100 : 0, shareC = fC && tC && tC[0] ? (fC[0] / tC[0]) * 100 : null;
  const price = priceOf(fP, basis), priceC = fC ? priceOf(fC, basis) : null;
  const dq = fC && fC[0] ? pct(fP[0], fC[0]) : null, dr = dutyRate(fP), drC = fC ? dutyRate(fC) : null;
  const sp = (fn: (m: string) => number | null) => monthsAll.map(fn);
  const vs = ctx.cmp_name;
  const kp: [string, string, string, string, string, string, string][] = [
    [`${focus}산 통관 물량`, viz.nf(fP[0]), "MT", chip(dq), `${vs} 대비`, viz.sparkline(sp((m) => get(by_cm, focus, m)[0]), "#00a0e9", 92, 26), "#00a0e9"],
    ["M/S", share.toFixed(1), "%", shareC != null ? chip(share - shareC, "%p") : "", `전체 ${viz.nf(tP[0])} MT`, viz.sparkline(sp((m) => (get(by_m, m)[0] ? (get(by_cm, focus, m)[0] / get(by_m, m)[0]) * 100 : null)), "#002c5f", 92, 26), "#002c5f"],
    [`단가 (${ctx.basis_label})`, viz.fmt(price), "USD/MT", price && priceC ? chip(pct(price, priceC)) : "", price ? `USD ${viz.nf(price / CWT_PER_MT, 2)}/CWT` : "", viz.sparkline(sp((m) => (get(by_cm, focus, m)[0] > 0 ? priceOf(get(by_cm, focus, m), basis) : null)), "#f59e0b", 92, 26), "#f59e0b"],
    ["실효 관세율", dr != null ? dr.toFixed(1) : "-", "%", dr != null && drC != null ? chip(dr - drC, "%p", false) : "", "산정 관세 / 과세가격", viz.sparkline(sp((m) => dutyRate(get(by_cm, focus, m))), "#e11d48", 92, 26), "#e11d48"],
  ];
  const kpHtml = kp.map(([a, b, u, ch, sub, s, col]) => `<div class="rp-kpi" style="--c:${col}"><small>${viz.esc(a)}</small><div class="v"><b>${viz.esc(b)}</b><em>${u}</em></div><div class="s">${ch}<span>${viz.esc(sub)}</span></div><div class="sp">${s}</div></div>`).join("");
  // 핵심 요약
  const table: any[] = ctx.country_table, rankNames = table.map((r) => r["국가"]);
  const pos = rankNames.includes(focus) ? rankNames.indexOf(focus) + 1 : null, rival = table.find((r) => r["국가"] !== focus);
  const bullets: string[] = [];
  bullets.push(`${viz.esc(focus)}산 통관 <b>${viz.nf(fP[0])} MT</b>` + (dq != null ? ` (${vs} 대비 <b class="${dq >= 0 ? "up" : "dn"}">${viz.sf(dq, 1)}%</b>)` : "") + `, M/S <b>${share.toFixed(1)}%</b>` + (pos ? `로 공급국 <b>${pos}위</b>` : "") + (rival ? `. 최대 경쟁국 ${viz.esc(rival["국가"])} ${rival["점유율(%)"].toFixed(1)}%` : ""));
  if (monthsAll.length >= 6) {
    const m3 = monthsAll.slice(-3), m3p = monthsAll.slice(-6, -3);
    const movers = [...(by_c12 as Map<string, number[]>).entries()].filter(([, a]) => a[0] > ctx.total12 * 0.01).map(([c]) => [c, tot(ctx, m3, c)[0] - tot(ctx, m3p, c)[0]] as [string, number]);
    if (movers.length) {
      const up = movers.reduce((a, b) => (b[1] > a[1] ? b : a)), dn = movers.reduce((a, b) => (b[1] < a[1] ? b : a));
      bullets.push(`최근 3개월(${m3[0]} ~ ${m3[2]}) 증가 1위 <b>${viz.esc(up[0])}</b> ${viz.sf(up[1], 0)} MT` + (dn[1] < 0 ? `, 감소 1위 <b>${viz.esc(dn[0])}</b> ${viz.sf(dn[1], 0)} MT (직전 3개월 대비)` : ""));
    }
  }
  const priced = [...(by_c12 as Map<string, number[]>).entries()].filter(([, a]) => a[0] > ctx.total12 * 0.02 && priceOf(a, basis)).map(([c, a]) => [c, priceOf(a, basis)!] as [string, number]);
  if (priced.length && price) {
    const lowp = priced.reduce((a, b) => (b[1] < a[1] ? b : a));
    const val = (a: number[]) => (basis !== "fob" && a[2] > 0 ? a[2] : a[1]);
    const oQ = tP[0] - fP[0], oV = val(tP) - val(fP);
    let txt = `${viz.esc(focus)}산 단가 <b>USD ${viz.nf(price)}/MT</b> (USD ${viz.nf(price / CWT_PER_MT, 2)}/CWT)`;
    if (oQ > 0 && basis !== "landed") txt += `, 타국 평균 USD ${viz.nf(oV / oQ)} 대비 <b>${viz.sf((price / (oV / oQ) - 1) * 100, 1)}%</b>`;
    if (lowp[0] !== focus) txt += `. 주요국 최저 ${viz.esc(lowp[0])} USD ${viz.nf(lowp[1])}`;
    bullets.push(txt);
  }
  const product = DATA.CATEGORY_ORDER_DEFAULT[category];
  let adHtml = "";
  if (product) {
    try {
      const status = orderStatus(await fetchOrderDocs(product));
      const pend = ["AD", "CVD"].filter((k) => status.get("한국|" + k)?.pending).map((k) => `${k} ${stageTxt(status.get("한국|" + k)!.pending)}`);
      if (pend.length) bullets.push(`${viz.esc(product)} 한국産 <b class="dn">재심 진행 중</b>: ${viz.esc(pend.join(" / "))}`);
      const { table: mt } = await millRates(status, "한국");
      const cards = mt.filter((x) => [...DATA.OUR_MILLS, "POSCO"].includes(x["메이커"])).slice(0, 5).map((r) => {
        const seg = (kind: string) => { const cur = r[`_${kind}_cur`], nxt = r[`_${kind}_next`]; if (cur == null && nxt == null) return `<span>${kind} -</span>`; return `<span>${kind} ${cur == null ? "-" : cur.toFixed(2)}${nxt != null && cur != null && Math.abs(nxt - cur) > 0.004 ? ` → <b>${nxt.toFixed(2)}</b>` : ""}</span>`; };
        const t = r["합계 예비 반영(%)"], lvl = (t || 0) >= 20 ? "hi" : (t || 0) >= 5 ? "mid" : "lo";
        return `<div class="rp-mill ${lvl}"><small>${viz.millIcon(r["메이커"])}${viz.esc(r["메이커"])}</small><b>${viz.fmt(t, 2)}%</b>${seg("AD")}${seg("CVD")}</div>`;
      }).join("");
      if (cards) adHtml = `<div class="h4"><i></i>${viz.esc(product)} 한국産 AD/CVD 예치율 <small>현행 → 예비판정 반영, 합계 %. 개별 세율이 없는 구분은 비선정 업체 세율 가정</small></div><div class="rp-mills">${cards}</div>`;
    } catch { adHtml = ""; }
  }
  const mxq = Math.max(1, ...table.slice(0, 10).map((r) => r["기간 물량(MT)"]));
  const rk = (r: any) => (!r["순위 변동"] ? '<i class="fl">-</i>' : `<i class="${r["순위 변동"] > 0 ? "up" : "dn"}">${r["순위 변동"] > 0 ? "▲" : "▼"}${Math.abs(r["순위 변동"])}</i>`);
  const dl = (v: number | null) => (v == null ? "" : `<span class="${v >= 0 ? "up" : "dn"}">${viz.sf(v, 1)}</span>`);
  const rowsC = table.slice(0, 10).map((r) => `<tr class="${r["국가"] === focus ? "f" : ""}"><td class="c">${r["순위"]}</td><td class="c">${rk(r)}</td><td>${viz.flag(r["국가"])}${viz.esc(r["국가"])}</td><td class="n bar" style="--w:${((r["기간 물량(MT)"] / mxq) * 100).toFixed(1)}%">${viz.nf(r["기간 물량(MT)"])}</td>` +
    `<td class="n">${r["점유율(%)"].toFixed(1)}</td><td class="n">${dl(r["증감(%)"])}</td><td class="n">${r["FOB(USD/MT)"] == null ? "" : viz.nf(r["FOB(USD/MT)"])}</td><td class="n">${r["실효 관세율(%)"] == null ? "" : r["실효 관세율(%)"].toFixed(1)}</td></tr>`).join("");
  const r12 = ctx.rows.filter((r: any) => ctx.last12.has(r.m));
  const ga = agg(r12, "g"), gf = agg(r12.filter((r: any) => r.c === focus), "g");
  const rowsG = Object.keys(ctx.groups).slice(0, 11).map((g) => {
    const a = get(ga, g), f = get(gf, g), pf = priceOf(f, basis), pa = priceOf(a, basis), ms = a[0] ? (f[0] / a[0]) * 100 : 0;
    return `<tr><td>${viz.esc(g.split(" (")[0])}</td><td class="n">${viz.nf(a[0])}</td><td class="n">${viz.nf(f[0])}</td><td class="n bar" style="--w:${Math.min(100, ms).toFixed(1)}%">${ms.toFixed(1)}</td><td class="n">${viz.fmt(pf)}</td><td class="n">${dl(pf && pa ? (pf / pa - 1) * 100 : null)}</td></tr>`;
  }).join("");
  let rank = rankNames.slice(0, 5);
  if (!rank.includes(focus)) rank = [...rank.slice(0, 4), focus];
  const colors = viz.colorMap([...rank, "기타"], focus), series: any = {};
  for (const c of rank) series[c] = monthsAll.map((m: string) => get(by_cm, c, m)[0]);
  series["기타"] = monthsAll.map((m: string, i: number) => Math.max(0, get(by_m, m)[0] - rank.reduce((a, c) => a + series[c][i], 0)));
  const chart = viz.stackedBars(series, monthsAll.map((m: string) => m.slice(2)), colors, { height: 205, band: ctx.band, svg: true });
  const td = today();
  html += `<div class="rp">
  <div class="rp-head"><div class="l"><img src="/logo-white.png" alt="HYUNDAI corporation"/><div class="h2">미국 철강 수입 동향 리포트</div><p>${viz.esc(category)} / 기준 국가 ${viz.flag(focus)}${viz.esc(focus)}</p></div>
    <div class="r"><span>분석 기간</span><b>${ctx.plabel}</b><span>${vs} ${ctx.clabel}</span><span>작성 ${td} / Census 최신월 ${ctx.latest}</span></div></div>
  <div class="rp-sum"><div class="h5">핵심 요약</div><ul>${bullets.slice(0, 4).map((b) => `<li>${b}</li>`).join("")}</ul></div>
  <div class="rp-kpis">${kpHtml}</div>
  <div class="rp-grid">
    <div><div class="h4"><i></i>공급국 Top 10 <small>${ctx.pname}, 증감은 ${vs} 대비</small></div><table class="rp-t"><thead><tr><th class="c">순위</th><th class="c">변동</th><th>국가</th><th class="n">물량(MT)</th><th class="n">M/S(%)</th><th class="n">증감(%)</th><th class="n">FOB</th><th class="n">관세율(%)</th></tr></thead><tbody>${rowsC}</tbody></table></div>
    <div><div class="h4"><i></i>품목별 ${viz.esc(focus)}산 <small>단가 차이는 전체 평균 대비</small></div><table class="rp-t"><thead><tr><th>품목</th><th class="n">전체(MT)</th><th class="n">${viz.esc(focus)}산</th><th class="n">M/S(%)</th><th class="n">단가</th><th class="n">차이(%)</th></tr></thead><tbody>${rowsG}</tbody></table></div>
  </div>
  <div class="h4"><i></i>월별 통관 물량과 국가 구성 <small>단위 MT, 파란 띠가 분석 기간</small></div><div class="rp-chart">${chart}</div>
  ${adHtml}
  <div class="rp-foot"><span>자료: U.S. Census Bureau (General Imports), Federal Register. 단가는 ${ctx.basis_label} 기준 USD/MT. 통계 단가는 강종과 규격이 섞인 평균이며 AD/CVD 세율은 공시 자동 추출값으로 원문 확인 필요.</span>
  <b>© ${td.slice(0, 4)} Hyundai Corporation. All rights reserved.</b></div>
</div>`;
  return html;
}
