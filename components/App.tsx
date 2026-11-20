"use client";
// 화면 틀: 로고 인트로, 상단 바, 조회 조건, 메뉴, 로딩 화면, 서버가 그린 화면 표시
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import D from "@/lib/gen/data.json";
import { hydrateCharts, resizeCharts } from "./charts";

const DATA: any = D;
const SECTIONS: Record<string, string[]> = { "한눈에": ["상황판"], "시장 분석": ["공급국", "품목 및 HS", "통관 지도"], "한국 수출, 북미": ["한국 수출", "북미 3국"], "AD/CVD, 규제": ["AD/CVD 현황", "규제 공시"], "오퍼, 리포트": ["오퍼 비교", "1장 리포트"] };
const ICONS: Record<string, string> = { "한눈에": "📊", "시장 분석": "🌐", "한국 수출, 북미": "🚢", "AD/CVD, 규제": "⚖️", "오퍼, 리포트": "🏷️", "공급국": "🏆", "품목 및 HS": "🧱", "통관 지도": "🗺️", "한국 수출": "🚢", "북미 3국": "🌎", "AD/CVD 현황": "⚖️", "규제 공시": "📣", "오퍼 비교": "🏷️", "1장 리포트": "🖨️" };
const APIS = ["미국 Census 수입통계", "관세청 수출통계", "UN Comtrade", "Federal Register 공시"];
const pad = (n: number) => String(n).padStart(2, "0");
const fmtTime = (ts: number) => { const d = new Date(ts * 1000); return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const ago = (ts: number) => { const s = Math.max(0, Date.now() / 1000 - ts); return s < 90 ? "방금" : s < 3600 ? `${(s / 60).toFixed(0)}분 전` : s < 172800 ? `${(s / 3600).toFixed(0)}시간 전` : `${(s / 86400).toFixed(0)}일 전`; };

function Splash() {
  return (
    <div className="sp-wrap"><div className="sp-halo" /><div className="sp-core">
      <div className="sp-logo"><img src="/logo-blue.png" alt="현대코퍼레이션" /><div className="sp-shine" style={{ WebkitMaskImage: "url(/logo-blue.png)", maskImage: "url(/logo-blue.png)" }} /></div>
      <div className="sp-line" /><div className="sp-tag">미국 철강 수입 및 규제 모니터</div>
      <div className="sp-load"><div className="sp-msg">연결된 API에서 최신 데이터를 불러오는 중<b>...</b></div>
        <div className="sp-apis">{APIS.map((a, i) => <span key={a} className="sp-api" style={{ ["--d" as any]: `${(1.55 + i * 0.28).toFixed(2)}s` }}><i />{a}</span>)}</div>
        <div className="sp-bar"><i /></div></div>
    </div></div>
  );
}

function Loader({ text }: { text: string }) {
  const msgs: string[] = DATA.LOADER_MSGS, dur = msgs.length * 3;
  const steps: [string, string][] = [["🔥", "제선"], ["⚙️", "압연"], ["🚢", "선적"], ["🛃", "통관"], ["🤝", "수주"]];
  const cash: [number, number, string][] = [[6, 0, "💵"], [34, 0.15, "💰"], [62, 0.3, "💵"], [20, 0.45, "🎉"]];
  return (
    <div className="ld-wrap"><div className="ld-card"><div className="ld-head">STEEL IN PROGRESS</div>
      <div className="ld-stage"><span className="ld-sun">☀️</span><span className="ld-cloud">☁️</span><span className="ld-cloud c2">☁️</span><div className="ld-ground" /><div className="ld-sea" />
        <span className="ld-furnace">🏭</span><span className="ld-flame">🔥</span><span className="ld-spark">✨</span><span className="ld-spark s2">✨</span><span className="ld-roll r1">⚙️</span><span className="ld-roll r2">⚙️</span>
        <div className="ld-slab" /><div className="ld-coil"><b /></div><div className="ld-ship"><i>🚢</i><div className="ld-cargo" /></div><div className="ld-stamp">232 관세 50% 쾅!</div><span className="ld-gate">🛃</span>
        <div className="ld-face"><span className="f1">😴</span><span className="f2">🧑‍💼</span><span className="f3">😱</span><span className="f4">🤑</span></div>
        <div className="ld-bub"><span className="b1">오퍼 아직이에요?</span><span className="b2">선복 잡았습니다!</span><span className="b3">관세가 얼마라고요?!</span><span className="b4">그래도 수주! 🎉</span></div>
        {cash.map(([r, d, e], i) => <span key={i} className="ld-cash" style={{ right: r, animationDelay: `${d}s` }}>{e}</span>)}
      </div>
      <div className="ld-steps">{steps.map(([e, t], i) => <div key={t} className={`ld-step s${i + 1}`}>{e} {t}</div>)}</div>
      <div className="ld-msgs">{msgs.map((m, i) => <span key={i} style={{ animationDelay: `${(i * 3).toFixed(1)}s`, animationDuration: `${dur.toFixed(1)}s` }}>{m}</span>)}</div>
      <div className="ld-prog">{text}</div><div className="ld-bar"><i /></div>
    </div></div>
  );
}

function Popover({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const off = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, []);
  return (
    <div className="pop" ref={ref}>
      <button type="button" className={`pop-btn${open ? " on" : ""}`} onClick={() => setOpen(!open)}>{label}</button>
      {/* 닫혀 있어도 안의 입력값은 유지된다 */}
      <div className={`pop-panel${wide ? " wide" : ""}`} style={{ display: open ? "block" : "none" }}>{children}</div>
    </div>
  );
}

type F = { category: string; items: string[] | null; custom: string; months: number; basis: string; focus: string; period: string; cmp: string; lo: string; hi: string };

export default function App() {
  const sid = useMemo(() => Math.random().toString(36).slice(2), []);
  const [splash, setSplash] = useState(true);
  const [F, setF] = useState<F>({ category: DATA.CATEGORY_DEFAULT, items: null, custom: "", months: 24, basis: Object.keys(DATA.BASIS)[0], focus: "", period: "최근 12개월", cmp: "전년 동기", lo: "", hi: "" });
  const [customDraft, setCustomDraft] = useState("");
  const [sec, setSec] = useState("한눈에");
  const [subs, setSubs] = useState<Record<string, string>>({});
  const [S, setS] = useState<any>({});
  const [auto, setAuto] = useState(true);
  const [everyH, setEveryH] = useState(6);
  const [meta, setMeta] = useState<any>({});
  const [html, setHtml] = useState("");
  const [loading, setLoading] = useState(false);
  const [prog, setProg] = useState("");
  const [tick, setTick] = useState(0); // 새로 받기
  const root = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  const view = subs[sec] || SECTIONS[sec][0];
  const presets: Record<string, string[]> = DATA.CATALOG[F.category] || {};

  useEffect(() => { const t = setTimeout(() => setSplash(false), 4200); return () => clearTimeout(t); }, []);

  // 조건이나 화면이 바뀌면 서버에 다시 요청
  useEffect(() => {
    const my = ++seq.current, reqId = `${sid}-${my}`, ctl = new AbortController();
    const showLoader = setTimeout(() => { if (seq.current === my) setLoading(true); }, 350);
    setProg("");
    const poll = setInterval(async () => { try { const r = await fetch(`/api/progress?id=${reqId}`); const j = await r.json(); if (seq.current === my && j.text) setProg(j.text); } catch { /* 무시 */ } }, 900);
    (async () => {
      try {
        const r = await fetch("/api/view", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ filters: F, view, state: S, sid, reqId }), signal: ctl.signal });
        const j = await r.json();
        if (seq.current !== my) return;
        if (j.ok) { setMeta(j.meta || {}); setHtml(j.html); } else setHtml(`<div class="vz-alert error">화면을 만들지 못했습니다: ${String(j.error).replace(/</g, "&lt;")}</div>`);
      } catch (e: any) {
        if (e?.name !== "AbortError" && seq.current === my) setHtml(`<div class="vz-alert error">서버에 연결하지 못했습니다. 터미널에서 npm run dev가 실행 중인지 확인해 주세요.</div>`);
      } finally {
        clearTimeout(showLoader); clearInterval(poll);
        if (seq.current === my) setLoading(false);
      }
    })();
    return () => { ctl.abort(); clearTimeout(showLoader); clearInterval(poll); };
  }, [F, view, S, tick, sid]);

  // 서버가 준 HTML을 넣고 차트를 그린다. 펼쳐 둔 '더 보기'는 그대로 둔다.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const open = new Set([...el.querySelectorAll<HTMLDetailsElement>("details.vz-exp[open] > summary")].map((s) => s.textContent || ""));
    el.innerHTML = html;
    el.querySelectorAll<HTMLDetailsElement>("details.vz-exp").forEach((d) => { if (open.has(d.querySelector("summary")?.textContent || "")) d.open = true; });
    hydrateCharts(el);
  }, [html]);
  useEffect(() => { const f = () => resizeCharts(); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);

  // 화면 안의 조작 요소 (선택 상자, 입력, 버튼)
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement;
      const p = t?.dataset?.p;
      if (!p) return;
      setS((s: any) => ({ ...s, [p]: t.type === "checkbox" ? t.checked : t.value }));
    };
    const onClick = (e: Event) => {
      const t = (e.target as HTMLElement).closest("button") as HTMLElement | null;
      if (!t) return;
      if (t.dataset.print) { window.print(); return; }
      const multi = t.closest<HTMLElement>("[data-pm]"), seg = t.closest<HTMLElement>("[data-ps]");
      if (multi) {
        const cur = [...multi.querySelectorAll<HTMLElement>("button.on")].map((b) => b.dataset.v || "");
        const v = t.dataset.v || "";
        setS((s: any) => ({ ...s, [multi.dataset.pm!]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] }));
      } else if (seg) setS((s: any) => ({ ...s, [seg.dataset.ps!]: t.dataset.v }));
      else if (t.dataset.set) {
        const extra: any = {};
        (t.dataset.also || "").split("&").filter(Boolean).forEach((kv) => { const i = kv.indexOf("="); extra[kv.slice(0, i)] = kv.slice(i + 1); });
        setS((s: any) => ({ ...s, ...extra, [t.dataset.set!]: t.dataset.v }));
        if (t.dataset.set === "ports_on") setTick((x) => x + 1);
      }
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Enter" && (e.target as HTMLElement).dataset?.p) (e.target as HTMLElement).blur(); };
    el.addEventListener("change", onChange); el.addEventListener("click", onClick); el.addEventListener("keydown", onKey);
    return () => { el.removeEventListener("change", onChange); el.removeEventListener("click", onClick); el.removeEventListener("keydown", onKey); };
  }, []);

  const refresh = useCallback(async () => { await fetch("/api/refresh", { method: "POST" }); setTick((x) => x + 1); }, []);
  // 자동 갱신: 5분마다 확인해서 주기가 지났으면 새로 받는다
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => { if (meta.censusAt && Date.now() / 1000 - meta.censusAt > everyH * 3600) refresh(); }, 300_000);
    return () => clearInterval(t);
  }, [auto, everyH, meta.censusAt, refresh]);

  const set = (patch: Partial<F>) => setF((f) => ({ ...f, ...patch }));
  const items = F.items ?? Object.keys(presets);
  const toggleItem = (n: string) => set({ items: items.includes(n) ? items.filter((x) => x !== n) : Object.keys(presets).filter((x) => x === n || items.includes(x)) });
  const names: string[] = meta.names || [];
  const months: string[] = meta.months || [];
  const year = new Date().getFullYear();

  return (
    <>
      {splash && <Splash />}
      {loading && !splash && <Loader text={prog} />}
      <main className="wrap">
        <div className="vz-top"><img src="/logo-white.png" alt="HYUNDAI corporation" /><div className="t">미국 철강 수입 및 규제 모니터</div>
          <span className="r">{meta.censusAt ? <>Census 최신월 <b>{meta.latest}</b> / {fmtTime(meta.censusAt)} 조회</> : "US Census / Federal Register"}</span></div>

        <div className="flt no-print">
          <label className="fld"><span>📦 품목군</span>
            <select value={F.category} onChange={(e) => set({ category: e.target.value, items: null })}>{Object.keys(DATA.CATALOG).map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="fld"><span>🚩 기준 국가</span>
            <select value={meta.focus || F.focus} onChange={(e) => set({ focus: e.target.value })}>{(names.length ? names : [meta.focus || F.focus || "한국"]).map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="fld"><span>📅 기간</span>
            <select value={F.period} onChange={(e) => set({ period: e.target.value })}>{DATA.PERIOD_OPTIONS.map((c: string) => <option key={c}>{c}</option>)}</select></label>
          <label className="fld"><span>↔ 비교</span>
            <select value={F.cmp} onChange={(e) => set({ cmp: e.target.value })}>{DATA.COMPARE_OPTIONS.map((c: string) => <option key={c}>{c}</option>)}</select></label>
          <Popover label="⚙️ 상세 설정" wide>
            <div className="fld"><span>품목 (눌러서 넣고 빼기)</span>
              <div className="vz-multi">{Object.keys(presets).map((n) => <button type="button" key={n} className={items.includes(n) ? "on" : ""} onClick={() => toggleItem(n)}>{n}</button>)}</div></div>
            <label className="fld"><span>HS 코드 직접 입력 <small>이름: 코드, 코드 (한 줄에 한 품목, HS 4~10자리)</small></span>
              <textarea rows={3} value={customDraft} placeholder={"자동차용 GA: 7210.49.0030, 7225.92"} onChange={(e) => setCustomDraft(e.target.value)} onBlur={() => customDraft !== F.custom && set({ custom: customDraft })} /></label>
            {meta.errors?.length ? <div className="vz-alert warn">읽지 못한 코드: {meta.errors.slice(0, 5).join(", ")}</div> : null}
            <div className="fld"><span>단가 기준 <small>Landed = CIF + 산정 관세 (AD/CVD 예치금 제외)</small></span>
              <div className="vz-seg">{Object.keys(DATA.BASIS).map((b) => <button type="button" key={b} className={F.basis === b ? "on" : ""} onClick={() => set({ basis: b })}>{b}</button>)}</div></div>
            <label className="fld"><span>데이터 범위 <b>{F.months}개월</b> <small>전년 동기 비교는 분석 기간의 2배 이상</small></span>
              <input type="range" min={12} max={36} defaultValue={F.months} onMouseUp={(e) => set({ months: Number((e.target as HTMLInputElement).value) })} onTouchEnd={(e) => set({ months: Number((e.target as HTMLInputElement).value) })} onKeyUp={(e) => set({ months: Number((e.target as HTMLInputElement).value) })} /></label>
            <div className="fld two">
              <label className="vz-chk"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> 자동 갱신</label>
              <label className="fld inline"><span>주기</span><select value={everyH} disabled={!auto} onChange={(e) => setEveryH(Number(e.target.value))}>{[1, 3, 6, 12, 24].map((h) => <option key={h} value={h}>{h}시간</option>)}</select></label>
            </div>
            <div className="fld two">
              <button type="button" className="vz-btn" onClick={refresh}>🔄 지금 새로 받기</button>
              <a className="vz-btn" href={`/api/excel?sid=${sid}`}>📊 엑셀 다운로드</a>
            </div>
            <div className="vz-statusbar">
              {meta.censusAt ? <><span>📥 <b>수입통계</b> {fmtTime(meta.censusAt)} 조회 ({ago(meta.censusAt)})</span><span>📅 <b>통계 최신월</b> {meta.latest} (Census 발표분)</span>
                {auto ? <span>⏱️ <b>다음 자동 갱신</b> {fmtTime(meta.censusAt + everyH * 3600)}</span> : null}</> : null}
              <span className="src">자료: U.S. Census, 관세청, UN Comtrade, Federal Register. Census는 통상 2개월 전 실적까지 발표</span>
            </div>
          </Popover>
          <Popover label="❔ 도움말" wide>
            <div className="vz-guide">위쪽에서 <b>품목군, 기준 국가, 기간</b>을 고르면 모든 화면이 함께 바뀝니다. 차트에 마우스를 올리면 정확한 숫자가 표시됩니다. 기준 국가는 파란색으로 강조됩니다.</div>
            <div className="vz-gls">{DATA.GLOSSARY.map(([k, v]: [string, string]) => <div className="vz-gl" key={k}><b>{k}</b><span>{v}</span></div>)}</div>
          </Popover>
          {F.period === "직접 선택" && months.length > 0 && (
            <div className="flt-custom">
              <label className="fld inline"><span>시작 월</span><select value={meta.lo || ""} onChange={(e) => set({ lo: e.target.value, hi: (meta.hi || "") < e.target.value ? e.target.value : meta.hi })}>{months.map((m) => <option key={m}>{m}</option>)}</select></label>
              <label className="fld inline"><span>끝 월</span><select value={meta.hi || ""} onChange={(e) => set({ hi: e.target.value, lo: (meta.lo || "") > e.target.value ? e.target.value : meta.lo })}>{months.map((m) => <option key={m}>{m}</option>)}</select></label>
            </div>
          )}
        </div>

        {meta.plabel ? (
          <div className="vz-pline no-print"><span className="a">분석 <b>{meta.plabel}</b> ({meta.nPeriod}개월)</span><span className="vs">vs</span>
            <span className="b">{meta.cmp} <b>{meta.clabel || "비교 데이터 없음 (상세 설정에서 데이터 범위를 늘려 주세요)"}</b></span><span className="n">{meta.nGroups}개 품목 / 단가 {meta.basisShort}</span></div>
        ) : null}

        <nav className="nav no-print">{Object.keys(SECTIONS).map((s) => <button type="button" key={s} className={s === sec ? "on" : ""} onClick={() => setSec(s)}><i>{ICONS[s]}</i>{s}</button>)}</nav>
        {SECTIONS[sec].length > 1 && (
          <div className="subnav no-print">{SECTIONS[sec].map((v) => <button type="button" key={v} className={v === view ? "on" : ""} onClick={() => setSubs({ ...subs, [sec]: v })}><i>{ICONS[v]}</i>{v}</button>)}</div>
        )}

        <div ref={root} className="view" />

        <div className="vz-foot no-print"><img src="/logo-blue.png" alt="HYUNDAI corporation" /><b>© {year} Hyundai Corporation. All rights reserved.</b>
          <span>자료: U.S. Census Bureau, 관세청, UN Comtrade, Federal Register</span><span className="r">사내 참고용. 세율과 통계 수치는 보고 전 원문 확인</span></div>
      </main>
    </>
  );
}
