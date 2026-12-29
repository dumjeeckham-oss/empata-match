import { useState } from "react";
import JSZip from "jszip";
import { expandAttendanceZip } from "@/lib/attendanceRowExpansion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type JsonRecord = Record<string, unknown>;
type AttendanceRecord = { actualMinutes?: number; premiumActualMinutes?: number; startedAtKst?: string; startedAtUtc?: string; endedAtUtc?: string };
type Requester = (path: string, init?: RequestInit) => Promise<JsonRecord>;

const esc = (value: unknown) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const excelDate = (value: string) => Math.floor((Date.parse(`${value}T00:00:00Z`) - Date.parse("1899-12-30T00:00:00Z")) / 86400000);
const excelTime = (value: string | null) => { if (!value) return ""; const d = new Date(value); return (d.getUTCHours() * 60 + d.getUTCMinutes()) / 1440; };

function setCell(xml: string, cell: string, value: unknown, type?: "str") {
  const re = new RegExp(`<c r="${cell}"([^>]*)>[\\s\\S]*?</c>|<c r="${cell}"([^>]*)/>`);
  const content = type === "str" ? `<is><t>${esc(value)}</t></is>` : `<v>${value ?? ""}</v>`;
  const replacement = `<c r="${cell}"${type ? ` t="${type}"` : ""}>${content}</c>`;
  return re.test(xml) ? xml.replace(re, replacement) : xml.replace("</sheetData>", `<row r="999"><c r="${cell}"${type ? ` t="${type}"` : ""}>${content}</c></row></sheetData>`);
}

async function makeXlsx(request: Requester, workerId: string, month: string, name: string) {
  const data = await request(`/attendance/month?workerId=${encodeURIComponent(workerId)}&yearMonth=${encodeURIComponent(month)}`);
  const zip = await JSZip.loadAsync(await (await fetch("/attendance-template.xlsx", { cache: "no-store" })).arrayBuffer());
  const records = (data.records as AttendanceRecord[] | undefined) || [];
  const layout = await expandAttendanceZip(zip, records.length);
  let xml = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  const typedRecords = records as AttendanceRecord[];
  const totals = (data.totals || {}) as JsonRecord;
  const actual = (totals.actualMinutes as number | undefined) ?? typedRecords.reduce((n, r) => n + (r.actualMinutes || 0), 0);
  const premiumActual = (totals.premiumActualMinutes as number | undefined) ?? typedRecords.reduce((n, r) => n + (r.premiumActualMinutes || 0), 0);
  const extra = premiumActual * 0.5;
  const weighted = actual + extra;
  const rate = (totals.billingRateWon as number | undefined) || 0;
  const claim = Math.round(weighted * rate / 60);
  const remaining = Math.max(0, 40 * 60 - weighted);
  const cells: Record<string, [unknown, "str"?]> = { A2: [`${month.slice(0, 4)}년 ${Number(month.slice(5))}월분 장애인활동지원 사업비 청구`, "str"], C6: [`${name} (활동지원사)`, "str"], D6: [weighted / 1440], H7: [claim], M9: [40 / 24], D31: [rate], H21: [actual / 1440], I21: [extra / 1440], J21: [claim], J22: [claim], H27: [claim], E28: [weighted / 1440], E29: [remaining / 1440] };
  Object.entries(cells).forEach(([cell, [value, type]]) => { xml = setCell(xml, layout.moveCell(cell), value, type); });
  typedRecords.forEach((record, index) => {
    const row = layout.recordRow(index);
    const rowExtra = (record.premiumActualMinutes || 0) * 0.5;
    const rowWeighted = (record.actualMinutes || 0) + rowExtra;
    const date = String(record.startedAtKst || record.startedAtUtc || "").slice(0, 10);
    [[`A${row}`, excelDate(date)], [`B${row}`, "장애인 지역사회 자립지원 사업", "str"], [`C${row}`, name, "str"], [`D${row}`, excelTime(record.startedAtUtc)], [`E${row}`, excelTime(record.endedAtUtc)], [`F${row}`, (record.actualMinutes || 0) / 1440], [`G${row}`, 0], [`H${row}`, (record.actualMinutes || 0) / 1440], [`I${row}`, rowExtra / 1440], [`J${row}`, Math.round(rowWeighted * rate / 60)]].forEach(([cell, value, type]) => { xml = setCell(xml, String(cell), value, type as "str" | undefined); });
  });
  zip.file("xl/worksheets/sheet1.xml", xml);
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}

export function AttendanceExcelPanel({ request }: { request: Requester }) {
  const [workerId, setWorkerId] = useState(""); const [name, setName] = useState(""); const [month, setMonth] = useState(new Date().toISOString().slice(0, 7)); const [message, setMessage] = useState("");
  const create = async (print: boolean) => { try { const blob = await makeXlsx(request, workerId, month, name || workerId); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `근무기록_${name || workerId}_${month.replace("-", "년")}월.xlsx`; if (!print) a.click(); else { const win = window.open(url, "attendance-print"); win?.addEventListener("load", () => win.print()); } setMessage(print ? "인쇄 미리보기를 열었습니다." : "엑셀 파일을 생성했습니다."); setTimeout(() => URL.revokeObjectURL(url), 60000); } catch (error) { setMessage(error instanceof Error ? error.message : "엑셀 생성에 실패했습니다."); } };
  return <details className="rounded-lg border p-4"><summary className="cursor-pointer text-lg font-bold">월별 엑셀 출력</summary><div className="mt-4 grid gap-2 sm:grid-cols-4"><Input placeholder="활동지원사 ID" value={workerId} onChange={e => setWorkerId(e.target.value)} /><Input placeholder="활동지원사 이름" value={name} onChange={e => setName(e.target.value)} /><Input type="month" value={month} onChange={e => setMonth(e.target.value)} /><Button onClick={() => void create(false)}>엑셀 다운로드</Button><Button variant="outline" onClick={() => void create(true)}>인쇄 미리보기</Button><Button variant="outline" onClick={() => void create(true)}>인쇄하기</Button></div>{message && <p className="mt-2 font-bold text-primary">{message}</p>}</details>;
}
