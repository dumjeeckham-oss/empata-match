/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useState, useRef } from "react";
import { useCollection } from "@/hooks/useFirestore";
import { useAuth } from "@/hooks/useAuth";
import { CounselingHandwritingEntry, PendingHandwritingMemos } from "@/components/CounselingHandwritingEntry";
import { type ServiceUser, type Worker, type CounselingRecord, type MatchingHistoryRecord, TERMINATION_REASONS } from "@/types";
import dongbaekLogo from "@/assets/dongbaek-logo.png";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableNameSelect } from "@/components/SearchableNameSelect";
import { Textarea } from "@/components/ui/textarea";
import { SpellCheckButton } from "@/components/SpellCheckButton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { Edit3, Printer } from "lucide-react";
import { HANDOVER_STAFF_COLLECTION, MATCHING_HISTORY_COLLECTION, USERS_COLLECTION, WORKERS_COLLECTION } from "@/lib/collectionNames";
import { mergeHandoverStaff, type HandoverStaff } from "@/lib/handoverStaff";
import { getCounselingTargetIdsForDate } from "@/lib/counselingAssignmentHistory";
import { formatVoucherTier } from "@/lib/userVoucher";
import { printDocument } from "@/lib/printDocument";

const escapeHtml = (value: unknown): string => String(value ?? "—")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#039;");

const uniquePeople = (names: string[] = [], phones: string[] = []) => Array.from(
  new Map(names.map((name, index) => [
    name + "|" + (phones[index] || ""),
    { name, phone: phones[index] || "" },
  ])).values(),
);

const USER_COUNSELING_CATEGORIES = ["일반상담", "민원", "매칭관련", "서비스변경", "계약관련", "기타"];
const WORKER_COUNSELING_CATEGORIES = ["특이사항", "업무지시", "서비스중단 고민", "기타", "서비스 중단", "모니터링", "고충처리", "교육실시", "갈등조율 요청"];

const Counseling = () => {
  const { data: records, add: addRecord, update: updateRecord } = useCollection<CounselingRecord>("counseling");
  const { data: users } = useCollection<ServiceUser>(USERS_COLLECTION);
  const { data: workers } = useCollection<Worker>(WORKERS_COLLECTION);
  const { data: staffRaw, loading: staffLoading, error: staffError } = useCollection<HandoverStaff>(HANDOVER_STAFF_COLLECTION);
  const { data: matchingHistoryRaw, loading: matchingHistoryLoading, error: matchingHistoryError } = useCollection<MatchingHistoryRecord>(MATCHING_HISTORY_COLLECTION);
  const { user } = useAuth();
  const [loggedInCounselorName, setLoggedInCounselorName] = useState("");
  const [form, setForm] = useState({ targetType: "이용자" as "이용자" | "활동지원사", targetId: "", targetName: "", counselorName: "", date: new Date().toISOString().slice(0, 10), title: "", content: "", result: "", category: "일반상담", isPastRecord: false });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [isTargetLocked, setIsTargetLocked] = useState(false);
  const [terminationOpen, setTerminationOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filterTarget, setFilterTarget] = useState<string>("all");
  const [targetSearch, setTargetSearch] = useState("");

  // Quick Counseling Candidate Selection States
  const [candidateTab, setCandidateTab] = useState<"이용자" | "활동지원사">("이용자");
  const [candidateSearch, setCandidateSearch] = useState("");
  const [missingCounselorEditId, setMissingCounselorEditId] = useState("");
  const [missingCounselorValue, setMissingCounselorValue] = useState("");
  const [savingCounselorRecord, setSavingCounselorRecord] = useState(false);
  const matchingHistory = useMemo(() => matchingHistoryRaw || [], [matchingHistoryRaw]);
  const staff = useMemo(() => mergeHandoverStaff(staffRaw || []).filter((person) => person.active), [staffRaw]);
  const counselorOptions = useMemo(() => {
    if (!form.counselorName.trim() || staff.some((person) => person.name === form.counselorName)) return staff;
    return [...staff, { id: `legacy-${form.counselorName}`, name: form.counselorName, role: "기록된 상담자", active: true }];
  }, [form.counselorName, staff]);
  const categories = form.targetType === "활동지원사" ? WORKER_COUNSELING_CATEGORIES : USER_COUNSELING_CATEGORIES;
  const availableCategories = categories.includes(form.category) ? categories : [form.category, ...categories];
  const defaultCounselorName = staff.some((person) => person.name === loggedInCounselorName) ? loggedInCounselorName : "";
  const datedTargetIds = useMemo(() => matchingHistoryLoading || matchingHistoryError
    ? { userIds: [], workerIds: [] }
    : getCounselingTargetIdsForDate(
      form.date,
      (users || []).filter((person): person is ServiceUser & { id: string } => Boolean(person.id)),
      (workers || []).filter((person): person is Worker & { id: string } => Boolean(person.id)),
      matchingHistory,
    ),
  [form.date, matchingHistory, matchingHistoryError, matchingHistoryLoading, users, workers]);
  const eligibleTargetIds = form.isPastRecord
    ? (form.targetType === "이용자" ? users : workers).map((target) => target.id).filter((id): id is string => Boolean(id))
    : form.targetType === "이용자" ? datedTargetIds.userIds : datedTargetIds.workerIds;

  // Termination form
  const [termForm, setTermForm] = useState({
    userId: "", date: new Date().toISOString().slice(0, 10),
    reasons: [] as string[], reasonDetail: "",
    approverDandang: "", approverCenterJang: "",
  });
  const printRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user) {
      setLoggedInCounselorName("");
      return;
    }
    let active = true;
    void user.getIdTokenResult().then((token) => {
      const claims = token.claims;
      const name = [claims.staffName, claims.name, claims.displayName, user.displayName]
        .find((candidate): candidate is string => typeof candidate === "string" && Boolean(candidate.trim()))?.trim() || "";
      if (!active) return;
      setLoggedInCounselorName(name);
    }).catch(() => {
      if (!active) return;
      const name = user.displayName?.trim() || "";
      setLoggedInCounselorName(name);
    });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (staffLoading || !loggedInCounselorName) return;
    setForm((current) => current.counselorName.trim() ? current : {
      ...current,
      counselorName: staff.some((person) => person.name === loggedInCounselorName) ? loggedInCounselorName : "",
    });
  }, [loggedInCounselorName, staff, staffLoading]);

  useEffect(() => {
    if (form.isPastRecord || matchingHistoryLoading || matchingHistoryError || !form.targetId || eligibleTargetIds.includes(form.targetId)) return;
    setForm((current) => current.targetId === form.targetId ? { ...current, targetId: "", targetName: "" } : current);
    setIsTargetLocked(false);
    setTargetSearch("");
    toast({ title: "상담일에 담당 이력이 없습니다", description: "날짜에 맞는 이용자 또는 활동지원사를 다시 선택해주세요." });
  }, [eligibleTargetIds, form.date, form.targetId, matchingHistoryError, matchingHistoryLoading]);

  const targets = form.targetType === "이용자" ? users : workers;

  const handleSaveRecord = async () => {
    const counselorName = form.counselorName.trim();
    if (!counselorName || !counselorOptions.some((person) => person.name === counselorName)) {
      toast({ title: "상담직원을 선택해주세요", description: "현재 전담인력 명단에서 상담직원을 선택해야 합니다.", variant: "destructive" });
      return;
    }
    if (staffLoading || staffError) {
      toast({ title: "상담직원 명단을 확인할 수 없습니다", description: "명단을 불러온 뒤 다시 저장해주세요.", variant: "destructive" });
      return;
    }
    if (!form.isPastRecord && (matchingHistoryLoading || matchingHistoryError)) {
      toast({ title: "매칭 이력을 확인할 수 없습니다", description: "이력을 불러온 뒤 상담일과 대상을 확인해주세요.", variant: "destructive" });
      return;
    }
    if (!form.isPastRecord && !eligibleTargetIds.includes(form.targetId)) {
      toast({ title: "상담일 기준 담당 대상을 선택해주세요", description: "입력한 날짜에 매칭되어 있던 대상자만 선택할 수 있습니다.", variant: "destructive" });
      return;
    }
    if (!form.targetId || !form.content) {
      toast({ title: "대상자와 상담내용을 입력해주세요", variant: "destructive" });
      return;
    }
    const payload = { ...form, counselorName };
    if (editingRecordId) await updateRecord(editingRecordId, payload);
    else await addRecord(payload as any);
    toast({ title: editingRecordId ? "상담기록 수정 완료" : "상담기록 저장 완료" });
    setEditingRecordId(null);
    setForm((f) => ({ ...f, targetId: "", targetName: "", counselorName: defaultCounselorName, title: "", content: "", result: "" }));
    setDialogOpen(false);
  };

  const saveMissingCounselor = async (recordId: string) => {
    const counselorName = missingCounselorValue.trim();
    if (!counselorName || !staff.some((person) => person.name === counselorName)) {
      toast({ title: "상담직원을 선택해주세요", description: "현재 전담인력 명단에서 선택해주세요.", variant: "destructive" });
      return;
    }
    setSavingCounselorRecord(true);
    try {
      await updateRecord(recordId, { counselorName });
      setMissingCounselorEditId("");
      setMissingCounselorValue("");
      toast({ title: "상담자 이름을 수정했습니다" });
    } catch (error) {
      toast({ title: "상담자 이름을 저장하지 못했습니다", description: error instanceof Error ? error.message : "다시 시도해주세요.", variant: "destructive" });
    } finally {
      setSavingCounselorRecord(false);
    }
  };

  const handleSelectTarget = (id: string) => {
    const target = targets.find((t) => t.id === id);
    setForm((f) => ({ ...f, targetId: id, targetName: target?.name || "" }));
  };

  const handleOpenQuickCounsel = (type: "이용자" | "활동지원사", id: string) => {
    const targetList = type === "이용자" ? users : workers;
    const target = targetList.find((t) => t.id === id);
    setForm({
      targetType: type,
      targetId: id,
      targetName: target?.name || "",
      counselorName: defaultCounselorName,
      date: new Date().toISOString().slice(0, 10),
      title: "",
      content: "",
      result: "",
      category: type === "활동지원사" ? WORKER_COUNSELING_CATEGORIES[0] : USER_COUNSELING_CATEGORIES[0],
      isPastRecord: false
    });
    setEditingRecordId(null);
    setIsTargetLocked(true);
    setTargetSearch(target?.name || "");
    setDialogOpen(true);
  };

  const handleOpenNewCounsel = () => {
    setForm({
      targetType: "이용자",
      targetId: "",
      targetName: "",
      counselorName: defaultCounselorName,
      date: new Date().toISOString().slice(0, 10),
      title: "",
      content: "",
      result: "",
      category: USER_COUNSELING_CATEGORIES[0],
      isPastRecord: false
    });
    setEditingRecordId(null);
    setIsTargetLocked(false);
    setTargetSearch("");
    setDialogOpen(true);
  };

  const handleOpenEditCounsel = (record: CounselingRecord) => {
    setForm({
      targetType: record.targetType,
      targetId: record.targetId,
      targetName: record.targetName,
      counselorName: record.counselorName || loggedInCounselorName,
      date: record.date,
      title: record.title || "",
      content: record.content || "",
      result: record.result || "",
      category: record.category || "일반상담",
      isPastRecord: record.isPastRecord === true,
    });
    setEditingRecordId(record.id || null);
    setIsTargetLocked(false);
    setTargetSearch(record.targetName || "");
    setDialogOpen(true);
  };

  const handleTerminationSelectUser = (id: string) => {
    setTermForm((f) => ({ ...f, userId: id }));
  };

  const toggleReason = (reason: string) => {
    setTermForm((f) => ({
      ...f,
      reasons: f.reasons.includes(reason) ? f.reasons.filter((r) => r !== reason) : [...f.reasons, reason],
    }));
  };

  const handlePrint = () => {
    if (!printRef.current) return;
    printDocument({
      title: "종결승인서",
      bodyHtml: `<main class="termination-form-print">${printRef.current.innerHTML}</main>`,
      css: `@page { size: A4 portrait; margin: 25mm 12mm 12mm; }
        html, body { width: 186mm; margin: 0; padding: 0; }
        *, *::before, *::after { box-sizing: border-box; }
        body { font-family: 'Malgun Gothic', sans-serif; color: #000; font-size: 10pt; line-height: 1.45; }
        table { border-collapse: collapse; }
        .termination-form-print { width: 100%; min-height: 258mm; display: flex; flex-direction: column; }
        img { display: block; margin: 0 auto; }`,
    });
  };

  const handlePrintRecord = (r: CounselingRecord) => {
    const target = r.targetType === "이용자"
      ? users.find((u) => u.id === r.targetId)
      : workers.find((w) => w.id === r.targetId);
    const user = r.targetType === "이용자" ? target as ServiceUser | undefined : undefined;
    const worker = r.targetType === "활동지원사" ? target as Worker | undefined : undefined;
    const linkedPeople = r.targetType === "이용자"
      ? uniquePeople(user?.assignedHelperNames, user?.assignedHelperPhones)
      : uniquePeople(worker?.assignedUserNames, worker?.assignedUserPhones);
    const linkedTitle = r.targetType === "이용자" ? "연결된 활동지원사" : "연결된 이용자";
    const linkedInfo = linkedPeople.length
      ? linkedPeople.map((person) => escapeHtml(person.name) + (person.phone ? ` (${escapeHtml(person.phone)})` : "")).join("<br>")
      : "연결된 대상자 없음";
    const profileRows = r.targetType === "이용자"
      ? `
        <tr><th>이름</th><td>${escapeHtml(user?.name || r.targetName)}</td><th>대상자구분</th><td>이용자</td></tr>
        <tr><th>생년월일</th><td>${escapeHtml(user?.birthDate || "-")}</td><th>성별</th><td>${escapeHtml(user?.gender || "-")}</td></tr>
        <tr><th>휴대전화번호</th><td>${escapeHtml(user?.phone || "-")}</td><th>자택전화번호</th><td>-</td></tr>
        <tr><th>주소</th><td colspan="3">${escapeHtml(user?.address || "-")}</td></tr>
        <tr><th>장애유형</th><td colspan="3">${escapeHtml(user?.disabilityType || "-")}</td></tr>
        <tr><th>활동지원등급</th><td colspan="3">${escapeHtml(user ? formatVoucherTier(user) : "-")}</td></tr>
      `
      : `
        <tr><th>이름</th><td>${escapeHtml(worker?.name || r.targetName)}</td><th>대상자구분</th><td>활동지원사</td></tr>
        <tr><th>나이</th><td>${escapeHtml(worker?.age ? `${worker.age}세` : "-")}</td><th>성별</th><td>${escapeHtml(worker?.gender || "-")}</td></tr>
        <tr><th>휴대전화번호</th><td>${escapeHtml(worker?.phone || "-")}</td><th>활동지역</th><td>${escapeHtml(worker?.preferredArea || worker?.residenceArea || "-")}</td></tr>
        <tr><th>주소</th><td colspan="3">${escapeHtml(worker?.address || "-")}</td></tr>
        <tr><th>경력</th><td colspan="3">${escapeHtml(worker?.experience || "-")}</td></tr>
      `;

    printDocument({
      title: "상담일지",
      css: `
        @page { size: A4 portrait; margin: 12mm 10mm; }
        html, body { width: 190mm; margin: 0; padding: 0; }
        *, *::before, *::after { box-sizing: border-box; }
        body { font-family: 'Malgun Gothic', sans-serif; line-height: 1.35; color: #000; font-size: 9pt; }
        .sheet { width: 190mm; margin: 0 auto; }
        .title { text-align: center; font-size: 20px; font-weight: 700; margin: 0 0 10mm; }
        .info-table { width: 100%; border-collapse: collapse; table-layout: fixed; margin-bottom: 5mm; break-inside: avoid; page-break-inside: avoid; }
        .info-table th, .info-table td { border: 1px solid #000; padding: 2.2mm 2.5mm; text-align: left; vertical-align: middle; }
        .info-table th { width: 17%; text-align: center; font-weight: 700; }
        .linked { border: 1px solid #000; padding: 3mm; min-height: 19mm; margin-bottom: 5mm; break-inside: avoid; page-break-inside: avoid; }
        .section-table td { white-space: pre-wrap; overflow-wrap: anywhere; vertical-align: middle; }
        .content-box { border: 1px solid #000; padding: 3mm; min-height: 50mm; white-space: pre-wrap; overflow-wrap: anywhere; break-inside: avoid; page-break-inside: avoid; }
        .result-box { min-height: 24mm; }
        .footer { margin-top: 7mm; text-align: center; }
      `,
      bodyHtml: `
        <main class="sheet">
          <h1 class="title">상담일지</h1>
          <table class="info-table">${profileRows}</table>
          <div class="linked"><strong>＊ ${linkedTitle}</strong><br><br>${linkedInfo}</div>
          <table class="info-table section-table">
            <tr><th>작성자</th><td colspan="3">${escapeHtml(r.counselorName || "-")}</td></tr>
            <tr><th>상담분류</th><td>${escapeHtml(r.category)}</td><th>상담방법</th><td>유선</td></tr>
            <tr><th>시작일시</th><td>${escapeHtml(r.date)}</td><th>종료일시</th><td>${escapeHtml(r.date)}</td></tr>
            <tr><th>제목</th><td colspan="3">${escapeHtml(r.title || "-")}</td></tr>
            <tr><th>상담내용</th><td colspan="3" class="content-box">${escapeHtml(r.content)}</td></tr>
            <tr><th>상담결과</th><td colspan="3" class="content-box result-box">${escapeHtml(r.result || "")}</td></tr>
          </table>
          <div class="footer"><img src="${dongbaekLogo}" alt="동백" style="height: 42px;" /></div>
        </main>
      `,
    });
  };
  const selectedTermUser = users.find((u) => u.id === termForm.userId);
  const sameNameUsers = termForm.userId ? users.filter((u) => u.name === selectedTermUser?.name) : [];

  const filtered = records.filter((r) => {
    const matchSearch = !search || r.targetName.includes(search) || r.title?.includes(search) || r.content.includes(search) || r.result?.includes(search);
    const matchTarget = filterTarget === "all" || r.targetType === filterTarget;
    return matchSearch && matchTarget;
  }).sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  // Filter candidate lists based on candidateSearch
  const candidateTargetIds = candidateTab === "이용자" ? datedTargetIds.userIds : datedTargetIds.workerIds;
  const filteredCandidates = (candidateTab === "이용자" ? users : workers).filter((c) =>
    !!c.id && candidateTargetIds.includes(c.id) && (
      c.name.toLowerCase().includes(candidateSearch.toLowerCase()) ||
      (c.phone && c.phone.includes(candidateSearch))
    )
  );

  const targetOptions = useMemo(() => (form.targetType === "이용자" ? users : workers)
    .filter((target) => {
      if (!target.id || !eligibleTargetIds.includes(target.id)) return false;
      const query = targetSearch.trim().toLowerCase();
      return !query || target.name.toLowerCase().includes(query) || String(target.phone || "").includes(query);
    }), [eligibleTargetIds, form.targetType, targetSearch, users, workers]);
  return (
    <div>
      <PendingHandwritingMemos targetName={(type, id) => (type === "이용자" ? users : workers).find(person => person.id === id)?.name || "상담 대상"} />
      <div className="flex items-center justify-between mb-6">
        <h1 className="page-header mb-0">상담기록</h1>
        <div className="flex gap-2">
          <Dialog open={terminationOpen} onOpenChange={setTerminationOpen}>
            <DialogTrigger asChild><Button variant="outline">📄 종결승인서</Button></DialogTrigger>
            <DialogContent className="max-w-3xl w-[95vw] max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle>종결승인서 작성</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label>종결자 (이용자 선택)</Label>
                    <SearchableNameSelect label="종결자 이용자" value={termForm.userId} onValueChange={handleTerminationSelectUser} options={(users || []).filter((u) => !!u?.id).map((u) => ({ id: u.id!, name: u.name || "이름없음", detail: [u.gender, u.phone || "연락처 없음", u.disabilityType].filter(Boolean).join(" · ") }))} />
                    {sameNameUsers.length > 1 && <p className="text-xs text-destructive mt-1">⚠ 동명이인 {sameNameUsers.length}명 - 연락처로 구분해주세요</p>}
                  </div>
                  <div><Label>종결일시</Label><Input type="date" value={termForm.date} onChange={(e) => setTermForm((f) => ({ ...f, date: e.target.value }))} /></div>
                </div>
                <div>
                  <Label>종결 사유 (복수 선택 가능)</Label>
                  <div className="grid grid-cols-3 gap-2 mt-2">
                    {TERMINATION_REASONS.map((r) => (
                      <label key={r} className="flex items-center gap-2 text-sm">
                        <Checkbox checked={termForm.reasons.includes(r)} onCheckedChange={() => toggleReason(r)} />{r}
                      </label>
                    ))}
                  </div>
                </div>
                <div><Label>종결 사유 상세</Label><Textarea value={termForm.reasonDetail} onChange={(e) => setTermForm((f) => ({ ...f, reasonDetail: e.target.value }))} placeholder="상세 사유를 입력하세요..." /><SpellCheckButton value={termForm.reasonDetail} onApply={(reasonDetail) => setTermForm((f) => ({ ...f, reasonDetail }))} /></div>
                <div className="grid grid-cols-2 gap-4">
                  <div><Label>담당 결재자</Label><Input value={termForm.approverDandang} onChange={(e) => setTermForm((f) => ({ ...f, approverDandang: e.target.value }))} /></div>
                  <div><Label>센터장 결재자</Label><Input value={termForm.approverCenterJang} onChange={(e) => setTermForm((f) => ({ ...f, approverCenterJang: e.target.value }))} /></div>
                </div>

                {/* Print Preview */}
                <div ref={printRef} className="termination-form-print border p-6 bg-card text-sm overflow-x-auto">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", marginBottom: "20px" }}>
                    <h2 style={{ fontSize: "18px", fontWeight: "bold", textAlign: "center", flex: 1, letterSpacing: "1px", margin: "0 8mm" }}>종 결 승 인 서</h2>
                    <table style={{ width: "auto", borderCollapse: "collapse" }}>
                      <tr>
                        <td style={{ border: "1px solid #333", padding: "4px 8px", textAlign: "center", fontSize: "11px" }}>담당</td>
                        <td style={{ border: "1px solid #333", padding: "4px 8px", textAlign: "center", fontSize: "11px" }}>센터장</td>
                      </tr>
                      <tr>
                        <td style={{ border: "1px solid #333", padding: "8px 12px", textAlign: "center", minWidth: "40px" }}>{termForm.approverDandang}</td>
                        <td style={{ border: "1px solid #333", padding: "8px 12px", textAlign: "center", minWidth: "40px" }}>{termForm.approverCenterJang}</td>
                      </tr>
                    </table>
                  </div>

                  <p style={{ marginBottom: "12px", lineHeight: "1.5", textAlign: "center" }}>
                    부천의료복지사회적협동조합 장애인활동지원센터에서 복지서비스를 제공받았던 수혜자를 아래와 같은 사유로 종결하고자 합니다. 검토 후 재가바랍니다.
                  </p>

                  <p style={{ marginBottom: "10px" }}>○ 사업명 : ☑ 장애인활동지원사업</p>
                  <p style={{ marginBottom: "10px" }}>
                    ○ 종결자 : {selectedTermUser?.name || "___"} {selectedTermUser ? `(${selectedTermUser.gender}, ${selectedTermUser.phone})` : ""}
                    <br />&nbsp;&nbsp;&nbsp;{selectedTermUser?.address || ""}
                  </p>
                  <p style={{ marginBottom: "10px" }}>○ 종결 일시 및 사유 : {termForm.date}</p>
                  <div style={{ marginLeft: "20px", marginBottom: "10px" }}>
                    {TERMINATION_REASONS.map((r) => (
                      <span key={r} style={{ marginRight: "12px" }}>
                        {termForm.reasons.includes(r) ? "☑" : "☐"} {r}
                      </span>
                    ))}
                  </div>
                  {termForm.reasonDetail && <p style={{ marginLeft: "20px", marginBottom: "20px" }}>상세: {termForm.reasonDetail}</p>}

                  <p style={{ textAlign: "center", marginTop: "auto", marginBottom: "8px", fontWeight: "bold" }}>
                    결재일 {termForm.date.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$1년 $2월 $3일")}
                  </p>

                  <div style={{ textAlign: "center", marginTop: "4px" }}>
                    <img src={dongbaekLogo} alt="동백" style={{ display: "block", height: "40px", margin: "0 auto" }} />
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setTerminationOpen(false)}>닫기</Button>
                  <Button onClick={handlePrint}>🖨 인쇄</Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>

          <Button onClick={handleOpenNewCounsel}>+ 상담기록 작성</Button>

          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogContent className="max-w-2xl w-[95vw] max-h-[90vh] overflow-y-auto" onPointerDownOutside={(event) => event.preventDefault()}>
              <DialogHeader><DialogTitle>{editingRecordId ? "상담기록 수정" : "상담기록 작성"}</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>대상 유형</Label>
                  {isTargetLocked ? <p className="rounded-md bg-muted px-3 py-2 text-sm font-medium">{form.targetType}</p> : <div className="flex gap-2">
                    {(["이용자", "활동지원사"] as const).map((type) => <Button key={type} type="button" variant={form.targetType === type ? "default" : "outline"} aria-pressed={form.targetType === type} onClick={() => {
                      setForm((current) => ({ ...current, targetType: type, targetId: "", targetName: "", category: type === "활동지원사" ? WORKER_COUNSELING_CATEGORIES[0] : USER_COUNSELING_CATEGORIES[0] }));
                      setTargetSearch("");
                    }}>{type}</Button>)}
                  </div>}
                  <Label htmlFor="counseling-target-search">{form.targetType} 선택</Label>
                  <p className="text-xs text-muted-foreground">{form.isPastRecord ? "지난 상담기록 작성이 켜져 있어 모든 대상자를 선택할 수 있습니다." : `상담일 ${form.date} 기준 담당 이력이 있는 대상자만 선택할 수 있습니다.`}</p>
                  {isTargetLocked ? <Input value={form.targetName} disabled /> : <>
                    <Input id="counseling-target-search" value={targetSearch} onChange={(event) => setTargetSearch(event.target.value)} placeholder="이름 또는 연락처 검색" />
                    <div role="listbox" aria-label={`${form.targetType} 선택 목록`} className="grid max-h-48 grid-cols-1 gap-1 overflow-y-auto rounded-md border p-1 sm:grid-cols-2">
                      {targetOptions.filter((target) => !!target.id).map((target) => <Button key={target.id} type="button" variant={form.targetId === target.id ? "secondary" : "ghost"} role="option" aria-selected={form.targetId === target.id} className="h-auto min-h-10 justify-between whitespace-normal px-3 py-2 text-left" onClick={() => {
                        handleSelectTarget(target.id!);
                        setTargetSearch(target.name || "");
                      }}>
                        <span className="font-medium">{target.name || "이름 미등록"}</span>
                        <span className="ml-2 text-xs text-muted-foreground">{target.phone || "연락처 없음"}</span>
                      </Button>)}
                      {targetOptions.length === 0 && <p className="col-span-full px-3 py-5 text-center text-sm text-muted-foreground">{matchingHistoryLoading ? "매칭 이력을 불러오는 중입니다..." : matchingHistoryError ? "매칭 이력을 불러오지 못했습니다." : eligibleTargetIds.length ? "검색된 대상자가 없습니다." : `상담일 ${form.date}에 담당 관계가 확인되는 ${form.targetType}가 없습니다.`}</p>}
                    </div>
                  </>}
                </div>
                {form.targetId && form.targetType === "이용자" && (() => {
                  const u = users.find((u) => u?.id === form.targetId);
                  if (!u) return null;
                  const matchedWorkers = (u.assignedHelperNames || []).map((name, i) => ({ name, phone: u.assignedHelperPhones?.[i] }));
                  return (
                    <div className="space-y-2">
                      <div className="bg-muted rounded p-3 text-xs grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        <span className="font-bold sm:col-span-2 text-primary border-b pb-1 mb-1">이용자 정보</span>
                        <span>이름: {u?.name || "—"} ({u?.gender || "-"})</span><span>연락처: {u?.phone || "—"}</span>
                        <span>바우처: {u ? formatVoucherTier(u) : "—"}</span><span>장애유형: {u?.disabilityType || "—"}</span>
                        <span className="sm:col-span-2">주소: {u?.address || "—"}</span>
                        <span>서비스시작일: {u?.serviceStartDate || "—"}</span>
                        <span className="sm:col-span-2">보호자: {u?.guardianName || "—"} ({u?.guardianRelation || "-"}) {u?.guardianPhone || ""}</span>
                      </div>
                      {matchedWorkers.length > 0 && (
                        <div className="bg-blue-50/50 border border-blue-100 rounded p-3 text-xs">
                          <span className="font-bold text-blue-700 block mb-1">🔗 배정된 활동지원사</span>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {matchedWorkers.map((mw, i) => (
                              <span key={i}>{mw.name} ({mw.phone || "연락처 없음"})</span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
                {form.targetId && form.targetType === "활동지원사" && (() => {
                  const w = workers.find((w) => w?.id === form.targetId);
                  if (!w) return null;
                  const matchedUsers = (w.assignedUserNames || []).map((name, i) => ({ name, phone: w.assignedUserPhones?.[i] }));
                  return (
                    <div className="space-y-2">
                      <div className="bg-muted rounded p-3 text-xs grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        <span className="font-bold sm:col-span-2 text-primary border-b pb-1 mb-1">활동지원사 정보</span>
                        <span>이름: {w?.name || "—"} ({w?.gender || "-"})</span><span>연락처: {w?.phone || "—"}</span>
                        <span>경력: {w?.experience || "—"}</span><span>희망지역: {w?.preferredArea || "—"}</span>
                        <span className="sm:col-span-2">주소: {w?.address || "—"}</span>
                      </div>
                      {matchedUsers.length > 0 && (
                        <div className="bg-blue-50/50 border border-blue-100 rounded p-3 text-xs">
                          <span className="font-bold text-blue-700 block mb-1">🔗 담당 이용자</span>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {matchedUsers.map((mu, i) => (
                              <span key={i}>{mu.name} ({mu.phone || "연락처 없음"})</span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
                <div className="space-y-2 no-print">
                  {form.targetId ? (
                    <CounselingHandwritingEntry key={`${form.targetType}:${form.targetId}`} targetType={form.targetType} targetId={form.targetId} targetName={form.targetName} />
                  ) : (
                    <Button variant="outline" className="min-h-11 whitespace-normal" disabled>✏️ 손글씨 메모</Button>
                  )}
                  <p className="text-sm text-muted-foreground">{form.targetId ? "상담 중 사용하는 임시 자료입니다. 필요한 내용은 정식 상담내용으로 옮겨주세요." : "상담 대상을 선택한 후 손글씨 메모를 사용할 수 있습니다."}</p>
                </div>
                <div><Label>상담일</Label><Input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} /></div>
                <div className="rounded-md border border-amber-300 bg-amber-50/60 p-3">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <Checkbox checked={form.isPastRecord} onCheckedChange={(checked) => setForm((current) => ({ ...current, isPastRecord: checked === true, targetId: "", targetName: "" }))} />
                    지난 상담기록 작성
                  </label>
                  <p className="mt-1 text-xs text-muted-foreground">체크하면 퇴사·계약해지 여부와 상담일의 담당 이력 기간에 관계없이 대상을 선택해 과거 상담기록을 작성할 수 있습니다.</p>
                </div>
                <div><Label htmlFor="counseling-title">제목</Label><Input id="counseling-title" value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="상담 제목을 입력하세요" /></div>
                <div><Label htmlFor="counselor-name">상담직원 <span className="text-destructive">*</span></Label>
                  <Select value={form.counselorName || "none"} onValueChange={(name) => setForm((current) => ({ ...current, counselorName: name === "none" ? "" : name }))} disabled={staffLoading || Boolean(staffError)}>
                    <SelectTrigger id="counselor-name" aria-label="상담직원 선택"><SelectValue placeholder={staffLoading ? "명단 불러오는 중" : "상담직원 선택"} /></SelectTrigger>
                    <SelectContent><SelectItem value="none">상담직원 선택</SelectItem>{counselorOptions.map((person) => <SelectItem key={person.id} value={person.name}>{person.role} {person.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <p className="mt-1 text-xs text-muted-foreground">등록된 전담인력 중 선택하며, 로그인 계정 이름이 명단에 있으면 기본 선택됩니다.</p>
                  {staffError && <p className="text-xs text-destructive">상담직원 명단을 불러오지 못했습니다. 연결 상태를 확인해 주세요.</p>}
                </div>
                <div><Label>분류</Label>
                  <Select value={form.category} onValueChange={(v) => setForm((f) => ({ ...f, category: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {availableCategories.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div><Label>상담 내용</Label><Textarea rows={3} value={form.content} onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))} placeholder="상담 내용을 입력하세요..." /><SpellCheckButton value={form.content} onApply={(content) => setForm((f) => ({ ...f, content }))} /></div>
                <div><Label>상담 결과</Label><Textarea rows={3} value={form.result} onChange={(e) => setForm((f) => ({ ...f, result: e.target.value }))} placeholder="상담 결과를 입력하세요..." /><SpellCheckButton value={form.result} onApply={(result) => setForm((f) => ({ ...f, result }))} /></div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setDialogOpen(false)}>닫기 (작성 내용 유지)</Button>
                  <Button onClick={handleSaveRecord}>{editingRecordId ? "수정 저장" : "저장"}</Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Panel: Target Selection for Quick Entry */}
        <div className="space-y-4">
          <h2 className="text-base font-semibold">대상자 빠른 작성</h2>
          <Tabs value={candidateTab} onValueChange={(v: any) => setCandidateTab(v)} className="w-full">
            <TabsList className="w-full grid grid-cols-2">
              <TabsTrigger value="이용자">이용자 ({users.length})</TabsTrigger>
              <TabsTrigger value="활동지원사">활동지원사 ({workers.length})</TabsTrigger>
            </TabsList>
          </Tabs>
          <Input 
            placeholder="이름 또는 연락처 검색..." 
            value={candidateSearch} 
            onChange={(e) => setCandidateSearch(e.target.value)} 
            className="w-full"
          />
          <div className="h-[250px] lg:h-[550px] overflow-y-auto border rounded-md divide-y bg-card">
            {filteredCandidates.length === 0 ? (
              <p className="p-4 text-center text-sm text-muted-foreground">검색된 대상자가 없습니다.</p>
            ) : (
              filteredCandidates.map((c) => (
                <div key={c.id} className="p-3 hover:bg-muted/30 transition-colors flex items-center justify-between gap-2">
                  <div className="flex flex-col gap-0.5">
                    <span className="font-bold text-sm text-foreground">{c.name} ({c.gender})</span>
                    <span className="text-[11px] text-muted-foreground">{c.phone || "연락처 없음"}</span>
                  </div>
                  <Button 
                    size="sm" 
                    variant="outline" 
                    onClick={() => handleOpenQuickCounsel(candidateTab, c.id)}
                    className="h-8 text-xs shrink-0"
                  >
                    📝 작성
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right Panel: Counseling Records History */}
        <div className="lg:col-span-2 space-y-4">
          <h2 className="text-base font-semibold">상담 기록 내역 ({filtered.length}건)</h2>
          <div className="flex flex-col sm:flex-row gap-3">
            <Input className="w-full sm:max-w-xs" placeholder="이름 또는 내용 검색..." value={search} onChange={(e) => setSearch(e.target.value)} />
            <Select value={filterTarget} onValueChange={setFilterTarget}>
              <SelectTrigger className="w-full sm:w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">전체 대상</SelectItem>
                <SelectItem value="이용자">이용자만</SelectItem>
                <SelectItem value="활동지원사">활동지원사만</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-3 max-h-[300px] lg:max-h-[600px] overflow-y-auto pr-1">
            {filtered.length === 0 ? (
              <Card><CardContent className="p-8 text-center text-muted-foreground">검색 또는 조건에 부합하는 상담기록이 없습니다.</CardContent></Card>
            ) : (
              filtered.map((r) => (
                <Card key={r.id} className="card-hover">
                  <CardContent className="p-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant={r.targetType === "이용자" ? "default" : "secondary"} className="text-[10px]">{r.targetType}</Badge>
                        <span className="font-semibold text-sm">{r.targetName}</span>
                        <Badge variant="outline" className="text-[10px]">{r.category}</Badge>
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-6 w-6 text-muted-foreground hover:text-primary"
                          onClick={() => handlePrintRecord(r)}
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-primary" aria-label="상담일지 수정" onClick={() => handleOpenEditCounsel(r)}>
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-muted-foreground">{r.date} · {r.counselorName || "상담자 미입력"}</span>
                    {!r.counselorName?.trim() && missingCounselorEditId !== r.id && <Button type="button" variant="outline" size="sm" onClick={() => { setMissingCounselorEditId(r.id); setMissingCounselorValue(defaultCounselorName); }}>상담자 입력</Button>}
                      </div>
                    </div>
                    {r.title?.trim() && <p className="mb-2 font-medium text-sm">{r.title}</p>}
                    {!r.counselorName?.trim() && missingCounselorEditId === r.id && <div className="mb-3 flex flex-wrap items-end gap-2"><div className="min-w-48 flex-1"><Label htmlFor={`missing-counselor-${r.id}`}>상담직원 *</Label><Select value={missingCounselorValue || "none"} onValueChange={(value) => setMissingCounselorValue(value === "none" ? "" : value)} disabled={staffLoading || Boolean(staffError)}><SelectTrigger id={`missing-counselor-${r.id}`} aria-label="상담직원 선택"><SelectValue placeholder="상담직원 선택" /></SelectTrigger><SelectContent><SelectItem value="none">상담직원 선택</SelectItem>{staff.map((person) => <SelectItem key={person.id} value={person.name}>{person.role} {person.name}</SelectItem>)}</SelectContent></Select></div><Button type="button" disabled={savingCounselorRecord || !missingCounselorValue.trim() || staffLoading || Boolean(staffError)} onClick={() => void saveMissingCounselor(r.id)}>{savingCounselorRecord ? "저장 중..." : "수정 저장"}</Button><Button type="button" variant="outline" disabled={savingCounselorRecord} onClick={() => { setMissingCounselorEditId(""); setMissingCounselorValue(""); }}>취소</Button></div>}
                    <p className="text-xs md:text-sm text-foreground whitespace-pre-wrap leading-relaxed">{r.content}</p>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Counseling;
