// 서버 전용: 환경변수, HTTP, 디스크 캐시, Census 수입통계. (us_trade_monitor.py의 데이터 계층을 옮긴 것)
import fs from "fs";
import path from "path";
import crypto from "crypto";
import D from "./gen/data.json";

export const DATA: any = D;
export const CENSUS_URL = process.env.CENSUS_URL || "https://api.census.gov/data/timeseries/intltrade/imports/hs";
export const FR_URL = process.env.FR_URL || "https://www.federalregister.gov/api/v1/documents.json";
export const COMTRADE_URL = process.env.COMTRADE_URL || "https://comtradeapi.un.org/data/v1/get/C/M/HS";
export const REGS_URL = process.env.REGS_URL || "https://api.regulations.gov/v4/documents";
export const KCS_URL = process.env.KCS_URL || "http://apis.data.go.kr/1220000/nitemtrade/getNitemtradeList";
const USER_AGENT = "Mozilla/5.0 (us-trade-monitor; nextjs)";
export const CWT_PER_MT = 22.0462;
export const CACHE_HOURS = 24;
const COLLAPSE_ROWS = 120_000;
export const FIELDS = ["q", "v", "cif", "cv", "cq", "d"] as const;
export const ZERO = [0, 0, 0, 0, 0, 0];
export type Row = { m: string; hs: string; desc?: string; c: string; cc?: string; g?: string; dist?: string; q: number; v: number; cif: number; cv: number; cq: number; d: number };
export type Groups = Record<string, string[]>;

export class AppError extends Error {}

// ---------- 환경변수: process.env, 그다음 기존 프로젝트의 .env 파일 (키는 코드나 화면에 넣지 않는다) ----------
let envFile: Record<string, string> | null = null;
function readEnvFiles(): Record<string, string> {
  if (envFile) return envFile;
  envFile = {};
  const cands = [path.join(process.cwd(), ".env.local"), path.join(process.cwd(), ".env"), path.join(process.cwd(), "..", "hyundaicorp-ai-dashboard", ".env"), path.join(process.cwd(), "..", ".env")];
  for (const f of cands) {
    try {
      for (const line of fs.readFileSync(f, "utf-8").split(/\r?\n/)) {
        const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
        if (!m || line.trim().startsWith("#")) continue;
        const v = m[2].replace(/^["']|["']$/g, "");
        if (!(m[1] in envFile)) envFile[m[1]] = v;
      }
    } catch { /* 파일 없음 */ }
  }
  return envFile;
}
export function secret(...names: string[]): string {
  const f = readEnvFiles();
  for (const n of names) {
    const v = (process.env[n] || f[n] || "").trim();
    if (v) return v;
  }
  return "";
}

// ---------- HTTP ----------
export async function httpGet(url: string, params: [string, string][], timeout = 150, headers: Record<string, string> = {}): Promise<{ status: number; url: string; text: string }> {
  const qs = params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v).replace(/%2C/g, ",")}`).join("&");
  const full = url + (qs ? "?" + qs : "");
  const res = await fetch(full, { headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...headers }, signal: AbortSignal.timeout(timeout * 1000), cache: "no-store", redirect: "follow" });
  return { status: res.status, url: res.url || full, text: await res.text() };
}
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- 디스크 캐시 (파이썬 앱의 .cache 폴더와 같은 파일명 규칙이라 그대로 이어 쓴다) ----------
function cacheDir(): string {
  if (process.env.CACHE_DIR) return process.env.CACHE_DIR;
  if (process.env.VERCEL) return "/tmp/.cache"; // Vercel은 /tmp만 쓸 수 있다
  const shared = path.join(process.cwd(), "..", ".cache");
  return fs.existsSync(shared) ? shared : path.join(process.cwd(), ".cache");
}
export function cachePath(...parts: string[]): string {
  const digest = crypto.createHash("sha1").update(parts.join("|")).digest("hex").slice(0, 20);
  return path.join(cacheDir(), `census_${digest}.json`);
}
export function cacheRead(p: string, hours = CACHE_HOURS): any | null {
  try {
    const st = fs.statSync(p);
    if (hours > 0 && Date.now() - st.mtimeMs > hours * 3600_000) return null;
    return JSON.parse(fs.readFileSync(p, "utf-8"));
  } catch { return null; }
}
export function cacheWrite(p: string, data: any): void {
  try { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(data), "utf-8"); } catch { /* 캐시 실패는 무시 */ }
}
export function cacheMtime(p: string): number | null { try { return fs.statSync(p).mtimeMs / 1000; } catch { return null; } }
const mem = new Map<string, { at: number; val: any }>();
export async function memo<T>(key: string, ttlSec: number, fn: () => Promise<T>): Promise<T> {
  const hit = mem.get(key);
  if (hit && Date.now() - hit.at < ttlSec * 1000) return hit.val;
  const val = await fn();
  mem.set(key, { at: Date.now(), val });
  return val;
}
export function clearAllCache(): void {
  mem.clear();
  try { for (const f of fs.readdirSync(cacheDir())) if (/^census_.*\.json$/.test(f)) fs.unlinkSync(path.join(cacheDir(), f)); } catch { /* 없음 */ }
}

// ---------- 진행 문구 (로딩 화면에 표시) ----------
const g: any = globalThis as any;
g.__progress = g.__progress || new Map<string, string>();
export const progress: Map<string, string> = g.__progress;
export type Prog = (text: string) => void;

// ---------- 작은 도구 ----------
export const num = (v: any): number => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
export function hsFmt(code: string): string {
  const c = String(code).replace(/\D/g, "");
  if (c.length <= 4) return c;
  if (c.length <= 6) return `${c.slice(0, 4)}.${c.slice(4)}`;
  return `${c.slice(0, 4)}.${c.slice(4, 6)}.${c.slice(6)}`;
}
const titleCase = (s: string) => s.toLowerCase().replace(/(^|[^a-z])([a-z])/g, (_, a, b) => a + b.toUpperCase());
export function countryKr(name: string): string {
  const n = String(name).trim().toUpperCase();
  return DATA.COUNTRY_KR[n] || titleCase(String(name).trim());
}
export { titleCase };
export function monthShift(m: string, delta: number): string {
  const t = parseInt(m.slice(0, 4)) * 12 + (parseInt(m.slice(5, 7)) - 1) + delta;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}
export const pct = (a: number, b: number): number | null => (b ? (a / b - 1) * 100 : null);
export function monthList(start: string, end: string): string[] {
  const out: string[] = [];
  for (let m = start; m <= end; m = monthShift(m, 1)) out.push(m);
  return out;
}
export function agg(rows: any[], ...keys: string[]): Map<string, number[]> {
  const acc = new Map<string, number[]>();
  for (const r of rows) {
    const k = keys.map((x) => r[x]).join("\u0001");
    let a = acc.get(k);
    if (!a) { a = [0, 0, 0, 0, 0, 0]; acc.set(k, a); }
    for (let i = 0; i < 6; i++) a[i] += r[FIELDS[i]] || 0;
  }
  return acc;
}
export const K = (...parts: string[]) => parts.join("\u0001");
export const get = (m: Map<string, number[]>, ...parts: string[]): number[] => m.get(parts.join("\u0001")) || ZERO;
export function priceOf(a: number[], basis: string): number | null {
  const [q, v, cif, , cq, d] = a;
  if (q <= 0) return null;
  if (basis === "fob" || cif <= 0) return v / q;
  if (basis === "cif") return cif / q;
  return cif / q + (cq > 0 ? d / cq : 0);
}
export const dutyRate = (a: number[]): number | null => (a[3] > 0 && a[5] > 0 ? (a[5] / a[3]) * 100 : a[3] > 0 ? 0 : null);
export function parseCustomGroups(text: string): { groups: Groups; errors: string[] } {
  const groups: Groups = {}; const errors: string[] = [];
  for (let line of String(text || "").split(/\r?\n/)) {
    line = line.trim();
    if (!line) continue;
    const i = line.lastIndexOf(":");
    const name = i >= 0 ? line.slice(0, i) : ""; const codes = i >= 0 ? line.slice(i + 1) : line;
    if (!name && !/\d{4}/.test(codes)) { errors.push(line); continue; }
    const prefixes: string[] = [];
    for (const tok of codes.split(/[,\s/]+/)) {
      const digits = tok.replace(/\D/g, "");
      if (!digits) continue;
      if (digits.length >= 4 && digits.length <= 10 && digits.length % 2 === 0) prefixes.push(digits); else errors.push(tok);
    }
    if (prefixes.length) groups[`${name.trim() || prefixes.map(hsFmt).join(" / ")} (직접 입력)`] = prefixes;
  }
  return { groups, errors };
}
export function assignGroup(hs: string, groups: Groups): string | null {
  let best: string | null = null, bestLen = 0;
  for (const [name, prefixes] of Object.entries(groups)) for (const p of prefixes) if (hs.startsWith(p) && p.length > bestLen) { best = name; bestLen = p.length; }
  return best;
}
export function ago(ts: number): string {
  const sec = Math.max(0, Date.now() / 1000 - ts);
  if (sec < 90) return "방금";
  if (sec < 3600) return `${(sec / 60).toFixed(0)}분 전`;
  if (sec < 48 * 3600) return `${(sec / 3600).toFixed(0)}시간 전`;
  return `${(sec / 86400).toFixed(0)}일 전`;
}
export function fmtTime(ts: number): string {
  const d = new Date(ts * 1000); const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>, onDone?: (done: number, item: T, err?: any) => void): Promise<void> {
  let i = 0, done = 0;
  const run = async () => { while (i < items.length) { const it = items[i++]; let err: any; try { await fn(it); } catch (e) { err = e; } onDone?.(++done, it, err); } };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, run));
}

// ---------- Census 수입통계 ----------
const FULL_VARS = ["GEN_VAL_MO", "GEN_CIF_MO", "GEN_QY1_MO", "CON_VAL_MO", "CON_QY1_MO", "CAL_DUT_MO", "UNIT_QY1", "I_COMMODITY_SDESC"];
const BASIC_VARS = ["GEN_VAL_MO", "GEN_QY1_MO", "UNIT_QY1"];
const PORT_VARS = ["GEN_VAL_MO", "GEN_CIF_MO", "GEN_QY1_MO", "CON_VAL_MO", "CON_QY1_MO", "CAL_DUT_MO", "UNIT_QY1"];

async function censusGet(params: [string, string][], timeout = 150): Promise<any[]> {
  const { status, url, text } = await httpGet(CENSUS_URL, params, timeout);
  if (status === 204 || !text.trim()) return [];
  const head = text.slice(0, 600);
  if (url.includes("missing_key") || head.includes("Missing Key")) throw new AppError("Census API 키가 없습니다. .env에 CENSUS_KEY를 추가해 주세요.");
  if (head.includes("Invalid Key") || url.includes("invalid_key")) throw new AppError("Census API 키가 유효하지 않습니다. 메일의 활성화 링크를 눌렀는지 확인해 주세요.");
  if (status !== 200) throw new AppError(`Census API 오류 (HTTP ${status}): ${text.slice(0, 300)}`);
  let rows: any[];
  try { rows = JSON.parse(text); } catch { throw new AppError(`Census 응답을 읽지 못했습니다: ${text.slice(0, 300)}`); }
  if (rows.length < 2) return [];
  const header: string[] = rows[0];
  return rows.slice(1).map((r) => { const d: any = {}; header.forEach((h, i) => { if (!(h in d)) d[h] = r[i]; }); return d; });
}
const unitK = (u: any) => { const s = String(u || "").toUpperCase().trim(); return s === "KG" ? 0.001 : s === "T" ? 1 : 0; };

/** HS 4단위 한 묶음을 HS10 상세로 받는다. 하루 동안 디스크에 저장 (키는 저장하지 않음). */
export async function fetchHs4(hs4: string, start: string, end: string, key: string): Promise<Row[]> {
  const p = cachePath(hs4, start, end, "False", "", "v3");
  const hit = cacheRead(p);
  if (hit) return hit;
  const call = (vars: string[]) => censusGet([["get", ["CTY_CODE", "CTY_NAME", "I_COMMODITY", ...vars].join(",")], ["time", `from ${start} to ${end}`], ["SUMMARY_LVL", "DET"], ["COMM_LVL", "HS10"], ["I_COMMODITY", `${hs4}*`], ["key", key]]);
  const retry = async (vars: string[]) => {
    let last: any;
    for (let a = 0; a < 3; a++) { try { return await call(vars); } catch (e) { if (e instanceof AppError) throw e; last = e; await sleep(2000 + a * 3000); } }
    throw last;
  };
  let raw: any[];
  try { raw = await retry(FULL_VARS); } catch (e: any) { if (e instanceof AppError && e.message.includes("키")) throw e; if (!(e instanceof AppError)) throw e; raw = await retry(BASIC_VARS); }
  const out: Row[] = [];
  for (const r of raw) {
    const code = String(r.CTY_CODE || "");
    if (!/^[1-9]\d{3}$/.test(code)) continue; // 국가 그룹, 합계 행 제외
    const k = unitK(r.UNIT_QY1);
    out.push({ m: String(r.time || "").slice(0, 7), hs: String(r.I_COMMODITY || ""), desc: String(r.I_COMMODITY_SDESC || "").trim(), c: countryKr(String(r.CTY_NAME || "")), cc: code,
      q: num(r.GEN_QY1_MO) * k, v: num(r.GEN_VAL_MO), cif: num(r.GEN_CIF_MO), cv: num(r.CON_VAL_MO), cq: num(r.CON_QY1_MO) * k, d: num(r.CAL_DUT_MO) });
  }
  cacheWrite(p, out);
  return out;
}

export type Imports = { rows: Row[]; collapsed: boolean; at: number; warning: string };
export async function loadImports(groups: Groups, months: number, key: string, prog: Prog): Promise<Imports> {
  const end = today().slice(0, 7);
  const start = monthShift(end, -(months + 2));
  let hs4s = [...new Set(Object.values(groups).flat().map((p) => p.slice(0, 4)))].sort();
  const need = hs4s.filter((h) => !cacheRead(cachePath(h, start, end, "False", "", "v3")));
  const failed: string[] = [];
  let fatal: any = null;
  if (need.length) {
    const note = need.length > 6 ? " 처음 조회는 몇 분 걸리며 하루 동안 저장됩니다." : "";
    prog(`Census 수입통계 받는 중: HS 4단위 ${need.length}개.${note}`);
    await pool(need, 3, (h) => fetchHs4(h, start, end, key), (done, h, err) => {
      if (err instanceof AppError) fatal = err; else if (err) failed.push(h);
      prog(`Census 수입통계 받는 중: ${done}/${need.length} 완료.${note}`);
    });
    if (fatal) throw fatal;
  }
  let warning = "";
  if (failed.length) {
    warning = `HS ${failed.sort().join(", ")} 는 Census 응답 지연으로 받지 못해 제외했습니다. 잠시 뒤 '지금 새로 받기'를 누르면 다시 시도합니다.`;
    hs4s = hs4s.filter((h) => !failed.includes(h));
    if (!hs4s.length) throw new AppError("수입통계를 불러오지 못했습니다.");
  }
  const mkey = "rows|" + JSON.stringify(groups) + "|" + hs4s.join(",") + "|" + start + "|" + end;
  const { rows, collapsed } = await memo(mkey, 3600, async () => {
    let out: Row[] = [];
    for (const h of hs4s) for (const r of await fetchHs4(h, start, end, key)) { const gname = assignGroup(r.hs, groups); if (gname) out.push({ ...r, g: gname }); }
    if (out.length <= COLLAPSE_ROWS) return { rows: out, collapsed: false };
    const acc = new Map<string, Row>();
    for (const r of out) {
      const k = K(r.m, r.c, r.g!, r.hs.slice(0, 4));
      const a = acc.get(k);
      if (!a) acc.set(k, { ...r, hs: r.hs.slice(0, 4), desc: `HS ${r.hs.slice(0, 4)} 합계` });
      else for (const f of FIELDS) (a as any)[f] += (r as any)[f];
    }
    return { rows: [...acc.values()], collapsed: true };
  });
  const times = hs4s.map((h) => cacheMtime(cachePath(h, start, end, "False", "", "v3"))).filter((t): t is number => t != null);
  return { rows, collapsed, at: times.length ? Math.min(...times) : Date.now() / 1000, warning };
}

/** 통관 지역(District)별 수입. 시간 초과가 나면 기간을 반으로 나눠 다시 받고, 받은 구간은 바로 저장한다. */
export async function fetchPorts(hs4: string, start: string, end: string, cc: string, key: string, timeout = 60): Promise<Row[]> {
  const p = cachePath("port", hs4, start, end, cc, "v1");
  const hit = cacheRead(p);
  if (hit) return hit;
  const params: [string, string][] = [["get", ["CTY_CODE", "I_COMMODITY", "DISTRICT", "DIST_NAME", ...PORT_VARS].join(",")], ["time", `from ${start} to ${end}`], ["SUMMARY_LVL", "DET"], ["COMM_LVL", "HS10"], ["I_COMMODITY", `${hs4}*`], ["CTY_CODE", cc], ["key", key]];
  let raw: any[] | null = null; let last: any;
  for (let a = 0; a < 2 && raw === null; a++) { try { raw = await censusGet(params, timeout); } catch (e) { if (e instanceof AppError) throw e; last = e; await sleep(1500); } }
  let out: Row[];
  if (raw === null) {
    const ms = monthList(start, end);
    if (ms.length <= 1) throw last;
    const half = Math.floor(ms.length / 2);
    out = [...(await fetchPorts(hs4, ms[0], ms[half - 1], cc, key, timeout)), ...(await fetchPorts(hs4, ms[half], ms[ms.length - 1], cc, key, timeout))];
  } else {
    out = [];
    for (const r of raw) {
      const dist = String(r.DIST_NAME || "").trim();
      if (!dist || dist.toUpperCase().includes("TOTAL")) continue;
      const k = unitK(r.UNIT_QY1);
      out.push({ m: String(r.time || "").slice(0, 7), hs: String(r.I_COMMODITY || ""), dist, c: "", q: num(r.GEN_QY1_MO) * k, v: num(r.GEN_VAL_MO), cif: num(r.GEN_CIF_MO), cv: num(r.CON_VAL_MO), cq: num(r.CON_QY1_MO) * k, d: num(r.CAL_DUT_MO) });
    }
  }
  cacheWrite(p, out);
  return out;
}
export async function loadPorts(hs4s: string[], start: string, end: string, cc: string, key: string, label: string, prog: Prog): Promise<{ rows: Row[]; failed: string[] }> {
  const rows: Row[] = []; const failed: string[] = []; let fatal: any = null;
  prog(`${label} 통관 지역 조회 중 (0/${hs4s.length})`);
  await pool(hs4s, 4, async (h) => { rows.push(...(await fetchPorts(h, start, end, cc, key))); }, (done, h, err) => {
    if (err instanceof AppError) fatal = err; else if (err) failed.push(h);
    prog(`${label} 통관 지역 조회 중 (${done}/${hs4s.length})`);
  });
  if (fatal) throw fatal;
  return { rows, failed: failed.sort() };
}
