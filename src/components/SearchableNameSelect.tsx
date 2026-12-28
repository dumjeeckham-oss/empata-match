import { useEffect, useId, useRef, useState } from "react";
import { Input } from "@/components/ui/input";

export type NameOption = { id: string; name: string; detail?: string; keywords?: string };
export function SearchableNameSelect({ value, onValueChange, options, label, placeholder = "이름 또는 연락처를 입력하세요", disabled = false }: { value: string; onValueChange: (id: string) => void; options: NameOption[]; label: string; placeholder?: string; disabled?: boolean }) {
  const selected = options.find((option) => option.id === value);
  const [text, setText] = useState(selected?.name || "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const editing = useRef(false);
  const listId = useId();
  useEffect(() => {
    if (value) { setText(selected?.name || ""); editing.current = false; }
    else if (!editing.current) setText("");
  }, [value, selected?.name]);
  const needle = text.trim().toLocaleLowerCase();
  const digits = needle.replace(/\D/g, "");
  const numeric = digits.length > 0 && !/[가-힣a-z]/i.test(needle);
  const filtered = options.filter((option) => {
    const haystack = `${option.name} ${option.detail || ""} ${option.keywords || ""}`.toLocaleLowerCase();
    return !needle || haystack.includes(needle) || (numeric && haystack.replace(/\D/g, "").includes(digits));
  });
  const choose = (option: NameOption) => { editing.current = false; setText(option.name); setOpen(false); setActive(-1); onValueChange(option.id); };
  return <div className="relative">
    <Input role="combobox" aria-label={label} aria-autocomplete="list" aria-expanded={open} aria-controls={listId} aria-activedescendant={active >= 0 && filtered[active] ? `${listId}-${active}` : undefined} autoComplete="off" disabled={disabled} placeholder={placeholder} value={text} onFocus={() => setOpen(true)} onChange={(event) => { editing.current = true; setText(event.target.value); setOpen(true); setActive(-1); if (value) onValueChange(""); }} onBlur={() => { setOpen(false); setActive(-1); if (!value) { editing.current = false; setText(""); } }} onKeyDown={(event) => {
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); setActive((current) => Math.min(current + 1, filtered.length - 1)); }
      else if (event.key === "ArrowUp") { event.preventDefault(); setActive((current) => Math.max(current - 1, 0)); }
      else if (event.key === "Escape") { setOpen(false); setActive(-1); }
      else if (event.key === "Enter" && open && (active >= 0 || filtered.length === 1)) { event.preventDefault(); const option = filtered[active >= 0 ? active : 0]; if (option) choose(option); }
    }} />
    {open && <div id={listId} role="listbox" aria-label={`${label} 검색 결과`} className="absolute z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md">
      {filtered.length ? filtered.map((option, index) => <button type="button" role="option" aria-selected={option.id === value} id={`${listId}-${index}`} key={option.id} className={`block w-full rounded px-3 py-2 text-left text-sm hover:bg-muted ${index === active ? "bg-muted" : ""}`} onPointerDown={(event) => event.preventDefault()} onClick={() => choose(option)}><span className="font-medium">{option.name || "이름 미등록"}</span>{option.detail && <span className="ml-2 text-xs text-muted-foreground">{option.detail}</span>}</button>) : <p className="px-3 py-2 text-sm text-muted-foreground">검색 결과가 없습니다.</p>}
    </div>}
  </div>;
}
