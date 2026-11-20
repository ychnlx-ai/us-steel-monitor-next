// 규제 공시 (Federal Register) 와 도켓 일정 (regulations.gov)
import { DATA, FR_URL, REGS_URL, httpGet, memo, secret, today, Prog } from "../core";
import * as viz from "../viz";

const I = (pat: string) => new RegExp(pat, "i");
const matchAll = (rules: Record<string, string>, text: string) => Object.entries(rules).filter(([, pat]) => I(pat).test(text)).map(([k]) => k);
function classify(title: string, abstract: string): any {
  const t = title || "", both = `${title || ""} ${abstract || ""}`;
  const action = (DATA.ACTION_RULES.find(([pat]: [string, string]) => I(pat).test(t)) || ["", "기타"])[1];
  const kind = [/antidumping|less than fair value|dumping/i.test(both) ? "AD" : "", /countervailing|subsid/i.test(both) ? "CVD" : "", /section 232|proclamation/i.test(both) ? "232" : ""].filter(Boolean);
  const blanket = I(DATA.BLANKET_RE).test(t.trim());
  return { "구분": kind.join("/") || "기타", "조치": action, "대상국": blanket ? "" : matchAll(DATA.COUNTRY_RULES, t).join(", "), "품목": blanket ? "일괄 공고 (원문 확인)" : matchAll(DATA.PRODUCT_RULES, t).join(", "),
    "철강": blanket || I(DATA.STEEL_RE).test(t) ? "예" : "", "한국 밀 언급": I(DATA.KOREAN_MILLS).test(both) ? "예" : "" };
}
const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000).toISOString().slice(0, 10);
const fetchFr = (term: string, since: string) => memo(`fr|${term}|${since}`, 3600, async () => {
  const { status, text } = await httpGet(FR_URL, [["conditions[term]", term], ["conditions[publication_date][gte]", since], ["order", "newest"], ["per_page", "100"]], 30);
  if (status !== 200) throw new Error(`Federal Register 오류 (HTTP ${status}): ${text.slice(0, 200)}`);
  return (JSON.parse(text).results || []).map((r: any) => ({ "발행일": r.publication_date || "", "제목": r.title || "", "문서유형": r.type || "", "기관": (r.agencies || []).map((a: any) => a.name || a.raw_name || "").join(", "), "요약(원문)": r.abstract || "", "문서번호": r.document_number || "", "링크": r.html_url || "" }));
});
const fetchRegs = (term: string, since: string, key: string) => memo(`regs|${term}|${since}`, 3600, async () => {
  const { status, text } = await httpGet(REGS_URL, [["filter[searchTerm]", term], ["filter[agencyId]", Object.keys(DATA.REGS_AGENCIES).join(",")], ["filter[postedDate][ge]", since], ["sort", "-postedDate"], ["page[size]", "100"]], 40, { "X-Api-Key": key });
  if (status !== 200) { let msg = text.slice(0, 200); try { const j = JSON.parse(text); msg = j.errors?.[0]?.detail || j.error?.message || msg; } catch { /* 그대로 */ } throw new Error(`regulations.gov 오류 (HTTP ${status}): ${msg}`); }
  return (JSON.parse(text).data || []).map((d: any) => { const a = d.attributes || {}; return { "게시일": (a.postedDate || "").slice(0, 10), "기관": DATA.REGS_AGENCIES[a.agencyId] || a.agencyId || "", "문서 유형": a.documentType || "", "도켓": a.docketId || "", "제목": a.title || "", "의견 마감일": (a.commentEndDate || "").slice(0, 10), "의견 접수": a.openForComment ? "접수 중" : "", "링크": `https://www.regulations.gov/document/${d.id}` }; });
});

async function regsView(S: any, days: number): Promise<string> {
  const key = secret("DATA_GOV_KEY", "REGULATIONS_GOV_KEY");
  if (!key) return "";
  const term = String(S.regs_term || "steel").trim() || "steel";
  let html = viz.row([[2, viz.inp("regs_term", term, "도켓 검색어 (영문)", "text", "예: steel, Section 232, aluminum")], [3, ""]], "ctl");
  let rows: any[];
  try { rows = await fetchRegs(term, daysAgo(days), key); } catch (e: any) { return html + viz.alert("error", `regulations.gov 호출 실패: ${e.message}`); }
  const td = today();
  const open = rows.filter((r) => r["의견 접수"] || (r["의견 마감일"] && r["의견 마감일"] >= td)).sort((a, b) => (a["의견 마감일"] || "9999").localeCompare(b["의견 마감일"] || "9999"));
  html += viz.kpiCards([{ label: "도켓 문서", value: String(rows.length), unit: "건", sub: `최근 ${days}일, 검색어 ${term}` }, { label: "의견 접수 중", value: String(open.length), unit: "건", color: "#e11d48" }, { label: "가장 가까운 마감", value: (open.find((r) => r["의견 마감일"]) || {})["의견 마감일"] || "-", color: "#f59e0b" }]);
  const cols: viz.Col[] = [["게시일", "게시일", -1], ["기관", "기관", -1], ["문서 유형", "유형", -1], ["도켓", "도켓", -1], ["의견 접수", "의견 접수", -1], ["의견 마감일", "의견 마감일", -1], ["제목", "제목", -2], ["링크", "원문", -1]];
  if (open.length) html += viz.card("의견 접수 중인 건 (마감 임박 순)", viz.dataTable(open, cols, { linkCol: "링크", maxHeight: 320 }));
  return html + viz.card("도켓 문서 목록", viz.dataTable(rows, cols, { linkCol: "링크", maxHeight: 460 }), "자료: regulations.gov. 232 품목 추가 요청, 규칙 제정, 의견 접수 건 위주. AD/CVD 개별 사건 서류는 상무부 ACCESS에서 확인");
}

export async function frView(S: any, prog: Prog, tables: any): Promise<string> {
  let html = viz.tabNote("미국 연방관보(Federal Register)의 AD/CVD, 232 관련 공시입니다. 한국 관련 건은 위쪽에 따로 표시됩니다.");
  const all = Object.keys(DATA.FR_PRESETS);
  const presets: string[] = Array.isArray(S.fr_presets) ? S.fr_presets.filter((p: string) => all.includes(p)) : ["도금강판 (CORE)", "냉연강판 (CR)", "232 철강 관세"].filter((p) => all.includes(p));
  const custom = String(S.fr_custom || "").trim();
  const dayOpts = ["최근 30일", "최근 90일", "최근 180일", "최근 365일"], dayLabel = dayOpts.includes(S.fr_days) ? S.fr_days : dayOpts[1], days = parseInt(dayLabel.match(/\d+/)![0]);
  const steelOnly = S.fr_steel !== false, koreaOnly = S.fr_korea === true;
  html += viz.row([[3, viz.multi("fr_presets", all, presets, "검색 주제") + viz.inp("fr_custom", custom, "추가 검색어 (영문, 선택)", "text", '예: "Hyundai Steel"')], [1, viz.sel("fr_days", dayOpts, dayLabel, "기간")],
    [1, `<div class="vz-ctl"><span>&nbsp;</span>${viz.chk("fr_steel", steelOnly, "철강 관련만")}${viz.chk("fr_korea", koreaOnly, "한국 관련만")}</div>`]], "ctl");
  const terms = [...presets.map((p) => DATA.FR_PRESETS[p]), ...(custom ? [custom] : [])];
  if (!terms.length) return html + viz.alert("info", "검색 주제를 하나 이상 골라 주세요.");
  const since = daysAgo(days), seen = new Map<string, any>();
  prog("Federal Register 조회 중");
  try { for (const t of terms) for (const r of await fetchFr(t, since)) if (!seen.has(r["문서번호"])) seen.set(r["문서번호"], r); }
  catch (e: any) { return html + viz.alert("error", `Federal Register 호출 실패: ${e.message}`); }
  let rows = [...seen.values()].map((r) => ({ ...r, ...classify(r["제목"], r["요약(원문)"]) })).sort((a, b) => b["발행일"].localeCompare(a["발행일"]));
  const isKr = (r: any) => r["대상국"].includes("한국") || r["한국 밀 언급"] === "예";
  if (koreaOnly) rows = rows.filter(isKr);
  if (steelOnly) rows = rows.filter((r) => r["철강"] === "예");
  if (!rows.length) return html + viz.alert("warn", "조건에 맞는 공시가 없습니다.");
  const week = daysAgo(7), kr = rows.filter(isKr);
  html += viz.kpiCards([{ label: "공시 건수", value: String(rows.length), unit: "건", sub: `최근 ${days}일` }, { label: "최근 7일 신규", value: String(rows.filter((r) => r["발행일"] >= week).length), unit: "건", color: "#f59e0b" },
    { label: "한국 관련", value: String(kr.length), unit: "건", color: "#e11d48", sub: "대상국 한국 또는 한국 밀 언급" }, { label: "최근 발행일", value: rows[0]["발행일"], color: "#002c5f" }]);
  const newKr = kr.filter((r) => r["발행일"] >= week);
  if (newKr.length) html += viz.alert("error", "최근 7일 한국 관련 신규 공시: " + newKr.map((r) => `[${r["발행일"]}] ${r["조치"]} (${r["품목"] || "품목 확인"})`).join(" / "));
  const cnt = new Map<string, number>();
  for (const r of rows) cnt.set(r["조치"], (cnt.get(r["조치"]) || 0) + 1);
  const ranks: [string, number, string][] = [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [k, v, `${v}건`]);
  const items = kr.length ? kr.slice(0, 4).map((r) => `<div class="vz-insight${r["발행일"] >= week ? " warn" : ""}" style="margin-bottom:8px"><b>${viz.esc(r["발행일"])} ${viz.esc(r["구분"])} ${viz.esc(r["조치"])}</b> ${viz.esc(r["품목"])}<br>${viz.esc(r["제목"].slice(0, 170))} <a href="${viz.esc(r["링크"])}" target="_blank" rel="noopener">원문 ↗</a></div>`).join("") : viz.empty("해당 기간에 한국 관련 공시가 없습니다.");
  html += viz.row([[1, viz.card("조치 유형별", viz.hbarRank(ranks, null, "#002c5f"))], [1, viz.card("한국 관련 최근 공시", items)]]);
  const cols: viz.Col[] = [["발행일", "발행일", -1], ["구분", "구분", -1], ["조치", "조치", -1], ["대상국", "대상국", -1], ["품목", "품목", -1], ["한국 밀 언급", "한국 밀", -1], ["제목", "제목", -2], ["링크", "원문", -1]];
  html += viz.card("공시 목록", viz.dataTable(rows, cols, { linkCol: "링크", maxHeight: 560 }), "분류는 제목 키워드 기준. 세율과 발효일은 원문 확인 필요");
  tables["공시목록"] = rows.map(({ ["철강"]: _x, ...r }: any) => r);
  html += viz.caption("자료: Federal Register. 세율과 발효일은 원문 확인 필요. 공시 목록은 위쪽 '엑셀' 버튼으로 받을 수 있습니다.");
  const regs = await regsView(S, days);
  if (regs) html += viz.more("🗓️ 더 보기: 도켓 및 의견 접수 일정 (regulations.gov)", regs);
  return html;
}
