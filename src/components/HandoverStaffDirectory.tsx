import { useState } from "react";
import { collection, doc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { HANDOVER_STAFF_COLLECTION } from "@/lib/collectionNames";
import type { HandoverStaff } from "@/lib/handoverStaff";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";

export function HandoverStaffDirectory({ people }: { people: HandoverStaff[] }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("전담인력");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    const clean = name.trim();
    if (!clean || busy) return;
    if (people.some((person) => person.name.trim() === clean) && !window.confirm("같은 이름의 전담인력이 있습니다. 다른 사람을 추가하시겠습니까?")) return;
    setBusy(true);
    try {
      const ref = doc(collection(db, HANDOVER_STAFF_COLLECTION));
      await setDoc(ref, { name: clean, role, active: true });
      setName(""); toast({ title: "전담인력을 추가했습니다" });
    } catch (error) { toast({ title: "명단을 저장하지 못했습니다", description: error instanceof Error ? error.message : "다시 시도해주세요.", variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const toggle = async (person: HandoverStaff) => {
    setBusy(true);
    try { await setDoc(doc(db, HANDOVER_STAFF_COLLECTION, person.id), { name: person.name, role: person.role, active: !person.active }, { merge: true }); }
    catch (error) { toast({ title: "명단을 저장하지 못했습니다", description: error instanceof Error ? error.message : "다시 시도해주세요.", variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return <details className="rounded-md border bg-muted/20 p-3"><summary className="cursor-pointer text-sm font-semibold">전담인력 명단 관리</summary><div className="mt-3 space-y-2">
    <p className="text-xs text-muted-foreground">퇴사자는 비활성화하고 새 직원은 추가합니다. 이전 문서의 이름은 그대로 보존됩니다.</p>
    {people.map((person) => <div key={person.id} className="flex items-center justify-between gap-2 text-sm"><span>{person.role} {person.name} {people.filter((item) => item.name === person.name).length > 1 ? `(${person.id.slice(-4)})` : ""} {person.active ? "" : "(비활성)"}</span><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void toggle(person)}>{person.active ? "비활성화" : "다시 사용"}</Button></div>)}
    <div className="flex flex-wrap items-center gap-2"><select aria-label="직책" className="h-10 rounded-md border bg-background px-2 text-sm" value={role} onChange={(e) => setRole(e.target.value)}><option>전담인력</option><option>센터장</option></select><Input className="max-w-48" aria-label="전담인력 이름" placeholder="이름" value={name} onChange={(e) => setName(e.target.value)} /><Button type="button" size="sm" disabled={busy || !name.trim()} onClick={() => void add()}>추가</Button></div>
  </div></details>;
}
