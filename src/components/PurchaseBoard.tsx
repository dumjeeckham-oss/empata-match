import { useEffect, useRef, useState } from "react";
import { ShoppingCart } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { db, collection, addDoc, deleteDoc, doc, onSnapshot, Timestamp } from "@/lib/firebase";
import { WORK_PURCHASES_COLLECTION } from "@/lib/collectionNames";
import { purchasePayload, preparePurchasePhoto, purchaseLink, type PurchaseItem } from "@/lib/purchaseBoard";

export function PurchaseBoard() {
  const { user, role, loading: authLoading } = useAuth();
  const [items, setItems] = useState<PurchaseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [url, setUrl] = useState("");
  const [photo, setPhoto] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const allowed = Boolean(user && (role === "admin" || role === "social_worker"));
  useEffect(() => {
    setItems([]); setLoading(true); setError("");
    setPhoto(""); setName(""); setPurpose(""); setUrl("");
    if (!allowed) { setLoading(false); return; }
    return onSnapshot(collection(db, WORK_PURCHASES_COLLECTION), snapshot => {
      const values = snapshot.docs.map(entry => ({ ...entry.data(), id: entry.id } as PurchaseItem));
      setItems(values); setLoading(false);
    }, () => { setItems([]); setError("구매 목록을 불러오지 못했습니다. 연결과 로그인 권한을 확인해주세요."); setLoading(false); });
  }, [allowed, user?.uid]);
  if (authLoading || !allowed) return null;
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(""); setNotice("");
    try {
      const payload = purchasePayload(name, purpose, url, photo);
      setBusy(true);
      await addDoc(collection(db, WORK_PURCHASES_COLLECTION), { ...payload, createdAt: Timestamp.now() });
      setName(""); setPurpose(""); setUrl(""); setPhoto("");
      if (fileInput.current) fileInput.current.value = "";
      setNotice("구매할 제품을 등록했습니다.");
    } catch (cause) { setError(cause instanceof Error && !('code' in cause) ? cause.message : "등록하지 못했습니다. 입력 내용은 유지됩니다. 다시 시도해주세요."); }
    finally { setBusy(false); }
  }
  async function selectPhoto(file?: File) {
    if (!file) return;
    setBusy(true); setError("");
    try { setPhoto(await preparePurchasePhoto(file)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "사진을 처리하지 못했습니다."); }
    finally { setBusy(false); if (fileInput.current) fileInput.current.value = ""; }
  }
  async function complete(item: PurchaseItem) {
    if (busy || !window.confirm(`“${item.name}” 구매를 완료했나요? 목록과 첨부 사진을 삭제합니다.`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await deleteDoc(doc(db, WORK_PURCHASES_COLLECTION, item.id));
      setItems(current => current.filter(value => value.id !== item.id));
      setNotice("구매 완료한 항목과 사진을 삭제했습니다.");
    } catch { setError("삭제하지 못했습니다. 항목은 유지됩니다. 다시 시도해주세요."); }
    finally { setBusy(false); }
  }
  return <Card className="min-w-0 overflow-hidden">
    <CardHeader><CardTitle className="flex flex-wrap items-center gap-2 text-lg"><ShoppingCart className="h-5 w-5" />필요 비품 구매 <span className="text-sm text-muted-foreground">{items.length}건</span></CardTitle><p className="text-sm text-muted-foreground">함께 필요한 비품을 적고, 구매를 완료하면 사진과 함께 지워주세요.</p></CardHeader>
    <CardContent className="space-y-4">
      {error && <p role="alert" className="break-words text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      <form onSubmit={event => void save(event)} className="space-y-3">
        <div><Label htmlFor="purchase-name">제품 이름 *</Label><Input id="purchase-name" required maxLength={100} value={name} disabled={busy} onChange={event => setName(event.target.value)} /></div>
        <div><Label htmlFor="purchase-url">참고 구매 링크</Label><Input id="purchase-url" type="url" placeholder="https://..." maxLength={2000} value={url} disabled={busy} onChange={event => setUrl(event.target.value)} /></div>
        <div><Label htmlFor="purchase-purpose">구매 목적 *</Label><Textarea id="purchase-purpose" required maxLength={2000} value={purpose} disabled={busy} onChange={event => setPurpose(event.target.value)} /></div>
        <div><Label htmlFor="purchase-photo">제품 사진 (선택)</Label><Input ref={fileInput} id="purchase-photo" type="file" accept="image/jpeg,image/png,image/webp" className="h-auto min-h-11 min-w-0 max-w-full" disabled={busy} onChange={event => void selectPhoto(event.target.files?.[0])} /><p className="mt-1 text-xs text-muted-foreground">JPG·PNG·WebP, 5MB 이하. 작은 사진으로 압축하여 저장합니다.</p></div>
        {photo && <div className="flex items-center gap-3"><img src={photo} alt="등록할 제품 사진" className="h-24 w-24 rounded object-contain" /><Button type="button" variant="outline" disabled={busy} onClick={() => setPhoto("")}>사진 제거</Button></div>}
        <Button type="submit" className="min-h-11" disabled={busy || loading}>{busy ? "처리 중…" : "구매 목록 추가"}</Button>
      </form>
      {loading ? <p role="status">구매 목록을 불러오는 중…</p> : !items.length ? <p className="py-4 text-sm text-muted-foreground">구매할 비품이 없습니다.</p> : <ul className="max-h-[36rem] space-y-3 overflow-y-auto">
        {items.map(item => {
          let link = "";
          try { link = purchaseLink(typeof item.url === "string" ? item.url : ""); } catch { /* 잘못된 레거시 링크는 표시하지 않는다. */ }
          const image = typeof item.photo === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(item.photo) && item.photo.length <= 350000 ? item.photo : "";
          return <li key={item.id} className="min-w-0 space-y-2 rounded-lg border p-3">
            <p className="break-all font-semibold">{typeof item.name === "string" ? item.name : "제품"}</p>
            <p className="whitespace-pre-wrap break-all text-sm">{typeof item.purpose === "string" ? item.purpose : ""}</p>
            {link && <a href={link} target="_blank" rel="noopener noreferrer" className="block min-h-11 break-all py-2 text-sm text-primary underline">구매 링크 열기 ↗</a>}
            {image && <img src={image} alt={`${item.name} 참고 사진`} loading="lazy" className="max-h-48 max-w-full rounded object-contain" />}
            <Button type="button" variant="outline" className="min-h-11 whitespace-normal" disabled={busy} onClick={() => void complete(item)}>구매 완료 · 목록과 사진 삭제</Button>
          </li>;
        })}
      </ul>}
    </CardContent>
  </Card>;
}
