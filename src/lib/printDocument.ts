interface PrintDocumentOptions {
  title: string;
  bodyHtml: string;
  css: string;
  onFinish?: () => void;
}

// Print a separate document so application layout and print styles cannot add pages.
export function printDocument({ title, bodyHtml, css, onFinish }: PrintDocumentOptions) {
  const frame = document.createElement("iframe");
  frame.title = title;
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:100%;top:0;width:186mm;height:260mm;border:0;";
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    frame.remove();
    onFinish?.();
  };
  frame.onload = () => {
    const target = frame.contentWindow;
    if (!target) { finish(); return; }
    const images = Array.from(target.document.images);
    void Promise.all([
      target.document.fonts?.ready,
      ...images.map((image) => image.decode().catch(() => undefined)),
    ]).then(() => {
      if (finished) return;
      target.addEventListener("afterprint", finish, { once: true });
      target.focus();
      try { target.print(); } catch { finish(); }
    }).catch(finish);
  };
  const escapeAttribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const base = escapeAttribute(document.baseURI);
  frame.srcdoc = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${escapeAttribute(title)}</title><base href="${base}"><style>${css}</style></head><body>${bodyHtml}</body></html>`;
  document.body.appendChild(frame);
}
