import { useMutation, useQuery } from "@tanstack/react-query";
import { CloudUpload, ExternalLink, FolderOpen, HardDrive, LoaderCircle, Pencil, X } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { shopeeItemId, type DriveFolder, type DriveStatus } from "@shared/contract";
import { api, type ProductDetail } from "../api";
import { when } from "./Scans";
import { Callout, toast } from "./ui";

type UploadBody = { parentId: string; folderName: string; itemId: string };
/** Buyers videos have no variants: they pass their own upload call, job step and whether a render exists. */
type Custom = { upload?: (body: UploadBody) => Promise<unknown>; step?: string; ready?: boolean };

export function Drive({ product, upload, step = "drive", ready }: { product: ProductDetail } & Custom) {
  const { data: status } = useQuery({ queryKey: ["drive"], queryFn: api.drive });
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState(0);
  const uploading = product.jobs.some((j) => j.step === step && (j.status === "queued" || j.status === "running"));
  const rendered = ready ?? product.variants.some((v) => v.video);

  return (
    <section className="card p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <HardDrive size={18} className="text-emerald-500" /> Google Drive
        </h2>
        {status?.connected && (
          <button
            className="btn btn-primary"
            disabled={!rendered || uploading}
            title={rendered ? undefined : "Render xong ít nhất một video để đưa lên"}
            onClick={() => {
              setForm((n) => n + 1);
              dialog.current?.showModal();
            }}
          >
            {uploading ? <LoaderCircle size={15} className="animate-spin" /> : <CloudUpload size={15} />}
            {uploading ? "Đang tải lên" : "Đưa lên Drive"}
          </button>
        )}
      </div>

      {status && !status.connected && (
        <p className="mb-3 text-[13px] text-fg-2">
          {status.reconnect ? "Kết nối Drive cần cấp lại quyền." : "Chưa kết nối Google Drive."}{" "}
          <Link to="/settings" className="font-semibold text-brand-600 dark:text-brand-300">
            Mở Cài đặt
          </Link>
        </p>
      )}

      {product.uploads.length === 0 ? (
        <p className="text-[13px] text-fg-muted">Chưa đưa lên lần nào. Không bắt buộc: bạn vẫn có thể tự kéo file lên Drive.</p>
      ) : (
        <ul className="divide-y divide-line">
          {product.uploads.map((u) => {
            const at = when(u.finishedAt ?? u.createdAt);
            const sent = u.files.filter((f) => !f.skipped).length;
            const live = product.jobs.some((j) => j.id === u.jobId && (j.status === "running" || j.status === "queued"));
            return (
              <li key={u.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-[13px] first:pt-0 last:pb-0">
                <FolderOpen size={16} className="shrink-0 text-amber-500" />
                <a className="inline-flex items-center gap-1 font-semibold hover:underline" href={u.folder.url} target="_blank" rel="noreferrer">
                  {u.folder.name} <ExternalLink size={12} className="text-fg-muted" />
                </a>
                <span className="text-fg-muted">
                  trong{" "}
                  <a className="hover:underline" href={u.parent.url} target="_blank" rel="noreferrer">
                    {u.parent.name}
                  </a>
                </span>
                <span className="ml-auto text-xs text-fg-muted">
                  {live ? "Đang tải lên" : u.finishedAt ? `${sent} file tải lên${u.files.length > sent ? `, ${u.files.length - sent} giống hệt bỏ qua` : ""}` : "Dừng giữa chừng"} · {at.at}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <dialog
        ref={dialog}
        className="m-auto w-[min(36rem,calc(100%-2rem))] rounded-card border border-line bg-surface p-0 text-fg shadow-card backdrop:bg-black/50 backdrop:backdrop-blur-sm"
      >
        {status?.connected && <UploadForm key={form} product={product} status={status} upload={upload} onClose={() => dialog.current?.close()} />}
      </dialog>
    </section>
  );
}

function UploadForm({ product, status, onClose, upload }: { product: ProductDetail; status: DriveStatus; onClose: () => void; upload?: Custom["upload"] }) {
  const last = product.uploads[0];
  const [parent, setParent] = useState<DriveFolder | null>(status.parent ?? last?.parent ?? null);
  const [link, setLink] = useState("");
  const [editing, setEditing] = useState(!parent);
  const [itemId, setItemId] = useState(shopeeItemId(product.shopeeUrl) ?? last?.itemId ?? "");
  const suggest = (id: string) => [id, product.name ?? product.id].filter(Boolean).join(" - ");
  // Re-uploading into the same parent reuses the earlier folder, so nothing gets split across two names.
  const [folderName, setFolderName] = useState(last && last.parent.id === parent?.id && last.folder.name.includes(itemId) ? last.folder.name : suggest(itemId));
  const [touched, setTouched] = useState(false);

  const check = useMutation({
    mutationFn: () => api.driveFolder(link),
    onSuccess: (folder) => {
      setParent(folder);
      setEditing(false);
      setLink("");
    },
  });
  const submit = useMutation({
    mutationFn: () => (upload ?? ((body: UploadBody) => api.uploadToDrive(product.id, body)))({ parentId: parent!.id, folderName: folderName.trim(), itemId: itemId.trim() }),
    onSuccess: () => {
      onClose();
      toast("Đang tải lên Drive. Theo dõi ở góc phải dưới.");
    },
  });
  const problem = !parent
    ? "Chọn thư mục cha"
    : !/^\d+$/.test(itemId.trim())
      ? "ID sản phẩm Shopee chỉ gồm chữ số"
      : !folderName.trim().includes(itemId.trim())
        ? "Tên thư mục phải chứa ID sản phẩm Shopee"
        : null;

  return (
    <form
      className="space-y-5 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!problem) submit.mutate();
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold">Đưa lên Google Drive</h3>
          <p className="text-xs text-fg-muted">Video đã render, ảnh cover và nhac-ban-quyen.txt</p>
        </div>
        <button type="button" className="btn size-8 p-0" aria-label="Đóng" onClick={onClose}>
          <X size={15} />
        </button>
      </div>

      <div>
        <p className="label">Thư mục cha</p>
        {editing ? (
          <div className="space-y-2">
            <div className="flex gap-2">
              <input
                className="input"
                autoFocus
                aria-label="Link thư mục cha"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (link.trim()) check.mutate();
                  }
                }}
                placeholder="Dán link thư mục Drive"
              />
              <button type="button" className="btn shrink-0" disabled={!link.trim() || check.isPending} onClick={() => check.mutate()}>
                {check.isPending && <LoaderCircle size={15} className="animate-spin" />}
                Kiểm tra
              </button>
              {parent && (
                <button type="button" className="btn shrink-0" onClick={() => setEditing(false)}>
                  Huỷ
                </button>
              )}
            </div>
            {check.error && <Callout kind="error">{check.error.message}</Callout>}
          </div>
        ) : (
          parent && (
            <div className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-[13px]">
              <FolderOpen size={16} className="shrink-0 text-amber-500" />
              <a className="min-w-0 truncate font-semibold hover:underline" href={parent.url} target="_blank" rel="noreferrer">
                {parent.name}
              </a>
              {parent.id !== status.parent?.id && <span className="shrink-0 text-xs text-fg-muted">(khác mặc định)</span>}
              <button type="button" className="btn ml-auto h-7 shrink-0 px-2 text-xs" onClick={() => setEditing(true)}>
                <Pencil size={12} /> Sửa
              </button>
            </div>
          )
        )}
      </div>

      <label className="block">
        <span className="label">ID sản phẩm Shopee</span>
        <input
          className="input font-mono"
          inputMode="numeric"
          value={itemId}
          onChange={(e) => {
            setItemId(e.target.value);
            if (!touched) setFolderName(suggest(e.target.value.trim()));
          }}
          placeholder="Số cuối trong link shopee.vn/product/<shop>/<id>"
        />
      </label>

      <label className="block">
        <span className="label">Tên thư mục</span>
        <input
          className="input"
          value={folderName}
          onChange={(e) => {
            setFolderName(e.target.value);
            setTouched(true);
          }}
        />
        <span className="mt-1 block text-xs text-fg-muted">Trong thư mục cha đã có thư mục trùng tên thì đẩy vào đó, chưa có thì tạo mới. File giống hệt sẽ bỏ qua, file khác nội dung thì ghi đè (Drive giữ bản cũ trong lịch sử phiên bản).</span>
      </label>

      {submit.error && <Callout kind="error">{submit.error.message}</Callout>}
      <div className="flex items-center justify-end gap-3">
        {problem && <span className="text-xs text-fg-muted">{problem}</span>}
        <button className="btn btn-primary" disabled={!!problem || editing || submit.isPending}>
          {submit.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <CloudUpload size={15} />}
          Đưa lên
        </button>
      </div>
    </form>
  );
}
