import { useMutation, useQuery } from "@tanstack/react-query";
import { ExternalLink, FolderOpen, HardDrive, LoaderCircle, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { api } from "../api";
import { Callout, ErrorState, PageHeader, toast } from "../components/ui";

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
