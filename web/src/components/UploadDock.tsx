import { useQuery } from "@tanstack/react-query";
import { ChevronDown, CircleCheck, CloudUpload, ExternalLink, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../api";

const STORE = "uploadDock.dismissed";

function loadDismissed(): number[] {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "[]") as number[];
  } catch {
    return [];
  }
}

/** Floating panel for Drive uploads, on every page, so the user can leave the product page while files go up. */
export function UploadDock() {
  const { data = [] } = useQuery({ queryKey: ["drive-activity"], queryFn: api.driveActivity });
  const [dismissed, setDismissed] = useState(loadDismissed);
  const [open, setOpen] = useState(true);
  const items = data.filter((a) => !dismissed.includes(a.jobId));
  if (items.length === 0) return null;

  const active = items.filter((a) => a.status === "queued" || a.status === "running");
  const close = () => {
    // Uploads still going stay; the server drops finished ones after 30 minutes, so the list never grows.
    const next = [...dismissed.filter((id) => data.some((a) => a.jobId === id)), ...items.filter((a) => !active.includes(a)).map((a) => a.jobId)];
    setDismissed(next);
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      // Private window: dismissals just last until reload.
    }
  };

  return (
    <div className="animate-slide-up overflow-hidden rounded-card border border-line bg-surface shadow-card">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <CloudUpload size={16} className="text-emerald-500" />
        <p className="flex-1 text-[13px] font-semibold">{active.length ? `Đang tải lên Drive (${active.length})` : "Tải lên Drive"}</p>
        <button className="btn size-7 p-0" aria-label={open ? "Thu gọn" : "Mở rộng"} onClick={() => setOpen(!open)}>
          <ChevronDown size={14} className={`transition-transform ${open ? "" : "rotate-180"}`} />
        </button>
        {active.length < items.length && (
          <button className="btn size-7 p-0" aria-label="Ẩn mục đã xong" title="Ẩn mục đã xong" onClick={close}>
            <X size={14} />
          </button>
        )}
      </div>
      {open && (
        <ul className="max-h-80 divide-y divide-line overflow-y-auto">
          {items.map((a) => {
            const done = a.status === "done";
            const running = a.status === "running";
            const failed = !done && !running && a.status !== "queued";
            return (
              <li key={a.jobId} className="space-y-1.5 px-4 py-3 text-xs">
                <div className="flex items-center gap-2">
                  {done ? (
                    <CircleCheck size={14} className="shrink-0 text-emerald-500" />
                  ) : failed ? (
                    <TriangleAlert size={14} className="shrink-0 text-rose-500" />
                  ) : (
                    <LoaderCircle size={14} className="shrink-0 animate-spin text-blue-500" />
                  )}
                  <Link to={`/products/${a.productId}`} className="min-w-0 flex-1 truncate font-semibold hover:underline">
                    {a.folderName}
                  </Link>
                  {running && a.progress !== null && <span className="font-mono tabular-nums text-fg-2">{a.progress}%</span>}
                </div>
                {running && (
                  <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                    {a.progress === null ? (
                      <div className="h-full w-2/5 animate-indeterminate bg-blue-500" />
                    ) : (
                      <div className="h-full rounded-full bg-blue-500 transition-[width] duration-500" style={{ width: `${a.progress}%` }} />
                    )}
                  </div>
                )}
                <p className="truncate text-fg-muted">
                  {done ? (
                    a.folderUrl && (
                      <a className="inline-flex items-center gap-1 font-semibold text-brand-600 dark:text-brand-300" href={a.folderUrl} target="_blank" rel="noreferrer">
                        Xong · Mở thư mục <ExternalLink size={11} />
                      </a>
                    )
                  ) : failed ? (
                    <span className="text-rose-600 dark:text-rose-400" title={a.error ?? undefined}>
                      {a.status === "cancelled" ? "Đã huỷ" : (a.error ?? "Bị dừng")}
                    </span>
                  ) : running ? (
                    (a.detail ?? "Đang chuẩn bị")
                  ) : (
                    "Đang chờ tới lượt"
                  )}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
