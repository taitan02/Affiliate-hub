import { useMutation, useQuery } from "@tanstack/react-query";
import { DatabaseBackup, ExternalLink, FileSpreadsheet, FolderOpen, HardDrive, LoaderCircle, ShieldCheck, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { SheetSettings } from "@shared/contract";
import { api } from "../api";
import { Callout, ErrorState, PageHeader, Switch, toast } from "../components/ui";

export function Settings() {
  const { data: status, error, refetch } = useQuery({ queryKey: ["drive"], queryFn: api.drive });
  const [link, setLink] = useState("");
  const connect = useMutation({
    mutationFn: api.connectDrive,
    onSuccess: ({ url }) => window.open(url, "_blank"),
    onError: (err) => toast(err.message, "error"),
  });
  const disconnect = useMutation({ mutationFn: api.disconnectDrive, onSuccess: () => toast("Đã ngắt kết nối Google Drive.") });
  const save = useMutation({
    mutationFn: () => api.driveFolder(link, true),
    onSuccess: (folder) => {
      setLink("");
      toast(`Đã đặt "${folder.name}" làm thư mục cha.`);
    },
  });

  const sheet = useQuery({ queryKey: ["sheet"], queryFn: api.sheet });
  const rules = useQuery({ queryKey: ["claude-rules"], queryFn: api.claudeRules });
  const setRules = useMutation({ mutationFn: api.setClaudeRules, onError: (err) => toast(err.message, "error") });

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  return (
    <div className="space-y-6">
      <PageHeader title="Cài đặt" description="Kết nối dùng chung cho mọi sản phẩm." />

      <section className="card max-w-3xl p-6">
        <h2 className="mb-4 flex items-center gap-2 text-base font-bold">
          <HardDrive size={18} className="text-emerald-500" /> Google Drive
        </h2>
        {!status ? (
          <div className="skeleton h-24 rounded-xl" />
        ) : !status.configured ? (
          <Callout kind="info" title="Chưa cấu hình">
            Tạo OAuth client loại "Desktop app" ở Google Cloud Console (bật Google Drive API, thêm email của bạn vào Test users), điền{" "}
            <code>GOOGLE_CLIENT_ID</code> và <code>GOOGLE_CLIENT_SECRET</code> vào <code>.env</code> rồi khởi động lại app.
          </Callout>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-2 p-4">
              <div className="min-w-0 text-[13px]">
                {status.connected ? (
                  <p>
                    Đã kết nối bằng <b>{status.email}</b>
                  </p>
                ) : status.reconnect ? (
                  <p className="text-amber-700 dark:text-amber-300">Kết nối cũ ({status.email}) chỉ có quyền hẹp, không thấy thư mục người khác share. Kết nối lại để cấp quyền Drive.</p>
                ) : (
                  <p className="text-fg-2">Chưa kết nối.</p>
                )}
                <p className="mt-0.5 text-xs text-fg-muted">File tải lên đứng tên tài khoản này và tính vào dung lượng Drive của nó.</p>
              </div>
              {status.connected ? (
                <button className="btn" disabled={disconnect.isPending} onClick={() => disconnect.mutate()}>
                  Ngắt kết nối
                </button>
              ) : (
                <button className="btn btn-primary" disabled={connect.isPending} onClick={() => connect.mutate()}>
                  {connect.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <HardDrive size={15} />}
                  {status.reconnect ? "Kết nối lại" : "Kết nối Google Drive"}
                </button>
              )}
            </div>

            {status.connected && (
              <div>
                <p className="label">Thư mục cha mặc định</p>
                {status.parent ? (
                  <p className="mb-3 flex items-center gap-2 text-[13px]">
                    <FolderOpen size={16} className="text-amber-500" />
                    <b>{status.parent.name}</b>
                    <a className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-300" href={status.parent.url} target="_blank" rel="noreferrer">
                      Mở <ExternalLink size={12} />
                    </a>
                  </p>
                ) : (
                  <p className="mb-3 text-[13px] text-fg-2">Chưa chọn.</p>
                )}
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (link.trim()) save.mutate();
                  }}
                >
                  <input
                    className="input"
                    aria-label="Link thư mục Drive"
                    value={link}
                    onChange={(e) => setLink(e.target.value)}
                    placeholder="Dán link thư mục, ví dụ https://drive.google.com/drive/folders/…"
                  />
                  <button className="btn shrink-0" disabled={!link.trim() || save.isPending}>
                    {save.isPending && <LoaderCircle size={15} className="animate-spin" />}
                    {status.parent ? "Đổi" : "Lưu"}
                  </button>
                </form>
                {save.error && <div className="mt-2"><Callout kind="error">{save.error.message}</Callout></div>}
                <p className="mt-2 text-xs text-fg-muted">
                  Thư mục phải được share cho {status.email} với quyền Người chỉnh sửa. Mỗi lần đưa lên, app tạo (hoặc dùng lại nếu trùng tên) một thư mục con trong đây.
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      {status?.connected && sheet.data && <SheetSection saved={sheet.data.settings} />}

      <BackupSection />

      <section className="card max-w-3xl p-6">
        <h2 className="mb-1 flex items-center gap-2 text-base font-bold">
          <ShieldCheck size={18} className="text-violet-500" /> Quyền đã cho Claude
        </h2>
        <p className="mb-4 text-xs text-fg-muted">
          Những gì bạn bấm "Luôn cho phép" khi Claude xin quyền. Claude chạy nền dùng được mà không hỏi lại. Đọc file, ffmpeg/ffprobe và sửa file trong thư mục sản phẩm luôn được phép sẵn.
        </p>
        {!rules.data ? (
          <div className="skeleton h-12 rounded-xl" />
        ) : rules.data.length === 0 ? (
          <p className="text-[13px] text-fg-2">Chưa có.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {rules.data.map((rule) => (
              <li key={rule} className="flex items-center gap-3 px-4 py-2">
                <code className="min-w-0 flex-1 truncate font-mono text-xs" title={rule}>
                  {rule}
                </code>
                <button
                  className="btn size-7 p-0"
                  aria-label={`Bỏ quyền ${rule}`}
                  title="Bỏ quyền này"
                  disabled={setRules.isPending}
                  onClick={() => setRules.mutate(rules.data.filter((r) => r !== rule))}
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const AUTO_SCAN = [
  { minutes: 0, label: "Tắt, chỉ quét khi bấm" },
  { minutes: 15, label: "Mỗi 15 phút" },
  { minutes: 30, label: "Mỗi 30 phút" },
  { minutes: 60, label: "Mỗi giờ" },
  { minutes: 180, label: "Mỗi 3 giờ" },
];

// Mounted once the saved settings are known, so the form starts from them and SSE refetches never reset it.
function SheetSection({ saved }: { saved: SheetSettings | null }) {
  const [url, setUrl] = useState(saved?.url ?? "");
  const [folder, setFolder] = useState(saved?.folder ?? "~/Documents/shopee footage");
  const [autoScan, setAutoScan] = useState(saved?.autoScan ?? 0);
  const [autoDownload, setAutoDownload] = useState(saved?.autoDownload ?? true);
  const [writeBack, setWriteBack] = useState(saved?.writeBack ?? false);
  const section = useRef<HTMLElement>(null);
  // The Sheet page links to #sheet, but this section only mounts after its queries load, too late for the browser's own jump.
  useEffect(() => {
    if (location.hash === "#sheet") section.current?.scrollIntoView();
  }, []);
  const pick = useMutation({
    mutationFn: api.pickFolder,
    onSuccess: ({ path }) => path && setFolder(path),
  });
  const save = useMutation({
    mutationFn: () => api.saveSheetSettings({ url, folder, autoScan, autoDownload, writeBack }),
    onSuccess: () => toast("Đã lưu cài đặt sheet."),
  });

  return (
    <section ref={section} id="sheet" className="card max-w-3xl scroll-mt-24 p-6">
      <h2 className="mb-1 flex items-center gap-2 text-base font-bold">
        <FileSpreadsheet size={18} className="text-emerald-500" /> Google Sheet
      </h2>
      <p className="mb-4 text-xs text-fg-muted">
        Trang Từ Google Sheet đọc tab này: dòng có "Video status = Shot" là đã quay, chưa làm video. App đọc bằng tài khoản Google Drive ở trên và tìm cột theo tên tiêu đề (Itemid, Video status, Raw Video link…).
      </p>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <div>
          <label className="label" htmlFor="sheet-url">Link tab sheet</label>
          <input id="sheet-url" className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…/edit#gid=…" />
          {saved && (
            <p className="mt-1.5 text-xs text-fg-muted">
              Đang dùng: <b className="text-fg-2">{saved.title} › {saved.tab}</b>
            </p>
          )}
        </div>
        <div>
          <label className="label" htmlFor="sheet-folder">Thư mục lưu raw</label>
          <div className="flex gap-2">
            <input id="sheet-folder" className="input font-mono" value={folder} onChange={(e) => setFolder(e.target.value)} />
            <button type="button" className="btn shrink-0" disabled={pick.isPending} onClick={() => pick.mutate()}>
              <FolderOpen size={15} /> Chọn
            </button>
          </div>
          <p className="mt-1.5 text-xs text-fg-muted">Mỗi sản phẩm một thư mục "&lt;tên ngắn&gt; - &lt;Itemid&gt;". Thư mục đã có sẵn tên kết thúc bằng Itemid thì dùng lại.</p>
        </div>
        <div>
          <label className="label" htmlFor="sheet-auto">Tự quét</label>
          <select id="sheet-auto" className="input w-auto" value={autoScan} onChange={(e) => setAutoScan(Number(e.target.value))}>
            {AUTO_SCAN.map((o) => (
              <option key={o.minutes} value={o.minutes}>{o.label}</option>
            ))}
          </select>
        </div>
        <div className="space-y-3 rounded-xl bg-surface-2 p-4 text-[13px]">
          <div className="flex items-start gap-3">
            <Switch on={autoDownload} onChange={setAutoDownload} label="Tự tải raw sau khi quét" />
            <div>
              <p className="font-medium">Tự tải raw sau khi quét</p>
              <p className="text-xs text-fg-muted">Dòng Shot mới hoặc còn thiếu file được tải sẵn, bấm Làm video là phân tích ngay.</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Switch on={writeBack} onChange={setWriteBack} label="Ghi ngược Video status và link Drive lên sheet" />
            <div>
              <p className="font-medium">Ghi ngược Video status lên sheet</p>
              <p className="text-xs text-fg-muted">Bấm Làm video: Shot → Editing. Render xong: → Edited. Chỉ đổi khi ô vẫn đúng Itemid và chưa ở trạng thái sau. Sheet dùng chung với team, cần quyền chỉnh sửa.</p>
            </div>
          </div>
        </div>
        {save.error && <Callout kind="error">{save.error.message}</Callout>}
        <button className="btn btn-primary" disabled={!url.trim() || !folder.trim() || save.isPending}>
          {save.isPending && <LoaderCircle size={15} className="animate-spin" />}
          Lưu
        </button>
      </form>
    </section>
  );
}

const when = (at: number) => new Date(at).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });

function BackupSection() {
  const { data } = useQuery({ queryKey: ["backup"], queryFn: api.backup });
  const now = useMutation({
    mutationFn: api.backupNow,
    onSuccess: (s) => toast(s.last?.error ?? "Đã sao lưu dữ liệu app lên Google Drive.", s.last?.error ? "error" : undefined),
    onError: (err) => toast(err.message, "error"),
  });
  const busy = now.isPending || !!data?.running;
  return (
    <section className="card max-w-3xl p-6">
      <h2 className="mb-1 flex items-center gap-2 text-base font-bold">
        <DatabaseBackup size={18} className="text-sky-500" /> Sao lưu dữ liệu app
      </h2>
      <p className="mb-4 text-xs text-fg-muted">
        Mỗi ngày app chép <code>data/app.db</code> (sản phẩm, job, lịch sử đăng, cài đặt) vào <code>data/backups</code> trên iMac (giữ 7 bản) và lên Google Drive (giữ 30 bản).
        Footage và video không nằm trong bản này. Muốn khôi phục: dừng app, chép một bản về thành <code>data/app.db</code>, rồi bật lại.
      </p>
      {!data ? (
        <div className="skeleton h-12 rounded-xl" />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-2 p-4">
          <div className="min-w-0 text-[13px]">
            {data.last ? (
              <p>
                Lần cuối: <b>{when(data.last.at)}</b>
                {data.last.error && <span className="block text-amber-700 dark:text-amber-300">{data.last.error}</span>}
              </p>
            ) : (
              <p className="text-fg-2">Chưa sao lưu lần nào. Lần đầu chạy vài phút sau khi app bật.</p>
            )}
            {data.folder && (
              <a className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-300" href={data.folder.url} target="_blank" rel="noreferrer">
                {data.folder.name} <ExternalLink size={12} />
              </a>
            )}
          </div>
          <button className="btn shrink-0" disabled={busy} onClick={() => now.mutate()}>
            {busy ? <LoaderCircle size={15} className="animate-spin" /> : <DatabaseBackup size={15} />} Sao lưu ngay
          </button>
        </div>
      )}
    </section>
  );
}
