// HTML과 차트 옵션을 만드는 도구. (app_pages/viz.py를 옮긴 것. 차트는 화면에서 ECharts로 그린다)
import D from "./gen/data.json";
const DATA: any = D;
export const NAVY = "#002c5f", CYAN = "#00a0e9", RED = "#00a0e9", GRAY = "#94a3b8", OTHER_COLOR = "#cbd5e1";
export const PALETTE: string[] = DATA.PALETTE;
const MAP = DATA.MAP;

export const esc = (v: any): string => (v == null ? "" : String(v)).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
export const nf = (v: number, dec = 0): string => Number(v).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
export const sf = (v: number, dec = 1): string => (v >= 0 ? "+" : "-") + nf(Math.abs(v), dec);
export const fmt = (v: number | null | undefined, dec = 0, suffix = ""): string => (v == null ? "-" : nf(v, dec) + suffix);
export function short(v: number): string {
  const a = Math.abs(v);
  if (a >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (a >= 10_000) return `${(v / 1000).toFixed(0)}k`;
  if (a >= 1000) return `${(v / 1000).toFixed(1)}k`;
  if (a >= 10) return v.toFixed(0);
  return v.toFixed(1);
}
export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (v <= m * exp) return m * exp;
  return 10 * exp;
}
export function colorMap(names: string[], focus?: string | null): Record<string, string> {
  const out: Record<string, string> = {}; let i = 0;
  for (const n of names) out[n] = n === focus ? RED : n === "기타" || n === "OTHERS" ? OTHER_COLOR : PALETTE[i++ % PALETTE.length];
  return out;
}
export function flag(name: any): string {
  const base = String(name).replace("向", "").replace("산", "").split(" (")[0].trim();
  const code = DATA.ISO2[base];
  return code ? `<img class="vz-flag" src="https://flagcdn.com/w40/${code}.png" alt="" onerror="this.style.display='none'"/>` : "";
}
export const ISO2: Record<string, string> = DATA.ISO2;
/** 메이커 이름 옆 아이콘. 확인된 공식 파비콘이 있으면 그것을, 없으면 이니셜 배지. */
export function millIcon(name: any): string {
  const nm = String(name || "").trim();
  if (!nm) return "";
  if (nm === "비선정 업체" || nm === "All Others") return '<span class="vz-mono" style="--c:#cbd5e1">+</span>';
  const low = nm.toLowerCase();
  for (const [pat, dom] of DATA.MILL_LOGOS) if (new RegExp(pat).test(low)) return `<img class="vz-mill-ic" src="https://www.google.com/s2/favicons?domain=${dom}&sz=64" alt=""/>`;
  let txt: string, col: string;
  if (DATA.MONO_FIXED[nm]) [txt, col] = DATA.MONO_FIXED[nm];
  else {
    const allw = nm.match(/[A-Za-z가-힣]+/g) || ["?"];
    let words = allw.filter((w) => !DATA.MONO_SKIP.includes(w.toLowerCase()));
    if (!words.length) words = allw;
    if (words.length < 2 && allw.length > 1) words = allw;
    txt = (words[0][0] + (words.length > 1 ? words[1][0] : words[0].length > 1 ? words[0][1] : "")).toUpperCase();
    col = DATA.MONO_COLORS[[...nm].reduce((a, c) => a + c.codePointAt(0)!, 0) % DATA.MONO_COLORS.length];
  }
  return `<span class="vz-mono" style="--c:${col}">${esc(txt)}</span>`;
}
export const iconFor = (text: string): string => (DATA.ICON_RULES.find(([kw]: [string, string]) => text.includes(kw)) || ["", ""])[1];
export const legend = (colors: Record<string, string>): string => `<div class="vz-legend">${Object.entries(colors).map(([n, c]) => `<span class="vz-lg"><i style="background:${c}"></i>${esc(n)}</span>`).join("")}</div>`;
export function card(title: string, body: string, sub = ""): string {
  const ic = iconFor(title);
  return `<div class="vz-card"><div class="vz-card-h">${ic ? `<span class="vz-ic">${ic}</span>` : ""}${esc(title)}</div>${sub ? `<div class="vz-card-sub">${esc(sub)}</div>` : ""}${body}</div>`;
}
export const empty = (t: string) => `<div class="vz-empty">${t}</div>`;
export const tabNote = (html: string) => `<div class="vz-tabnote">💡 ${html}</div>`;
export const sec = (html: string) => `<div class="vz-sec">${html}</div>`;
export const alert = (kind: "info" | "warn" | "error", text: string) => `<div class="vz-alert ${kind}">${esc(text)}</div>`;
export const caption = (text: string) => `<div class="vz-caption">${esc(text)}</div>`;
/** 접었다 펴는 '더 보기' 상자 */
export const more = (title: string, body: string, open = false) => `<details class="vz-exp"${open ? " open" : ""}><summary>${esc(title)}</summary><div class="vz-exp-b">${body}</div></details>`;
/** 가로 배치. cols: [비율, HTML] */
export const row = (cols: [number, string][], cls = "") => `<div class="vz-row ${cls}" style="grid-template-columns:${cols.map(([f]) => `minmax(0,${f}fr)`).join(" ")}">${cols.map(([, h]) => `<div>${h}</div>`).join("")}</div>`;

// ---------- 화면 안 조작 요소 (바뀌면 화면이 서버에 다시 요청한다) ----------
export const sel = (p: string, options: string[], value: string, label: string) =>
  `<label class="vz-ctl"><span>${esc(label)}</span><select data-p="${esc(p)}">${options.map((o) => `<option value="${esc(o)}"${o === value ? " selected" : ""}>${esc(o)}</option>`).join("")}</select></label>`;
export const multi = (p: string, options: string[], values: string[], label: string, hint = "") =>
  `<div class="vz-ctl"><span>${esc(label)}${hint ? ` <small>${esc(hint)}</small>` : ""}</span><div class="vz-multi" data-pm="${esc(p)}">${options.map((o) => `<button type="button" data-v="${esc(o)}" class="${values.includes(o) ? "on" : ""}">${esc(o)}</button>`).join("")}</div></div>`;
export const inp = (p: string, value: string | number, label: string, type = "text", ph = "") =>
  `<label class="vz-ctl"><span>${esc(label)}</span><input data-p="${esc(p)}" type="${type}" value="${esc(value)}" placeholder="${esc(ph)}"${type === "number" ? ' step="any" min="0"' : ""}/></label>`;
export const chk = (p: string, on: boolean, label: string) => `<label class="vz-chk"><input type="checkbox" data-p="${esc(p)}"${on ? " checked" : ""}/> ${esc(label)}</label>`;
export const radio = (p: string, options: string[], value: string, label: string) =>
  `<div class="vz-ctl"><span>${esc(label)}</span><div class="vz-seg" data-ps="${esc(p)}">${options.map((o) => `<button type="button" data-v="${esc(o)}" class="${o === value ? "on" : ""}">${esc(o)}</button>`).join("")}</div></div>`;
export const btn = (label: string, p: string, v: string, cls = "") => `<button type="button" class="vz-btn ${cls}" data-set="${esc(p)}" data-v="${esc(v)}">${label}</button>`;

export function sparkline(values: (number | null)[], color = CYAN, w = 120, h = 34): string {
  const pts = values.map((v, i) => [i, v] as [number, number | null]).filter(([, v]) => v != null) as [number, number][];
  if (pts.length < 2) return "";
  const lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
  const span = hi - lo || 1, n = values.length - 1 || 1;
  const xy = pts.map(([i, v]) => [2 + ((w - 4) * i) / n, 3 + (h - 6) * (1 - (v - lo) / span)]);
  const line = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const last = xy[xy.length - 1];
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" class="vz-spark"><polygon points="2,${h} ${line} ${last[0].toFixed(1)},${h}" fill="${color}" fill-opacity="0.12"/>` +
    `<polyline points="${line}" pathLength="1" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.6" fill="${color}"/></svg>`;
}
export type Kpi = { label: string; value: string; unit?: string; delta?: number | null; delta_good?: boolean; delta_text?: string; sub?: string; spark?: (number | null)[]; color?: string; icon?: string };
export function kpiCards(items: Kpi[]): string {
  const cards = items.map((it) => {
    let dh = "";
    if (it.delta != null) {
      const up = it.delta >= 0, good = it.delta_good ?? true;
      dh = `<span class="vz-delta ${up === good ? "up" : "down"}">${up ? "▲" : "▼"} ${esc(it.delta_text ?? nf(Math.abs(it.delta), 1))}</span>`;
    }
    const col = it.color || CYAN;
    return `<div class="vz-kpi" style="--accent:${col}"><div class="vz-kpi-l"><span class="vz-ic">${it.icon || iconFor(it.label)}</span>${esc(it.label)}</div>` +
      `<div class="vz-kpi-row"><div><div class="vz-kpi-v">${esc(it.value)}${it.unit ? `<span class="vz-unit">${esc(it.unit)}</span>` : ""}</div>${dh}${it.sub ? `<div class="vz-kpi-sub">${esc(it.sub)}</div>` : ""}</div>${it.spark ? sparkline(it.spark, col) : ""}</div></div>`;
  });
  const cols = [3, 5, 6].includes(cards.length) ? 3 : Math.min(cards.length, 4);
  return `<div class="vz-kpis" style="--cols:${cols}">${cards.join("")}</div>`;
}

// ---------- ECharts ----------
export function echart(option: any, height: number, unit = "", dec = 0): string {
  return `<div class="vz-chart" style="height:${height}px" data-unit="${esc(unit)}" data-dec="${dec}" data-opt="${esc(JSON.stringify(option))}"><div class="vz-tg"><span class="on">물량</span><span>비중 %</span></div><div class="vz-chart-c" style="height:${height}px"></div></div>`;
}
const rgba = (hex: string, a: number) => { const h = hex.replace("#", ""); return h.length === 6 ? `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})` : `rgba(0,160,233,${a})`; };
const TOOLBOX = { right: 2, top: 0, itemSize: 13, itemGap: 8, iconStyle: { borderColor: "#94a3b8" }, emphasis: { iconStyle: { borderColor: "#0077c8" } }, feature: { restore: { title: "처음으로" }, saveAsImage: { title: "이미지 저장", pixelRatio: 2, backgroundColor: "#fff" } } };
function baseOption(labels: string[], colors: string[], band?: [number, number] | null): [any, any] {
  const opt: any = {
    color: colors, grid: { left: 6, right: 18, top: 44, bottom: 54, containLabel: true },
    legend: { bottom: 24, type: "scroll", icon: "circle", itemWidth: 9, itemHeight: 9, itemGap: 14, textStyle: { color: "#475569", fontSize: 12 } },
    toolbox: TOOLBOX, tooltip: { trigger: "axis", confine: true },
    xAxis: { type: "category", data: labels, axisTick: { show: false }, axisLine: { lineStyle: { color: "#e2e8f0" } }, axisLabel: { color: "#94a3b8", fontSize: 11, margin: 12 } },
    yAxis: { type: "value", splitNumber: 4, splitLine: { lineStyle: { color: "#eef2f7" } }, axisLabel: { color: "#94a3b8", fontSize: 11 } },
    dataZoom: [{ type: "inside" }, { type: "slider", height: 12, bottom: 4, borderColor: "transparent", backgroundColor: "#f1f5f9", fillerColor: "rgba(0,160,233,.22)", handleSize: 14, handleStyle: { color: "#fff", borderColor: "#00a0e9" }, showDetail: false, brushSelect: false }],
  };
  const mark = band && labels.length ? { silent: true, itemStyle: { color: "rgba(0,160,233,0.07)" }, label: { color: "#0077c8", fontSize: 11, fontWeight: "bold", position: "insideTop" }, data: [[{ name: "분석 기간", xAxis: labels[band[0]] }, { xAxis: labels[band[1]] }]] } : null;
  return [opt, mark];
}
export function rateBars(rowsIn: [string, number | null, number | null][], height = 300, ta = "AD", tb = "CVD"): string {
  const rows = rowsIn.filter((r) => r[1] != null || r[2] != null);
  if (!rows.length) return empty("표시할 세율이 없습니다.");
  const rev = [...rows].reverse();
  return echart({
    color: [NAVY, CYAN], grid: { left: 8, right: 46, top: 30, bottom: 8, containLabel: true }, legend: { top: 0, icon: "roundRect", itemWidth: 12, itemHeight: 10 },
    _x: { horizontal: true, share: true, sort: false }, tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
    xAxis: { type: "value", axisLabel: { formatter: "{value}%", color: "#94a3b8" }, splitLine: { lineStyle: { color: "#eef2f7", type: "dashed" } } },
    yAxis: { type: "category", data: rev.map((r) => r[0]), axisTick: { show: false }, axisLabel: { color: "#334155", fontSize: 12, width: 150, overflow: "truncate" } },
    series: [{ name: ta, type: "bar", stack: "t", barMaxWidth: 22, data: rev.map((r) => r[1]), itemStyle: { borderRadius: [4, 0, 0, 4] } },
      { name: tb, type: "bar", stack: "t", barMaxWidth: 22, data: rev.map((r) => r[2]), itemStyle: { borderRadius: [0, 4, 4, 0] }, label: { show: true, position: "right", formatter: "{c}%", color: "#475569", fontSize: 11 } }],
  }, height, "%", 2);
}
type LineOpt = { unit?: string; height?: number; focus?: string | null; zeroBase?: boolean; dec?: number; band?: [number, number] | null };
export function lineChart(series: Record<string, (number | null)[]>, labels: string[], colors: Record<string, string>, o: LineOpt = {}): string {
  const { unit = "", height = 300, focus = null, zeroBase = false, dec = 0, band = null } = o;
  const names = Object.keys(series);
  if (!labels.length || !names.some((n) => series[n].some((v) => v != null))) return empty("표시할 데이터가 없습니다.");
  const [opt, mark] = baseOption(labels, names.map((n) => colors[n] || GRAY), band);
  opt.tooltip.axisPointer = { type: "line", lineStyle: { color: "#94a3b8", type: "dashed" } };
  opt._x = { focus };
  if (!zeroBase) opt.yAxis.scale = true;
  const endLabels = names.length <= 6;
  if (endLabels) opt.grid.right = 96;
  const p = 10 ** Math.max(dec, 1);
  opt.series = names.map((n, i) => {
    const col = colors[n] || GRAY, isF = n === focus || (focus == null && i === 0);
    const s: any = { name: n, type: "line", smooth: 0.25, data: series[n].map((x) => (x == null ? null : Math.round(x * p) / p)), showSymbol: false, symbol: "circle", symbolSize: 8,
      lineStyle: { width: isF ? 3.4 : 1.8, opacity: isF ? 1 : 0.85 }, emphasis: { focus: "series", lineStyle: { width: 3.6 } }, z: isF ? 5 : 2 };
    if (endLabels) { s.endLabel = { show: true, color: col, fontSize: 11, fontWeight: isF ? "bold" : "normal", distance: 6 }; s.labelLayout = { moveOverlap: "shiftY" }; }
    if (isF) {
      s.areaStyle = { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: rgba(col, 0.26) }, { offset: 1, color: rgba(col, 0) }] } };
      s.markPoint = { symbol: "circle", symbolSize: 9, itemStyle: { color: "#fff", borderColor: col, borderWidth: 2.5 }, label: { color: col, fontSize: 10.5, fontWeight: "bold", position: "top", distance: 6 }, data: [{ type: "max", name: "최고" }, { type: "min", name: "최저", label: { position: "bottom" } }] };
      s.markLine = { silent: true, symbol: "none", lineStyle: { type: "dashed", color: col, opacity: 0.45, width: 1 }, label: { formatter: "평균", position: "insideStartTop", color: col, fontSize: 10 }, data: [{ type: "average" }] };
    }
    if (i === 0 && mark) s.markArea = mark;
    return s;
  });
  return echart(opt, height + 40, unit, dec);
}
type BarOpt = { unit?: string; height?: number; band?: [number, number] | null; svg?: boolean };
export function stackedBars(series: Record<string, number[]>, labels: string[], colors: Record<string, string>, o: BarOpt = {}): string {
  const { unit = " MT", height = 300, band = null, svg = false } = o;
  const names = Object.keys(series);
  if (!labels.length || !names.length) return empty("표시할 데이터가 없습니다.");
  const totals = labels.map((_, i) => names.reduce((a, n) => a + series[n][i], 0));
  if (!svg) {
    const [opt, mark] = baseOption(labels, [...names.map((n) => colors[n] || GRAY), "rgba(0,0,0,0)"], band);
    opt.tooltip.axisPointer = { type: "shadow", shadowStyle: { color: "rgba(0,160,233,.06)" } };
    opt.legend.data = names;
    opt._x = { share: true, pctToggle: true, focus: names[0] };
    opt.series = names.map((n, i) => {
      const s: any = { name: n, type: "bar", stack: "t", barMaxWidth: 30, barCategoryGap: "28%", data: series[n].map((x) => Math.round(x)), emphasis: { focus: "series" }, itemStyle: { borderRadius: i === names.length - 1 ? [5, 5, 0, 0] : 0, borderColor: "#fff", borderWidth: 0.6 } };
      if (i === 0 && mark) s.markArea = mark;
      return s;
    });
    opt.series.push({ name: "합계", type: "line", data: totals.map((t) => Math.round(t)), symbol: "none", lineStyle: { opacity: 0 }, tooltip: { show: true }, label: { show: true, position: "top", color: "#64748b", fontSize: 10, fontWeight: "bold" }, labelLayout: { hideOverlap: true } });
    return echart(opt, height + 40, unit, 0);
  }
  // 인쇄용 SVG
  const width = 760, [pl, pr, pt, pb] = [52, 18, 24, 30], iw = width - pl - pr, ih = height - pt - pb, n = labels.length;
  const hi = niceMax(Math.max(...totals, 1));
  const yAt = (v: number) => pt + ih * (1 - v / hi), xAt = (i: number) => pl + (iw * (i + 0.5)) / n;
  const parts: string[] = [`<svg viewBox="0 0 ${width} ${height}" width="100%" class="vz-svg" role="img">`];
  if (band && n > 1) {
    const step = xAt(1) - xAt(0), bx0 = Math.max(xAt(0) - step / 2, xAt(band[0]) - step / 2), bx1 = Math.min(xAt(n - 1) + step / 2, xAt(band[1]) + step / 2);
    parts.push(`<rect x="${bx0.toFixed(1)}" y="6" width="${Math.max(2, bx1 - bx0).toFixed(1)}" height="${height - 36}" rx="6" fill="#00a0e9" fill-opacity="0.09"/><text x="${((bx0 + bx1) / 2).toFixed(1)}" y="17" text-anchor="middle" class="vz-band-lb">분석 기간</text>`);
  }
  for (let t = 0; t < 5; t++) {
    const val = (hi * t) / 4, y = yAt(val);
    parts.push(`<line x1="${pl}" y1="${y.toFixed(1)}" x2="${width - pr}" y2="${y.toFixed(1)}" stroke="#e8edf3" stroke-dasharray="${t === 0 ? "0" : "3 4"}"/><text x="${pl - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="vz-tick">${short(val)}</text>`);
  }
  const stepL = Math.max(1, Math.ceil(n / 9));
  labels.forEach((lb, i) => { if ((i % stepL === 0 || i === n - 1) && !(i !== n - 1 && n - 1 - i < stepL * 0.6)) parts.push(`<text x="${xAt(i).toFixed(1)}" y="${height - 10}" text-anchor="middle" class="vz-tick">${esc(lb)}</text>`); });
  const bw = Math.max(4, ((width - 70) / n) * 0.68);
  labels.forEach((lb, i) => {
    let base = 0;
    for (const name of names) {
      const v = series[name][i];
      if (v <= 0) continue;
      const y1 = yAt(base + v), y0 = yAt(base);
      parts.push(`<rect class="vz-bar" x="${(xAt(i) - bw / 2).toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0.5, y0 - y1).toFixed(1)}" fill="${colors[name] || GRAY}"><title>${esc(lb)} ${esc(name)}: ${nf(v)}${esc(unit)} (${(totals[i] ? (v / totals[i]) * 100 : 0).toFixed(1)}%)</title></rect>`);
      base += v;
    }
  });
  parts.push("</svg>");
  return parts.join("") + legend(Object.fromEntries(names.map((n2) => [n2, colors[n2] || GRAY])));
}
export function hbarRank(rows: [string, number, string][], focus?: string | null, color = NAVY): string {
  if (!rows.length) return empty("표시할 데이터가 없습니다.");
  const mx = Math.max(...rows.map((r) => r[1])) || 1;
  return `<div class="vz-ranks">${rows.map(([name, v, note], i) => `<div class="vz-rank${name === focus ? " is-focus" : ""}"><span class="vz-rank-n">${i + 1}</span><span class="vz-rank-name" title="${esc(name)}">${flag(name)}${esc(name)}</span>` +
    `<span class="vz-rank-track"><span class="vz-rank-fill" style="width:${Math.max(1.5, (v / mx) * 100).toFixed(1)}%;background:${name === focus ? RED : color}"></span></span><span class="vz-rank-val">${esc(note)}</span></div>`).join("")}</div>`;
}
export function donut(parts: [string, number][], colors: Record<string, string>, top: string, bottom: string): string {
  if (parts.reduce((a, p) => a + p[1], 0) <= 0) return empty("표시할 데이터가 없습니다.");
  return echart({
    color: parts.map(([n]) => colors[n] || GRAY), _x: { donut: true }, tooltip: { trigger: "item" },
    legend: { bottom: 0, type: "scroll", icon: "circle", itemWidth: 9, itemHeight: 9, textStyle: { color: "#475569", fontSize: 12 } },
    title: { text: top, subtext: bottom, left: "center", top: "34%", textStyle: { fontSize: 27, fontWeight: 800, color: "#0f172a" }, subtextStyle: { fontSize: 12, color: "#64748b" } },
    series: [{ type: "pie", radius: ["52%", "80%"], center: ["50%", "44%"], avoidLabelOverlap: false, padAngle: 1.5, itemStyle: { borderColor: "#fff", borderWidth: 2, borderRadius: 7 },
      label: { show: true, position: "inside", color: "#fff", fontSize: 11, fontWeight: "bold" }, labelLine: { show: false }, emphasis: { scale: true, scaleSize: 7, itemStyle: { shadowBlur: 16, shadowColor: "rgba(15,23,42,.25)" } }, data: parts.map(([n, v]) => ({ name: n, value: Math.round(v) })) }],
  }, 320, " MT", 0);
}
export function heatmap(rowNames: string[], colNames: string[], values: Map<string, number>, focus?: string | null): string {
  const mx = Math.max(0, ...values.values()) || 1;
  const head = "<th></th>" + colNames.map((c) => `<th>${esc(c.slice(2))}</th>`).join("");
  const body = rowNames.map((rn) => `<tr><th class="vz-hm-row${rn === focus ? " is-focus" : ""}">${flag(rn)}${esc(rn)}</th>${colNames.map((cn) => {
    const v = values.get(rn + "\u0001" + cn) || 0, a = v > 0 ? (v / mx) ** 0.6 : 0;
    return `<td style="background:rgba(${rn === focus ? "0,160,233" : "0,44,95"},${a.toFixed(2)});color:${a > 0.55 ? "#fff" : "#334155"}" title="${esc(rn)} ${esc(cn)}: ${nf(v)} MT">${v >= 50 ? short(v) : ""}</td>`;
  }).join("")}</tr>`);
  return `<div class="vz-hm-wrap"><table class="vz-hm"><thead><tr>${head}</tr></thead><tbody>${body.join("")}</tbody></table></div>`;
}
export type Col = [string, string, number]; // (키, 표시 이름, 소수 자릿수; -1 문자열, -2 줄바꿈 허용)
type TblOpt = { focusCol?: string; focusVal?: string; barCol?: string; deltaCols?: string[]; maxHeight?: number; linkCol?: string };
export function dataTable(rows: any[], columns: Col[], o: TblOpt = {}): string {
  if (!rows.length) return empty("표시할 행이 없습니다.");
  const { focusCol, focusVal, barCol, deltaCols = [], maxHeight = 460, linkCol } = o;
  const mx = barCol ? Math.max(0, ...rows.map((r) => r[barCol] || 0)) || 1 : 1;
  const head = columns.map(([, label, dec]) => `<th class="${dec >= 0 ? "num" : ""}">${esc(label)}</th>`).join("");
  const body = rows.map((r) => {
    const tds = columns.map(([key, , dec]) => {
      const v = r[key];
      if (key === linkCol && v) return `<td><a href="${esc(v)}" target="_blank" rel="noopener">열기 ↗</a></td>`;
      if (dec < 0) return `<td class="${dec === -2 ? "wrap" : ""}">${DATA.FLAG_COLS.includes(key) && v ? flag(v) : key === "메이커" ? millIcon(v) : ""}${v == null ? "" : esc(v)}</td>`;
      if (v == null) return '<td class="num muted">-</td>';
      if (deltaCols.includes(key)) return `<td class="num ${v > 0 ? "pos" : v < 0 ? "neg" : "muted"}">${sf(v, dec)}</td>`;
      if (key === barCol) return `<td class="num barcell" style="--w:${Math.min(100, (Math.max(0, v) / mx) * 100).toFixed(1)}%">${nf(v, dec)}</td>`;
      return `<td class="num">${nf(v, dec)}</td>`;
    });
    return `<tr${focusCol && r[focusCol] === focusVal ? ' class="is-focus"' : ""}>${tds.join("")}</tr>`;
  });
  return `<div class="vz-tbl-wrap" style="max-height:${maxHeight}px"><table class="vz-tbl"><thead><tr>${head}</tr></thead><tbody>${body.join("")}</tbody></table></div>`;
}
function portXY(name: string): [number, number] | null {
  const up = name.toUpperCase();
  for (const [key, xy] of Object.entries<any>(MAP.PORT_XY)) if (up.startsWith(key) && xy) return [xy[0], xy[1]];
  return null;
}
/** ports: (통관지역명, 물량 MT, 단가 USD/MT) */
export function usPortMap(ports: [string, number, number | null][], highlight = ["HOUSTON"], unitLabel = "MT"): string {
  const placed = ports.filter((p) => p[1] > 0).map(([n, q, p]) => ({ n, q, p, xy: portXY(n) })).filter((x) => x.xy) as { n: string; q: number; p: number | null; xy: [number, number] }[];
  if (!placed.length) return empty("지도에 표시할 통관 지역이 없습니다.");
  const total = placed.reduce((a, x) => a + x.q, 0) || 1, mx = Math.max(...placed.map((x) => x.q));
  const parts = [`<svg viewBox="0 0 ${MAP.W} ${MAP.H}" width="100%" class="vz-map" role="img">`, `<path d="${MAP.NATION}" fill="#eaf0f7" stroke="#c7d3e3" stroke-width="1"/>`, `<path d="${MAP.BORDERS}" fill="none" stroke="#ffffff" stroke-width="1.1"/>`];
  const labels: string[] = []; const boxes: number[][] = [];
  const free = (b: number[]) => !(b[0] < 2 || b[2] > MAP.W - 2 || b[1] < 2 || b[3] > MAP.H - 2) && boxes.every((o) => b[2] < o[0] || b[0] > o[2] || b[3] < o[1] || b[1] > o[3]);
  const ordered = [...placed].sort((a, b) => b.q - a.q);
  const isHl = (n: string) => highlight.some((h) => n.toUpperCase().startsWith(h));
  for (const { n, q, p, xy: [x, y] } of ordered) {
    const r = 5 + 34 * Math.sqrt(q / mx), hl = isHl(n), col = hl ? CYAN : NAVY;
    parts.push((hl ? `<circle class="vz-pulse" cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="none" stroke="${col}" stroke-width="2"/>` : "") +
      `<circle class="vz-bubble" cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="${col}" fill-opacity="${hl ? 0.6 : 0.34}" stroke="${col}" stroke-width="1.4"><title>${esc(n)}: ${nf(q)} ${unitLabel} (${((q / total) * 100).toFixed(1)}%)${p ? `, USD ${nf(p)}/MT` : ""}</title></circle><circle cx="${x}" cy="${y}" r="2.2" fill="${col}"/>`);
  }
  for (const { n, q, xy: [x, y] } of ordered.slice(0, 9)) {
    const r = 5 + 34 * Math.sqrt(q / mx), hl = isHl(n);
    const city = n.split(",")[0].toLowerCase().replace(/(^|[^a-z])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace("-Snake", " (Portland)");
    const sub = `${nf(q)} ${unitLabel} / ${((q / total) * 100).toFixed(0)}%`;
    const w = Math.max(city.length * 8.2, sub.length * 6.2) + 6;
    const cands: [number, number, string][] = [[r + 7, -4, "start"], [-r - 7, -4, "end"], [0, r + 17, "middle"], [0, -r - 22, "middle"], ...[1, 2, 3].map((k) => [0, r + 17 + 32 * k, "middle"] as [number, number, string]), ...[1, 2].map((k) => [r + 7, -4 - 32 * k, "start"] as [number, number, string])];
    let chosen: any = null;
    for (const [dx, dy, anchor] of cands) {
      const lx = x + dx, ly = y + dy, x0 = anchor === "start" ? lx : anchor === "end" ? lx - w : lx - w / 2, box = [x0 - 3, ly - 13, x0 + w + 3, ly + 18];
      if (free(box)) { chosen = { lx, ly, anchor, box }; break; }
    }
    if (!chosen) continue;
    const { lx, ly, anchor, box } = chosen;
    boxes.push(box);
    if (Math.abs(ly - y) > r + 24 || Math.abs(lx - x) > r + 12) labels.push(`<line x1="${x}" y1="${y}" x2="${lx.toFixed(0)}" y2="${(ly > y ? ly - 12 : ly + 16).toFixed(0)}" stroke="#94a3b8" stroke-width="1" stroke-dasharray="2 3"/>`);
    labels.push(`<text x="${lx.toFixed(0)}" y="${ly.toFixed(0)}" text-anchor="${anchor}" class="vz-map-lb${hl ? " hl" : ""}">${esc(city)}</text><text x="${lx.toFixed(0)}" y="${(ly + 14).toFixed(0)}" text-anchor="${anchor}" class="vz-map-sub">${esc(sub)}</text>`);
  }
  return parts.join("") + labels.join("") + "</svg>";
}
