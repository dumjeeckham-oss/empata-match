import type { CSSProperties, ReactNode } from "react";
import type { TerminationDocument } from "@/types";
import { OFFICIAL_TERMINATION_PROJECT_NAME } from "@/lib/terminationWorkers";

const PRINT_REASONS = [
  ["사망", "이중서비스", "기관변경", "타서비스전환"],
  ["등급변경", "병원장기입원", "사업변경", "가족이 직접 돌봄"],
] as const;
const reasonAliases: Record<string, string[]> = {
  이중서비스: ["이용자퇴소"], 병원장기입원: ["법령변경기인임"],
  사업변경: ["품목변경", "시설변경"], "가족이 직접 돌봄": ["가족활동가", "가족희망"],
};
const isSelected = (reasons: string[], reason: string) =>
  reasons.includes(reason) || (reasonAliases[reason] || []).some((alias) => reasons.includes(alias));
const dateParts = (value?: string) => {
  const match = String(value || "").match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  return match ? { year: match[1], month: match[2], day: match[3] } : { year: "", month: "", day: "" };
};
const border: CSSProperties = { border: "0.35mm solid #000", padding: "1.4mm 2mm", verticalAlign: "middle", fontWeight: 400 };
const label: CSSProperties = { ...border, width: "24mm", textAlign: "center", fontWeight: 400 };
const Cell = ({ children, style, colSpan, rowSpan }: { children?: ReactNode; style?: CSSProperties; colSpan?: number; rowSpan?: number }) =>
  <td colSpan={colSpan} rowSpan={rowSpan} style={{ ...border, ...style }}>{children}</td>;

interface Props { document: TerminationDocument; address: string; workerNames: string; logoSrc: string; }

export function TerminationPrintSheet({ document, address, workerNames, logoSrc }: Props) {
  const endDate = dateParts(document.date);
  const approvalDate = dateParts(document.approvalDate || document.date);
  const checkbox = (checked: boolean) => checked ? "■" : "□";
  return (
    <div className="hidden print:block fixed inset-0 z-[10000] bg-white text-black termination-print-sheet">
      <div className="termination-print-sheet-content" style={{ width: "186mm", height: "267mm", overflow: "hidden", display: "flex", flexDirection: "column", fontFamily: "'Malgun Gothic','Dotum',sans-serif", fontSize: "10pt", lineHeight: 1.35 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", marginBottom: "2mm", flex: "0 0 auto" }}>
          <tbody><tr>
            <Cell rowSpan={2} style={{ width: "55%", height: "18mm", textAlign: "center", fontSize: "20pt", fontWeight: 700, letterSpacing: "2mm" }}>종 결 승 인 서</Cell>
            <Cell style={{ width: "22.5%", height: "8mm", textAlign: "center", fontWeight: 700 }}>담당</Cell>
            <Cell style={{ width: "22.5%", textAlign: "center", fontWeight: 700 }}>센터장</Cell>
          </tr><tr><Cell style={{ height: "10mm", textAlign: "center" }}>{document.approverDandang || ""}</Cell><Cell style={{ textAlign: "center" }}>{document.approverCenterJang || ""}</Cell></tr></tbody>
        </table>
        <div style={{ border: "0.35mm solid #000", padding: "2mm 3mm", marginBottom: "2mm", textAlign: "center", lineHeight: 1.4, flex: "0 0 auto" }}>
          부천의료복지사회적협동조합 동백장애인활동지원센터에서 장애인활동지원서비스를 제공 받았던 장애인 이용자를 아래와 같은 사유로 종결하고자 합니다. 검토후 재가바랍니다.
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", marginBottom: "3mm", flex: "0 0 auto" }}>
          <tbody>
            <tr><th style={label}>사업명</th><Cell>{OFFICIAL_TERMINATION_PROJECT_NAME}</Cell><th style={label}>담당활동지원사</th><Cell>{workerNames || document.assignedWorkerName || ""}</Cell></tr>
            <tr><th style={label}>종결자</th><Cell>{document.userName || ""}</Cell><th style={label}>주민번호</th><Cell>{document.residentNumber || ""}</Cell></tr>
            <tr><th style={label}>주 소</th><Cell colSpan={3}>{address || ""}</Cell></tr>
            <tr><th style={label}>종결 일시</th><Cell colSpan={3}><span style={{ marginLeft: "8mm" }}>{endDate.year}</span><span style={{ marginLeft: "10mm" }}>년</span><span style={{ marginLeft: "10mm" }}>{endDate.month}</span><span style={{ marginLeft: "8mm" }}>월</span><span style={{ marginLeft: "10mm" }}>{endDate.day}</span><span style={{ marginLeft: "8mm" }}>일</span></Cell></tr>
          </tbody>
        </table>
        <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", flex: "0 0 auto" }}>
          <tbody>
            <tr><th rowSpan={4} style={{ ...label, fontWeight: 700 }}>종결<br />종류</th>{PRINT_REASONS[0].map((reason) => <Cell key={reason} style={{ height: "10mm" }}>{checkbox(isSelected(document.reasons || [], reason))} {reason}</Cell>)}</tr>
            <tr>{PRINT_REASONS[1].map((reason) => <Cell key={reason} style={{ height: "10mm" }}>{checkbox(isSelected(document.reasons || [], reason))} {reason}</Cell>)}</tr>
            <tr><Cell colSpan={4} style={{ height: "18mm", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{checkbox(isSelected(document.reasons || [], "개인사정"))} 개인사정{isSelected(document.reasons || [], "개인사정") && document.personalReason?.trim() ? `: ${document.personalReason}` : ""}</Cell></tr>
            <tr><Cell colSpan={4} style={{ height: "10mm", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{checkbox(isSelected(document.reasons || [], "기타"))} 기타{isSelected(document.reasons || [], "기타") && document.otherReason?.trim() ? `: ${document.otherReason}` : ""}</Cell></tr>
            <tr><th style={{ ...label, height: "56mm", fontWeight: 700 }}>종결<br />사유</th><Cell colSpan={4} style={{ verticalAlign: "middle", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{document.reasonDetail || ""}</Cell></tr>
          </tbody>
        </table>
        {document.handoverNote?.trim() && <div style={{ border: "0.35mm solid #000", padding: "1.5mm 2mm", marginTop: "2mm", maxHeight: "16mm", overflow: "hidden", whiteSpace: "pre-wrap", overflowWrap: "anywhere", flex: "0 0 auto" }}><strong>인계 메모</strong><br />{document.handoverNote}</div>}
        <div style={{ marginTop: "auto", paddingTop: "3mm", textAlign: "center", fontSize: "12pt", fontWeight: 700, flex: "0 0 auto" }}>결재일 {approvalDate.year}년 {approvalDate.month}월 {approvalDate.day}일</div>
        <div style={{ marginTop: "3mm", textAlign: "center", flex: "0 0 auto" }}><img src={logoSrc} alt="동백 장애인활동지원센터" style={{ display: "block", width: "76mm", maxHeight: "20mm", margin: "0 auto", objectFit: "contain" }} /></div>
      </div>
    </div>
  );
}
