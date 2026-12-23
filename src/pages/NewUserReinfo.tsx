import { useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { Printer } from "lucide-react";
import { useCollection } from "@/hooks/useFirestore";
import { USERS_COLLECTION, WORKERS_COLLECTION } from "@/lib/collectionNames";
import type { ServiceUser, Worker } from "@/types";
import { getReinfoUserFields } from "@/lib/newUserReinfo";
import { SearchableNameSelect } from "@/components/SearchableNameSelect";
import { NewUserReinfoSheet, type ReinfoFields } from "@/components/NewUserReinfoSheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function localToday() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
const initial = (): ReinfoFields => ({ name: "", birthDate: "", gender: "", address: "", guardianName: "", guardianRelation: "", serviceStartDate: "", workerName: "", date: localToday(), time: "", staffName: "", method: "", psychiatricExam: "", medication: "" });

export default function NewUserReinfo() {
  const { data: usersRaw, loading: usersLoading, error: usersError } = useCollection<ServiceUser>(USERS_COLLECTION);
  const { data: workersRaw, loading: workersLoading, error: workersError } = useCollection<Worker>(WORKERS_COLLECTION);
  const users = usersRaw || [];
  const workers = workersRaw || [];
  const [userId, setUserId] = useState("");
  const [draft, setDraft] = useState<ReinfoFields>(initial);
  const [overrides, setOverrides] = useState<Partial<ReinfoFields>>({});
  const [printing, setPrinting] = useState(false);
  if (usersLoading || workersLoading) return <p className="py-12 text-center text-muted-foreground">이용자 정보를 불러오는 중...</p>;
  if (usersError || workersError) return <p role="alert" className="py-8 text-destructive">이용자 정보를 불러오지 못했습니다. {usersError || workersError}</p>;
  const selected = users.find((user) => user.id === userId);
  const fields: ReinfoFields = { ...draft, ...(selected ? getReinfoUserFields(selected, workers) : {}), ...overrides };
  const update = (key: keyof ReinfoFields, value: string) => setOverrides((current) => ({ ...current, [key]: value }));
  const print = async () => {
    if (!selected) return;
    await document.fonts.ready;
    flushSync(() => setPrinting(true));
    try {
      const images = [...document.querySelectorAll<HTMLImageElement>(".reinfo-print-root img")];
      await Promise.all(images.map((image) => image.decode().catch(() => undefined)));
      window.print();
    } finally { setPrinting(false); }
  };
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="page-header mb-0">신규이용자 재안내 확인서</h1><Button disabled={!selected || printing} onClick={() => void print()}><Printer className="mr-2 h-4 w-4" />A4 인쇄</Button></div>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div className="space-y-2"><Label>이용자 선택</Label><SearchableNameSelect label="이용자 선택" value={userId} options={users.map((user) => ({ id: user.id, name: user.name, detail: user.phone, keywords: user.address }))} onValueChange={(id) => { setUserId(id); setOverrides({}); setDraft(initial()); }} /></div>
      <div className="space-y-2"><Label htmlFor="reinfo-date">재안내 시행일</Label><Input id="reinfo-date" type="date" value={fields.date} onChange={(e) => update("date", e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="reinfo-time">재안내 시간</Label><Input id="reinfo-time" type="time" value={fields.time} onChange={(e) => update("time", e.target.value)} /></div>
    </div>
    {selected && <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {([ ["birthDate", "생년월일", "date"], ["gender", "성별", "text"], ["address", "주소", "text"], ["guardianName", "보호자 성명", "text"], ["guardianRelation", "보호자와의 관계", "text"], ["serviceStartDate", "최초 서비스 제공일", "date"], ["workerName", "활동지원사 성명", "text"], ["staffName", "안내자(전담관리인력)", "text"] ] as const).map(([key, label, type]) => <div className="space-y-2" key={key}><Label htmlFor={`reinfo-${key}`}>{label}</Label><Input id={`reinfo-${key}`} type={type} value={fields[key]} onChange={(e) => update(key, e.target.value)} /></div>)}
        {([ ["method", "재안내 방법", ["방문", "내방", "수집"]], ["psychiatricExam", "정신질환 진단", ["유", "무"]], ["medication", "정신과 약물 복용", ["유", "무"]] ] as const).map(([key, label, options]) => <div className="space-y-2" key={key}><Label>{label}</Label><Select value={fields[key] || "blank"} onValueChange={(value) => update(key, value === "blank" ? "" : value)}><SelectTrigger aria-label={label}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="blank">미선택</SelectItem>{options.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>)}
      </div>
      <div className="reinfo-preview border border-border"><NewUserReinfoSheet fields={fields} /></div>
    </>}
    {printing && createPortal(<div className="reinfo-print-root"><NewUserReinfoSheet fields={fields} /></div>, document.body)}
  </div>;
}
