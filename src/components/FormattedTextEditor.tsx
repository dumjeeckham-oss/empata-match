import { useEffect, useRef } from "react";
import { Bold } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const ALLOWED_TAGS = new Set(["B", "STRONG", "I", "EM", "U", "BR", "P", "DIV", "SPAN", "FONT"]);

export function sanitizeFormattedHtml(value: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(value, "text/html");
  const cleanNode = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent || "";
    if (!(node instanceof HTMLElement)) return Array.from(node.childNodes).map(cleanNode).join("");
    const tag = node.tagName;
    const children = Array.from(node.childNodes).map(cleanNode).join("");
    if (!ALLOWED_TAGS.has(tag)) return children;
    if (tag === "BR") return "<br>";
    if (tag === "FONT" || tag === "SPAN") {
      const color = tag === "FONT" ? node.getAttribute("color") : (node as HTMLElement).style.color;
      const normalized = color?.trim().match(/^#[\da-f]{3}(?:[\da-f]{3})?$/i)?.[0];
      return normalized ? `<span style="color:${normalized}">${children}</span>` : children;
    }
    const outputTag = tag === "STRONG" ? "strong" : tag === "B" ? "b" : tag === "EM" ? "em" : tag === "I" ? "i" : tag.toLowerCase();
    return `<${outputTag}>${children}</${outputTag}>`;
  };
  return Array.from(doc.body.childNodes).map(cleanNode).join("");
}

type Props = {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
};

export function FormattedTextEditor({ value, onChange, label, placeholder }: Props) {
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRange = useRef<Range | null>(null);
  const latestValue = useRef(value);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const safe = sanitizeFormattedHtml(value);
    if (safe !== latestValue.current || editor.innerHTML !== safe) editor.innerHTML = safe;
    latestValue.current = safe;
  }, [value]);

  const rememberSelection = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (editor && selection?.rangeCount && editor.contains(selection.anchorNode)) savedRange.current = selection.getRangeAt(0).cloneRange();
  };

  const restoreSelectedText = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    const range = savedRange.current;
    if (!editor || !selection || !range || range.collapsed) return false;
    const anchor = range.commonAncestorContainer;
    if (anchor !== editor && !editor.contains(anchor)) return false;
    editor.focus();
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  };

  const commit = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const safe = sanitizeFormattedHtml(editor.innerHTML);
    latestValue.current = safe;
    onChange(safe);
    rememberSelection();
  };

  const applyBold = () => {
    if (!restoreSelectedText()) return;
    document.execCommand("bold");
    commit();
  };

  const applyColor = (color: string) => {
    if (!editorRef.current || !restoreSelectedText()) return;
    document.execCommand("foreColor", false, color);
    commit();
  };

  const pastePlainText = (event: React.ClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();
    const text = event.clipboardData.getData("text").replace(/\r\n?/g, "\n").replace(/["“”]/g, "");
    const selection = window.getSelection();
    if (!selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const fragment = document.createDocumentFragment();
    const lines = text.split("\n");
    lines.forEach((line, index) => {
      if (index) fragment.appendChild(document.createElement("br"));
      fragment.appendChild(document.createTextNode(line));
    });
    const last = fragment.lastChild;
    range.insertNode(fragment);
    if (last) {
      range.setStartAfter(last);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    commit();
  };

  return <div className="space-y-1.5">
    <div className="flex items-center gap-2 rounded-t-md border border-b-0 bg-muted/40 px-2 py-1" aria-label={`${label} 서식 도구`}>
      <Button type="button" variant="outline" size="sm" aria-label="선택 글자 굵게" title="선택 글자 굵게" onMouseDown={(event) => event.preventDefault()} onClick={applyBold}><Bold className="h-4 w-4" /></Button>
      <label className="flex items-center gap-2 text-xs text-muted-foreground">선택 글자 색상<Input type="color" aria-label="선택 글자 색상" className="h-8 w-10 cursor-pointer p-1" defaultValue="#d71920" onMouseDown={rememberSelection} onChange={(event) => applyColor(event.target.value)} /></label>
      <span className="text-xs text-muted-foreground">글자를 선택한 뒤 서식을 지정하세요.</span>
    </div>
    <div ref={editorRef} role="textbox" aria-label={label} aria-multiline="true" contentEditable suppressContentEditableWarning onInput={commit} onKeyUp={rememberSelection} onMouseUp={rememberSelection} onBlur={rememberSelection} onPaste={pastePlainText} data-placeholder={placeholder} className="min-h-24 w-full rounded-b-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring empty:before:pointer-events-none empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)] [&_p]:my-0" />
  </div>;
}
