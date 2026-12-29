import { createRoot } from "react-dom/client";
import "./index.css";
import { initializeEventFormAppCheck } from "@/lib/appCheck";

const root = createRoot(document.getElementById("root")!);

void import("./App.tsx")
  .then(({ default: App }) => {
    initializeEventFormAppCheck();
    root.render(<App />);
  })
  .catch((error: unknown) => {
    console.error("앱 초기화 실패:", error);
    const message = error instanceof Error ? error.message : "알 수 없는 초기화 오류";
    root.render(
      <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: "24px", background: "#f5f7f6" }}>
        <section style={{ maxWidth: "560px", width: "100%", padding: "24px", border: "1px solid #e7a3a3", borderRadius: "12px", background: "#fff5f5", color: "#7f1d1d" }}>
          <h1 style={{ margin: "0 0 12px", fontSize: "20px" }}>관리자 앱을 시작하지 못했습니다</h1>
          <p style={{ margin: "0 0 16px", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{message}</p>
          <button type="button" onClick={() => window.location.reload()} style={{ padding: "10px 14px", borderRadius: "8px", border: "1px solid #b91c1c", background: "#fff", color: "#7f1d1d", cursor: "pointer" }}>
            다시 시도
          </button>
        </section>
      </main>,
    );
  });

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js");
  });
}
