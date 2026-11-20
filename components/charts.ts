// 서버가 내려준 차트 자리(.vz-chart)에 ECharts를 그린다. 툴팁 정렬과 비중, 물량/비중 전환, 끝 라벨 같은 부가 기능 포함.
import * as echarts from "echarts";

const FONT = "HDH, Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
const nf = (v: number, d: number) => Number(v).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });

function mount(el: HTMLElement): echarts.ECharts | null {
  const box = el.querySelector<HTMLElement>(".vz-chart-c");
  if (!box) return null;
  const opt: any = JSON.parse(el.dataset.opt || "{}");
  const unit = el.dataset.unit || "", dec = parseInt(el.dataset.dec || "0");
  const X = opt._x || {}; delete opt._x;
  let pct = false;
  const compact = (v: number) => { const a = Math.abs(v); if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + "M"; if (a >= 1e4) return Math.round(v / 1e3) + "K"; if (a >= 1e3) return (v / 1e3).toFixed(1) + "K"; return nf(v, dec > 0 && a < 100 ? dec : 0); };
  const U = () => (pct ? "%" : unit), Dc = () => (pct ? 1 : dec);
  opt.textStyle = { fontFamily: FONT };
  opt.animationDuration = 650; opt.animationEasing = "cubicOut";
  opt.tooltip = opt.tooltip || {};
  Object.assign(opt.tooltip, { backgroundColor: "#fff", borderWidth: 0, padding: [10, 14], textStyle: { color: "#334155", fontSize: 12, fontFamily: FONT }, extraCssText: "border-radius:12px;box-shadow:0 14px 36px rgba(15,23,42,.20);" });
  if (opt.tooltip.trigger === "axis") {
    opt.tooltip.formatter = (ps: any) => {
      if (!Array.isArray(ps)) ps = [ps];
      const rows = ps.filter((p: any) => p.seriesName !== "합계" && p.value != null && !isNaN(p.value));
      const total = rows.reduce((a: number, p: any) => a + Number(p.value), 0);
      if (X.sort !== false) rows.sort((a: any, b: any) => b.value - a.value);
      let t = String(ps[0].axisValueLabel || ps[0].name); if (/^\d\d-\d\d$/.test(t)) t = "20" + t;
      let h = `<div style="font-weight:800;margin-bottom:6px;color:#0f172a;font-size:13px">${t}</div>`;
      for (const p of rows) {
        const f = p.seriesName === X.focus;
        h += `<div style="display:flex;align-items:center;gap:8px;min-width:200px;line-height:1.75">${p.marker}<span style="flex:1;${f ? "font-weight:800;color:#0077c8" : "color:#475569"}">${p.seriesName}</span><b style="color:#0f172a">${nf(p.value, Dc())}${U()}</b>` +
          (X.share && !pct && total > 0 ? `<span style="color:#94a3b8;width:46px;text-align:right">${((p.value / total) * 100).toFixed(1)}%</span>` : "") + "</div>";
      }
      if (X.share && !pct) h += `<div style="display:flex;gap:8px;border-top:1px solid #e5eaf1;margin-top:6px;padding-top:6px"><span style="flex:1;color:#64748b;font-weight:700">합계</span><b style="color:#0f172a">${nf(total, dec)}${unit}</b><span style="width:46px"></span></div>`;
      return h;
    };
  } else opt.tooltip.valueFormatter = (v: any) => (v == null || isNaN(v) ? "-" : nf(v, dec) + unit);
  const vAxis = X.horizontal ? opt.xAxis : opt.yAxis;
  if (vAxis && !Array.isArray(vAxis) && vAxis.type === "value") { vAxis.axisLabel = vAxis.axisLabel || {}; vAxis.axisLabel.formatter = (v: number) => (pct ? v + "%" : unit.trim() === "%" ? v + "%" : compact(v)); }
  (opt.series || []).forEach((s: any, k: number) => {
    if (s.endLabel) s.endLabel.formatter = (p: any) => (p.seriesName.length > 7 ? "" : p.seriesName + "  ") + compact(p.value) + (unit.trim() === "%" ? "%" : "");
    if (s.markPoint) s.markPoint.label.formatter = (p: any) => p.name + " " + compact(p.value);
    if (s.name === "합계" && s.label) s.label.formatter = (p: any) => (pct ? "" : compact(p.value));
    if (X.donut && s.type === "pie") s.label.formatter = (p: any) => (p.percent >= 6 ? Math.round(p.percent) + "%" : "");
    if (s.type === "bar") { s.animationDelay = (i: number) => i * 18 + k * 40; s.animationDuration = 700; }
    else if (s.type === "line" && s.name !== "합계") { s.animationDuration = 1200; s.animationDelay = k * 110; }
  });
  const ch = echarts.init(box);
  ch.setOption(opt);
  if (X.donut && opt.title) {
    const t0 = opt.title.text, s0 = opt.title.subtext;
    ch.on("mouseover", (p: any) => { if (p.seriesType === "pie") ch.setOption({ title: { text: p.percent.toFixed(1) + "%", subtext: p.name + "  " + nf(p.value, 0) + unit } }); });
    const back = () => ch.setOption({ title: { text: t0, subtext: s0 } });
    ch.on("globalout", back); ch.on("mouseout", back);
  }
  const tg = el.querySelector<HTMLElement>(".vz-tg");
  if (X.pctToggle && tg) {
    const raw: any[][] = opt.series.map((s: any) => (s.data || []).slice());
    const n = raw.length ? raw[0].length : 0, tot: number[] = [];
    for (let i = 0; i < n; i++) { let t = 0; opt.series.forEach((s: any, k: number) => { if (s.type === "bar") t += Number(raw[k][i]) || 0; }); tot.push(t); }
    tg.style.display = "inline-flex";
    const set = (on: boolean) => {
      pct = on; tg.children[0].className = on ? "" : "on"; tg.children[1].className = on ? "on" : "";
      ch.setOption({ yAxis: { max: on ? 100 : null }, series: opt.series.map((s: any, k: number) => ({ data: s.type === "bar" ? raw[k].map((x: number, i: number) => (on ? (tot[i] ? Math.round((x / tot[i]) * 1000) / 10 : 0) : x)) : on ? raw[k].map(() => null) : raw[k] })) });
    };
    (tg.children[0] as HTMLElement).onclick = () => set(false); (tg.children[1] as HTMLElement).onclick = () => set(true);
  }
  return ch;
}

let live: echarts.ECharts[] = [];
/** root 안의 차트를 모두 다시 그린다. 접힌 '더 보기' 안의 차트는 펼칠 때 그린다. */
export function hydrateCharts(root: HTMLElement): void {
  live.forEach((c) => c.dispose()); live = [];
  const draw = (el: HTMLElement) => { if (el.dataset.done || el.offsetParent === null) return; el.dataset.done = "1"; const c = mount(el); if (c) live.push(c); };
  root.querySelectorAll<HTMLElement>(".vz-chart").forEach(draw);
  root.querySelectorAll<HTMLDetailsElement>("details.vz-exp").forEach((d) => d.addEventListener("toggle", () => { if (d.open) d.querySelectorAll<HTMLElement>(".vz-chart").forEach(draw); }));
}
export function resizeCharts(): void { live.forEach((c) => c.resize()); }
