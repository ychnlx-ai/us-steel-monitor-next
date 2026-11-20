// AD/CVD 현황: 상무부 공시(Federal Register)를 품목, 대상국, 메이커별로 정리
import { DATA, FR_URL, httpGet, cachePath, cacheRead, cacheWrite, memo, Prog } from "../core";
import * as viz from "../viz";

const I = (pat: string) => new RegExp(pat, "i");
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
const cleanText = (raw: string) => decode(raw.replace(/<[^>]+>/g, ""));

/** 공시 제목에서 대상국, 구분, 단계를 읽는다. 해당 품목 공시가 아니면 null */
function parseTitle(title: string, productRe: string): any | null {
  if (!I(productRe).test(title)) return null;
  const m = title.match(/\bfrom\s+(.+?)(?::|;|$)/i);
  const where = m ? m[1] : "";
  const countries = DATA.AD_COUNTRIES.filter(([, pat]: [string, string]) => I(pat).test(where)).map(([kr]: [string, string]) => kr);
  if (!countries.length) return null;
  const kinds = [/antidumping|less than fair value/i.test(title) ? "AD" : "", /countervailing/i.test(title) ? "CVD" : ""].filter(Boolean);
  if (!kinds.length) return null;
  const stage = (DATA.STAGES.find(([pat]: [string, string]) => I(pat).test(title)) || ["", "기타"])[1];
  const proc = /administrative review/i.test(title) ? "연례재심" : /investigation|less than fair value|duty orders?\b/i.test(title) ? "원심조사" : "";
  const pm = title.match(/;\s*((?:19|20)\d{2}(?:\s*-\s*(?:19|20)\d{2})?)\s*$/);
  return { countries, kinds, stage, proc, por: pm ? pm[1].replace(/ /g, "") : "" };
}
export function millLabel(name: string): string {
  for (const [pat, label] of DATA.MILLS) if (I(pat).test(name)) return label;
  return name.replace(/\s+/g, " ").trim();
}
/** 원문에서 세율표를 찾아 [{company, rate, raw}]와 조사기간(POR)을 돌려준다 */
function parseRates(text: string): { rows: any[]; por: string } {
  const lines = text.split(/\r?\n/);
  const rules: number[] = [];
  lines.forEach((ln, i) => { if (/^\s*-{40,}\s*$/.test(ln)) rules.push(i); });
  const rows: any[] = [];
  for (let k = 0; k + 2 < rules.length; k++) {
    const [a, b, c] = [rules[k], rules[k + 1], rules[k + 2]];
    const header = lines.slice(a + 1, b).join(" ");
    if (!/margin|subsidy|percent|rate/i.test(header) || b - a > 12) continue;
    let buf: string[] = [];
    for (const ln of lines.slice(b + 1, c)) {
      if (!ln.trim()) continue;
      const m = ln.match(/^(.*?)\s*\.{3,}\s*(\S.*?)\s*$/);
      if (!m) { buf = ln.trim().endsWith(":") ? [] : [...buf, ln.trim()]; continue; } // 소제목 줄은 업체명에 붙이지 않음
      const name = [...buf, m[1].trim()].join(" ").replace(/\\\d+\\/g, "").replace(/^[ .]+|[ .]+$/g, "");
      buf = [];
      const val = m[2].replace(/\\\d+\\/g, "").trim();
      const nums = val.match(/\d[\d,]*\.\d+|\d+/g);
      if (name) rows.push({ company: name, rate: nums ? parseFloat(nums[0].replace(/,/g, "")) : null, raw: val });
    }
  }
  const pm = text.match(/(?:period|POR)[^.]{0,60}?([A-Z][a-z]+ \d{1,2}, \d{4}),? through ([A-Z][a-z]+ \d{1,2}, \d{4})/);
  return { rows, por: pm ? `${pm[1]} ~ ${pm[2]}` : "" };
}

/** 해당 품목의 AD/CVD 공시 목록 (최근 6년) */
export async function fetchOrderDocs(product: string): Promise<any[]> {
  const [term, productRe] = DATA.ORDER_PRODUCTS[product];
  const p = cachePath("adcvd-docs", product, "v2");
  const hit = cacheRead(p, 12);
  if (hit) return hit;
  const since = new Date(Date.now() - 365 * 6 * 86400_000).toISOString().slice(0, 10);
  const out: any[] = [];
  for (let page = 1; page < 4; page++) {
    const params: [string, string][] = [["conditions[term]", term], ["conditions[agencies][]", "international-trade-administration"], ["conditions[publication_date][gte]", since], ["order", "newest"], ["per_page", "1000"], ["page", String(page)],
      ...["title", "publication_date", "document_number", "raw_text_url", "html_url"].map((f) => ["fields[]", f] as [string, string])];
    const { status, text } = await httpGet(FR_URL, params, 40);
    if (status !== 200) throw new Error(`Federal Register 오류 (HTTP ${status}): ${text.slice(0, 200)}`);
    const body = JSON.parse(text);
    for (const r of body.results || []) {
      const info = parseTitle(r.title || "", productRe);
      if (info) out.push({ date: r.publication_date || "", title: r.title || "", no: r.document_number || "", txt: r.raw_text_url || "", url: r.html_url || "", ...info });
    }
    if (page >= (body.total_pages || 1)) break;
  }
  cacheWrite(p, out);
  return out;
}
/** 공시 원문에서 세율표 추출. 공시는 바뀌지 않으므로 디스크에 계속 보관 */
async function fetchRates(url: string): Promise<{ rows: any[]; por: string }> {
  return memo("rates|" + url, 86400, async () => {
    const p = cachePath("adcvd-rates", url, "v2");
    const hit = cacheRead(p, 0);
    if (hit && hit.rows) return hit;
    const { status, text } = await httpGet(url, [], 40);
    if (status !== 200) throw new Error(`공시 원문 오류 (HTTP ${status})`);
    const d = parseRates(cleanText(text));
    cacheWrite(p, d);
    return d;
  });
}
type Status = Map<string, { current: any; pending: any; last: any; docs: any[] }>;
/** (대상국|AD,CVD) -> {current: 현행 근거 공시, pending: 진행 중 예비판정, last: 최근 공시} */
export function orderStatus(docs: any[]): Status {
  const out: Status = new Map();
  for (const d of [...docs].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))) for (const c of d.countries) for (const k of d.kinds) {
    const key = c + "|" + k;
    if (!out.has(key)) out.set(key, { current: null, pending: null, last: d, docs: [] });
    const st = out.get(key)!;
    st.docs.push(d);
    if (st.current == null) { if (DATA.FINAL_STAGES.includes(d.stage)) st.current = d; else if (d.stage === "예비판정" && st.pending == null) st.pending = d; }
  }
  return out;
}
export const stageTxt = (d: any) => (d ? `${d.stage} ${d.date}${d.por ? ` POR ${d.por}` : ""}` : "");

/** 상황판용 한 줄 요약 (원문은 받지 않고 제목만 사용) */
export async function adcvdChips(product: string, country = "한국"): Promise<string> {
  const status = orderStatus(await fetchOrderDocs(product));
  const chips: string[] = [];
  for (const kind of ["AD", "CVD"]) {
    const st = status.get(country + "|" + kind);
    if (!st) { chips.push(`<span class="vz-tag ok">${kind} 해당 없음 또는 최근 6년 공시 없음</span>`); continue; }
    if (st.pending) chips.push(`<span class="vz-tag warn">${kind} ${viz.esc(stageTxt(st.pending))} (최종판정 대기)</span>`);
    if (st.current) chips.push(`<span class="vz-tag info">${kind} 현행 근거: ${viz.esc(stageTxt(st.current))}</span>`);
  }
  return chips.join("");
}
const coLabel = (name: string, country: string) => { const lab = millLabel(name); return country === "한국" || lab === "비선정 업체" || lab === "All Others" ? lab : name.replace(/\s+/g, " ").trim(); };

/** 대상국의 메이커별 AD/CVD 세율표와 근거 공시 목록 */
export async function millRates(status: Status, country: string): Promise<{ table: any[]; sources: any[] }> {
  const cells = new Map<string, Record<string, number>>();
  const sources: any[] = [];
  const pending: any = { AD: !!status.get(country + "|AD")?.pending, CVD: !!status.get(country + "|CVD")?.pending };
  for (const kind of ["AD", "CVD"]) {
    const st = status.get(country + "|" + kind);
    if (!st) continue;
    for (const [slot, d] of [["현행", st.current], ["예비", st.pending]] as [string, any][]) {
      if (!d || !d.txt) continue;
      let rows: any[] = [], por = "";
      try { ({ rows, por } = await fetchRates(d.txt)); } catch { rows = []; }
      sources.push({ "구분": kind, "기준": slot, "단계": d.stage, "절차": d.proc, "발행일": d.date, "조사기간(POR)": por || d.por || "", "세율 추출": rows.length ? `${rows.length}개 업체` : "추출 실패 (원문 확인)", "제목": d.title, "링크": d.url });
      for (const r of rows) {
        const label = coLabel(r.company, country), key = `${kind} ${slot}`;
        if (!cells.has(label)) cells.set(label, {});
        if (r.rate != null && !(key in cells.get(label)!)) cells.get(label)![key] = r.rate;
      }
    }
  }
  const val = (name: string, key: string): number | null => cells.get(name)?.[key] ?? null;
  const eff = (name: string, kind: string, slot: string): [number | null, boolean] => {
    const own = val(name, `${kind} ${slot}`);
    if (own != null) return [own, false];
    for (const n of ["비선정 업체", "All Others"]) { const v = val(n, `${kind} ${slot}`); if (v != null) return [v, true]; }
    return [null, false];
  };
  const table: any[] = [];
  for (const name of cells.keys()) {
    const row: any = { "메이커": name }; let totC = 0, totP = 0, hasC = false, hasP = false;
    for (const kind of ["AD", "CVD"]) {
      const [cur, curA] = eff(name, kind, "현행");
      const [pre, preA] = pending[kind] ? eff(name, kind, "예비") : [null, false];
      row[`${kind} 현행(%)`] = val(name, `${kind} 현행`); row[`${kind} 예비(%)`] = val(name, `${kind} 예비`);
      row[`_${kind}_cur`] = cur; row[`_${kind}_cur_assumed`] = curA; row[`_${kind}_pre`] = pre; row[`_${kind}_pre_assumed`] = preA;
      const nxt = pending[kind] && pre != null ? pre : cur;
      row[`_${kind}_next`] = nxt;
      if (cur != null) { totC += cur; hasC = true; }
      if (nxt != null) { totP += nxt; hasP = true; }
    }
    row["합계 현행(%)"] = hasC ? totC : null; row["합계 예비 반영(%)"] = hasP ? totP : null; row["변동(%p)"] = hasC && hasP ? totP - totC : null;
    table.push(row);
  }
  const order = [...DATA.OUR_MILLS, "POSCO"], tail: any = { "비선정 업체": 1, "All Others": 2 };
  const key = (r: any) => [tail[r["메이커"]] || 0, order.includes(r["메이커"]) ? order.indexOf(r["메이커"]) : 99, -(r["합계 예비 반영(%)"] || 0)];
  table.sort((a, b) => { const x = key(a), y = key(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; });
  return { table, sources };
}
function rateLine(kind: string, r: any, pending: boolean): string {
  const cur = r[`_${kind}_cur`], pre = r[`_${kind}_pre`], k = `<span><i class="ad-k ${kind.toLowerCase()}">${kind}</i></span>`;
  if (cur == null && pre == null) return `<div class="row">${k}<span class="muted">해당 없음</span></div>`;
  const cTxt = cur == null ? "-" : `${cur.toFixed(2)}%${r[`_${kind}_cur_assumed`] ? "<sup>비선정</sup>" : ""}`;
  let pTxt = "";
  if (pending && pre != null) pTxt = ` <span class="arrow">→</span> <b class="${cur == null || pre > cur ? "chg-up" : "chg-dn"}">${pre.toFixed(2)}%${r[`_${kind}_pre_assumed`] ? "<sup>비선정 가정</sup>" : ""}</b>`;
  return `<div class="row">${k}<span>현행 <b>${cTxt}</b>${pTxt}</span></div>`;
}
const level = (v: number | null) => ((v || 0) >= 20 ? "hi" : (v || 0) >= 5 ? "mid" : "lo");
export function millCards(table: any[], country: string, pending: any, limit = 8): string {
  const isTail = (r: any) => r["메이커"] === "비선정 업체" || r["메이커"] === "All Others";
  let picks = country === "한국" ? table.filter((r) => DATA.OUR_MILLS.includes(r["메이커"])) : [];
  picks = [...picks, ...table.filter((r) => !picks.includes(r) && !isTail(r)).slice(0, Math.max(0, limit - picks.length)), ...table.filter(isTail).slice(0, 1)];
  const cards = picks.map((r) => {
    const ch = r["변동(%p)"];
    const chg = ch ? `<span class="${ch > 0 ? "chg-up" : "chg-dn"}">${ch > 0 ? "▲" : "▼"} ${Math.abs(ch).toFixed(2)}%p</span>` : '<span class="muted">변동 없음</span>';
    const ours = country === "한국" && DATA.OUR_MILLS.includes(r["메이커"]) ? ' <span class="vz-tag info">당사 공급선</span>' : "";
    return `<div class="vz-millcard ${level(r["합계 예비 반영(%)"])}"><div class="h4">${viz.millIcon(r["메이커"])}<span class="nm" title="${viz.esc(r["메이커"])}">${viz.esc(r["메이커"])}</span>${ours}</div>` +
      `<div class="tot">${viz.fmt(r["합계 예비 반영(%)"], 2)}<small>% AD + CVD${pending.AD || pending.CVD ? " (예비 반영)" : ""}</small></div>${rateLine("AD", r, pending.AD)}${rateLine("CVD", r, pending.CVD)}` +
      `<div class="row"><span>현행 합계 <b>${viz.fmt(r["합계 현행(%)"], 2)}%</b></span><span>${chg}</span></div></div>`;
  });
  return cards.length ? `<div class="vz-mill">${cards.join("")}</div>` : "";
}
const range = (vals: (number | null)[]) => { const v = vals.filter((x): x is number => x != null); if (!v.length) return "-"; const lo = Math.min(...v), hi = Math.max(...v); return Math.abs(hi - lo) < 0.005 ? `${lo.toFixed(2)}%` : `${lo.toFixed(2)} ~ ${hi.toFixed(2)}%`; };
/** 대상국별 AD/CVD 요약 카드 */
export async function countryCards(status: Status, countries: string[], selected: string): Promise<string> {
  let out = "";
  for (const c of countries) {
    const { table } = await millRates(status, c);
    let body = "", worst = 0, last = "", warn = false;
    for (const kind of ["AD", "CVD"]) {
      const st = status.get(c + "|" + kind), k = `<span><i class="ad-k ${kind.toLowerCase()}">${kind}</i></span>`;
      if (!st) { body += `<div class="row">${k}<span class="muted">해당 없음</span></div>`; continue; }
      if (st.last.date > last) last = st.last.date;
      const cur = range(table.map((r) => r[`${kind} 현행(%)`])), pre = st.pending ? range(table.map((r) => r[`${kind} 예비(%)`])) : "";
      for (const r of table) for (const v of [r[`${kind} 현행(%)`], r[`${kind} 예비(%)`]]) if (v != null && v > worst) worst = v;
      warn = warn || !!st.pending;
      const pTxt = pre && pre !== "-" ? ` <span class="arrow">→</span> <b class="chg-up">예비 ${pre}</b>` : st.pending ? ' <span class="vz-tag warn">예비판정 진행</span>' : "";
      body += `<div class="row">${k}<span><b>${cur}</b>${pTxt}</span></div>`;
    }
    const known = table.some((r) => ["AD", "CVD"].some((k) => ["현행", "예비"].some((s) => r[`${k} ${s}(%)`] != null)));
    const tag = !known ? '<span class="vz-tag">세율 원문 확인</span>' : warn ? '<span class="vz-tag warn">재심 진행 중</span>' : '<span class="vz-tag ok">진행 건 없음</span>';
    out += `<div class="vz-millcard ${known ? level(worst) : ""}${c === selected ? " sel" : ""}"><div class="h4">${viz.flag(c)}${viz.esc(c)} ${tag}</div>${body}<div class="row"><span class="muted">최근 공시</span><span>${viz.esc(last)}</span></div></div>`;
  }
  return `<div class="vz-mill ctry">${out}</div>`;
}

export async function adcvdView(category: string, S: any, prog: Prog, tables: any): Promise<string> {
  let html = viz.tabNote("미국 상무부(DOC) AD/CVD 공시를 품목, 대상국, 메이커별로 정리했습니다. <b>현행</b>은 가장 최근 최종판정(또는 명령) 기준 예치율, <b>예비</b>는 진행 중인 연례재심 예비판정 세율입니다. " +
    "카드 색은 합계 세율 수준(빨강 20% 이상, 주황 5% 이상, 초록 5% 미만)입니다. 세율은 공시 원문에서 자동 추출한 값이라 보고 전 원문 확인이 필요합니다.");
  const products = Object.keys(DATA.ORDER_PRODUCTS);
  const product = products.includes(S.adcvd_prod) ? S.adcvd_prod : DATA.CATEGORY_ORDER_DEFAULT[category] || products[0];
  html += viz.row([[1.3, viz.sel("adcvd_prod", products, product, "AD/CVD 품목")], [2.2, ""]]);
  prog("상무부 공시 뒤지는 중");
  let docs: any[];
  try { docs = await fetchOrderDocs(product); } catch (e: any) { return html + viz.alert("error", `공시 조회 실패: ${e.message}`); }
  if (!docs.length) return html + viz.alert("warn", "최근 6년간 해당 품목의 AD/CVD 공시를 찾지 못했습니다.");
  const status = orderStatus(docs);
  const countries = [...new Set([...status.keys()].map((k) => k.split("|")[0]))].sort();
  prog(`${product} 대상국 ${countries.length}개국 세율표 읽는 중`);
  const brief: Record<string, { worst: number | null; pending: boolean }> = {};
  for (const c of countries) {
    const { table } = await millRates(status, c);
    const vals: number[] = [];
    for (const r of table) for (const k of ["AD", "CVD"]) for (const s of ["현행", "예비"]) if (r[`${k} ${s}(%)`] != null) vals.push(r[`${k} ${s}(%)`]);
    brief[c] = { worst: vals.length ? Math.max(...vals) : null, pending: ["AD", "CVD"].some((k) => !!status.get(c + "|" + k)?.pending) };
  }
  const order = [...countries].sort((a, b) => Number(a !== "한국") - Number(b !== "한국") || (brief[b].worst ?? -1) - (brief[a].worst ?? -1));
  const country = countries.includes(S.adcvd_country) && S.adcvd_for === product ? S.adcvd_country : order[0];
  // 왼쪽: 대상국 목록 (누르면 오른쪽이 바로 바뀜)
  const list = order.map((c) => {
    const w = brief[c].worst, col = w == null ? "#94a3b8" : w >= 20 ? "#e11d48" : w >= 5 ? "#f59e0b" : "#10b981";
    return `<button type="button" class="vz-adc-btn${c === country ? " on" : ""}" style="--c:${col}" data-set="adcvd_country" data-v="${viz.esc(c)}" data-also="adcvd_for=${viz.esc(product)}">${viz.flag(c)}<b>${viz.esc(c)}</b>` +
      `<span style="color:${col}">${w == null ? "원문 확인" : `최고 ${w.toFixed(1)}%`}</span>${brief[c].pending ? '<em>재심 중</em>' : ""}</button>`;
  }).join("");
  const left = viz.sec(`🌐 대상국 ${countries.length}개국 <small>눌러서 선택</small>`) + `<div class="vz-adc-list">${list}</div>` +
    '<div class="vz-tabnote" style="margin-top:8px">색: <b style="color:#e11d48">빨강</b> 20% 이상, <b style="color:#f59e0b">주황</b> 5% 이상, <b style="color:#10b981">초록</b> 5% 미만 (현행과 예비 중 최고 세율)</div>';
  const { table, sources } = await millRates(status, country);
  const pending = { AD: !!status.get(country + "|AD")?.pending, CVD: !!status.get(country + "|CVD")?.pending };
  let right = viz.sec(`${viz.flag(country)}${viz.esc(country)} <small>${viz.esc(product)} / 현행 세율 범위 → 예비판정 범위</small>`) + `<div class="vz-adc-head">${await countryCards(status, [country], country)}</div>`;
  right += viz.sec('🏭 메이커별 세율 <small>현행 → 예비판정. 위 첨자 "비선정"은 개별 세율이 없어 비선정 업체 세율을 적용한 값</small>') + (millCards(table, country, pending) || viz.empty("세율표를 추출하지 못했습니다. 아래 근거 공시의 원문을 확인해 주세요."));
  const bars = table.filter((r) => r._AD_next != null || r._CVD_next != null).slice(0, 14).map((r) => [r["메이커"], r._AD_next, r._CVD_next] as [string, number | null, number | null]);
  const cols: viz.Col[] = [["메이커", "메이커", -1], ["AD 현행(%)", "AD 현행", 2], ["AD 예비(%)", "AD 예비", 2], ["CVD 현행(%)", "CVD 현행", 2], ["CVD 예비(%)", "CVD 예비", 2], ["합계 현행(%)", "합계 현행", 2], ["합계 예비 반영(%)", "합계 예비 반영", 2], ["변동(%p)", "변동(%p)", 2]];
  right += viz.more("📊 더 보기: 메이커별 세율 그래프와 표", viz.row([[1, viz.card(`${country} 메이커별 AD + CVD (예비 반영)`, viz.rateBars(bars, Math.max(240, 34 * bars.length + 70)), "개별 세율이 없는 구분은 비선정 업체 세율로 가정. 재심 철회(Rescission) 대상 메이커는 기존 세율이 유지되므로 원문 확인 필요")],
    [1.15, table.length ? viz.card(`${product} / ${country}: 메이커별 세율`, viz.dataTable(table, cols, { deltaCols: ["변동(%p)"], barCol: "합계 예비 반영(%)", maxHeight: 430 }), "단위 %. 빈칸은 해당 공시에 개별 세율이 없는 경우 (비선정 업체 세율 적용 대상)") : ""]]));
  if (sources.length) {
    const sc: viz.Col[] = [["구분", "구분", -1], ["기준", "기준", -1], ["단계", "단계", -1], ["절차", "절차", -1], ["발행일", "발행일", -1], ["조사기간(POR)", "조사기간(POR)", -1], ["세율 추출", "세율 추출", -1], ["제목", "제목", -2], ["링크", "원문", -1]];
    right += viz.more("📎 더 보기: 세율 근거 공시 (원문 링크)", viz.card("세율 근거 공시", viz.dataTable(sources, sc, { linkCol: "링크", maxHeight: 260 })));
  }
  const tl = docs.filter((d) => d.countries.includes(country)).slice(0, 40).map((d) => ({ "발행일": d.date, "구분": d.kinds.join("/"), "절차": d.proc, "단계": d.stage, POR: d.por || "", "제목": d.title, "링크": d.url }));
  const tc: viz.Col[] = [["발행일", "발행일", -1], ["구분", "구분", -1], ["절차", "절차", -1], ["단계", "단계", -1], ["POR", "POR", -1], ["제목", "제목", -2], ["링크", "원문", -1]];
  right += viz.more(`🗂️ 더 보기: ${country} 공시 이력`, viz.card(`${country} 공시 이력`, viz.dataTable(tl, tc, { linkCol: "링크", maxHeight: 380 })));
  right += viz.caption("자료: Federal Register (상무부 ITA 공시). 자동 추출 세율은 참고용이며, 실제 예치율은 CBP 지침과 공시 원문 기준.");
  html += viz.row([[1.05, left], [3.1, right]], "top");
  html += viz.more(`🌐 더 보기: ${product} 대상국 전체를 카드로 비교`, await countryCards(status, order, country));
  tables["AD CVD 세율"] = table.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith("_"))));
  return html;
}
