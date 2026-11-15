import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, ExternalLink, FileSpreadsheet, FolderOpen, History, LoaderCircle, RefreshCw, RotateCcw, Settings as SettingsIcon, ShoppingBag, Wand2, X } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import type { SheetItem, SheetScan, SheetState } from "@shared/contract";
import { api } from "../api";
import { when } from "../components/Scans";
import { Badge, Callout, EmptyState, ErrorState, PageHeader, Segmented, toast, type Tone } from "../components/ui";

const STATE: Record<SheetState, { label: string; tone: Tone; pulse?: boolean }> = {
  new: { label: "Chưa tải", tone: "brand" },
  downloading: { label: "Đang tải", tone: "blue", pulse: true },
  ready: { label: "Sẵn sàng", tone: "emerald" },
  error: { label: "Lỗi", tone: "rose" },
  making: { label: "Đang làm", tone: "violet", pulse: true },
  choosing: { label: "Chờ chọn option", tone: "amber" },
  review: { label: "Chờ render", tone: "blue" },
  rendered: { label: "Đã render", tone: "emerald" },
  unshot: { label: "Chưa quay", tone: "slate" },
  outside: { label: "Làm ngoài app", tone: "slate" },
  skipped: { label: "Bỏ qua", tone: "slate" },
};

const TABS = [
  { key: "todo", label: "Cần làm", states: ["new", "downloading", "ready", "error"] },
  { key: "doing", label: "Đang làm", states: ["making", "choosing"] },
  { key: "review", label: "Chờ render", states: ["review"] },
  { key: "rendered", label: "Đã render", states: ["rendered"] },
  { key: "unshot", label: "Chưa quay", states: ["unshot"] },
  { key: "outside", label: "Làm ngoài app", states: ["outside"] },
  { key: "skipped", label: "Bỏ qua", states: ["skipped"] },
] as const satisfies { key: string; label: string; states: SheetState[] }[];
type TabKey = (typeof TABS)[number]["key"];

// Only rows the app can still start from are selectable; the rest already have a product or are not shot.
const STARTABLE: SheetState[] = ["new", "ready", "error"];
const COLUMNS = "xl:grid-cols-[28px_minmax(0,1fr)_130px_190px_auto]";
const mb = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`);

export function Sheet() {
  const { data, error, refetch } = useQuery({ queryKey: ["sheet"], queryFn: api.sheet });
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.key === params.get("tab")) ?? TABS[0];
  const [picked, setPicked] = useState<string[]>([]);
  const navigate = useNavigate();

  const scan = useMutation({ mutationFn: api.scanSheet, onError: (err) => toast(err.message, "error") });
  const download = useMutation({
    mutationFn: api.downloadSheetItems,
    onSuccess: ({ queued }) => {
      setPicked([]);
      toast(queued ? `Đã xếp ${queued} thư mục vào hàng tải.` : "Không có dòng nào cần tải.");
    },
    onError: (err) => toast(err.message, "error"),
  });
  const make = useMutation({
    mutationFn: api.makeSheetVideos,
    onSuccess: ({ made, errors }) => {
      setPicked([]);
      for (const e of errors) toast(`${e.itemId}: ${e.error}`, "error");
      const [only] = made;
      if (only && made.length === 1) navigate(`/runs/${only.runId}`);
      else if (made.length) toast(`Đã bắt đầu ${made.length} video. Mỗi video tải xong raw mới phân tích.`);
    },
    onError: (err) => toast(err.message, "error"),
  });
  const skip = useMutation({ mutationFn: ({ itemId, skipped }: { itemId: string; skipped: boolean }) => api.skipSheetItem(itemId, skipped) });
  const cancel = useMutation({ mutationFn: api.cancel });

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <div className="skeleton h-96 rounded-card" />;

  const { settings, items, scans } = data;
  const header = (
    <PageHeader
      title="Từ Google Sheet"
      description={settings ? `${settings.title} › ${settings.tab}. Dòng "Video status = Shot" là đã quay, chưa làm video.` : "Lấy danh sách sản phẩm đã quay từ sheet của team, tự tải raw về máy."}
      actions={
        settings && (
          <>
            <a className="btn" href={`https://docs.google.com/spreadsheets/d/${settings.spreadsheetId}/edit#gid=${settings.gid}`} target="_blank" rel="noreferrer">
              <FileSpreadsheet size={15} /> Mở sheet
            </a>
            <Link className="btn size-9.5 p-0" to="/settings#sheet" title="Cài đặt sheet" aria-label="Cài đặt sheet">
              <SettingsIcon size={15} />
            </Link>
          </>
        )
      }
    />
  );

  if (!data.connected || !settings) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState
          icon={FileSpreadsheet}
          title={data.connected ? "Chưa đặt link sheet" : "Chưa kết nối Google Drive"}
          action={
            <Link className="btn btn-primary" to="/settings#sheet">
              Mở Cài đặt
            </Link>
          }
        >
          {data.connected ? "Dán link tab Item list - Shopee và chọn thư mục lưu raw ở Cài đặt." : "App đọc sheet và tải raw bằng tài khoản Google Drive đã kết nối."}
        </EmptyState>
      </div>
    );
  }

  const latest = scans[0];
  const scanning = !!latest && latest.finishedAt === null;
  const count = (states: readonly SheetState[]) => items.filter((i) => states.includes(i.state)).length;
  const shown = items.filter((i) => (tab.states as readonly SheetState[]).includes(i.state));
  const selectable = shown.filter((i) => STARTABLE.includes(i.state));
  const chosen = picked.filter((id) => selectable.some((i) => i.itemId === id));
  const names = new Map(items.map((i) => [i.itemId, i.name]));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <div className="space-y-6">
      {header}

      <div className="card flex flex-wrap items-center gap-x-5 gap-y-3 p-4">
        <div className="min-w-0 flex-1 text-[13px]">
          {latest ? (
            <p>
              Quét lần cuối <b>{when(latest.createdAt).at}</b> <span className="text-fg-muted">({when(latest.createdAt).ago}{latest.auto && ", tự động"})</span>
              {latest.error ? null : ` · ${latest.rows} dòng có Itemid`}
            </p>
          ) : (
            <p className="text-fg-2">Chưa quét lần nào.</p>
          )}
          <p className="mt-0.5 text-xs text-fg-muted">
            {settings.autoScan ? `Tự quét mỗi ${settings.autoScan} phút` : "Chỉ quét khi bấm"} · {settings.autoDownload ? "tự tải raw sau khi quét" : "không tự tải"} ·{" "}
            {settings.writeBack ? "ghi ngược Video status" : "không ghi lên sheet"} · lưu ở <span className="font-mono">{settings.folder}</span>
          </p>
        </div>
        <button className="btn btn-primary" disabled={scanning || scan.isPending} onClick={() => scan.mutate()}>
          {scanning || scan.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <RefreshCw size={15} />}
          {scanning ? "Đang quét…" : "Quét ngay"}
        </button>
      </div>
      {latest?.error && <Callout kind="error" title="Lần quét gần nhất bị lỗi">{latest.error}</Callout>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Lọc theo trạng thái"
          items={TABS.map((t) => ({ key: t.key, label: t.label, count: count(t.states) }))}
          value={tab.key as TabKey}
          onChange={(key) => {
            setPicked([]);
            setParams(key === TABS[0].key ? {} : { tab: key }, { replace: true });
          }}
        />
        {chosen.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-fg-muted">Đã chọn {chosen.length}</span>
            <button className="btn" disabled={download.isPending} onClick={() => download.mutate(chosen)}>
              <Download size={15} /> Tải raw
            </button>
            <button className="btn btn-primary" disabled={make.isPending} onClick={() => make.mutate(chosen)}>
              <Wand2 size={15} /> Làm {chosen.length} video
            </button>
          </div>
        )}
      </div>

      {shown.length === 0 ? (
        <EmptyState icon={FileSpreadsheet} title={items.length ? "Không có dòng nào ở mục này" : "Chưa có dữ liệu"}>
          {items.length ? "Chọn mục khác ở trên." : "Bấm Quét ngay để đọc sheet."}
        </EmptyState>
      ) : (
        <section className="card overflow-hidden">
          <div className={`hidden gap-4 border-b border-line bg-surface-2 px-5 py-2.5 text-[11px] font-semibold tracking-wide text-fg-muted uppercase xl:grid ${COLUMNS}`}>
            <span>
              {selectable.length > 0 && (
                <input
                  type="checkbox"
                  aria-label="Chọn tất cả"
                  className="size-4 cursor-pointer accent-brand-500"
                  checked={chosen.length === selectable.length}
                  onChange={(e) => setPicked(e.target.checked ? selectable.map((i) => i.itemId) : [])}
                />
              )}
            </span>
            <span>Sản phẩm</span>
            <span>Raw</span>
            <span>Trạng thái</span>
            <span />
          </div>
          <ul className="divide-y divide-line-subtle">
            {shown.map((item) => (
              <Row
                key={item.itemId}
                item={item}
                checked={chosen.includes(item.itemId)}
                onToggle={STARTABLE.includes(item.state) ? () => toggle(item.itemId) : undefined}
                busy={download.isPending || make.isPending || skip.isPending}
                onDownload={() => download.mutate([item.itemId])}
                onMake={() => make.mutate([item.itemId])}
                onSkip={(skipped) => skip.mutate({ itemId: item.itemId, skipped })}
                onCancel={() => item.job && cancel.mutate(item.job.id)}
              />
            ))}
          </ul>
        </section>
      )}

      <ScanHistory scans={scans} names={names} />
    </div>
  );
}

function Row({
  item,
  checked,
  onToggle,
  busy,
  onDownload,
  onMake,
  onSkip,
  onCancel,
}: {
  item: SheetItem;
  checked: boolean;
  onToggle?: () => void;
  busy: boolean;
  onDownload: () => void;
  onMake: () => void;
  onSkip: (skipped: boolean) => void;
  onCancel: () => void;
}) {
  const state = STATE[item.state];
  const size = item.remote?.reduce((sum, f) => sum + f.size, 0) ?? 0;
  const progress = item.state === "downloading" ? item.job?.progress : null;
  const open = item.hasProduct && (item.runId && (item.state === "making" || item.state === "choosing") ? `/runs/${item.runId}` : `/products/${item.productId}`);
  return (
    <li className={`grid grid-cols-[28px_minmax(0,1fr)] items-center gap-x-4 gap-y-2 px-5 py-3.5 ${COLUMNS}`}>
      <span>
        {onToggle && <input type="checkbox" aria-label={`Chọn ${item.name}`} className="size-4 cursor-pointer accent-brand-500" checked={checked} onChange={onToggle} />}
      </span>
      <div className="min-w-0">
        <p className="truncate text-[13px] font-semibold" title={item.fullName}>
          {item.brand && <span className="mr-1.5 text-fg-muted">{item.brand}</span>}
          {item.name || <span className="italic text-fg-muted">Chưa có tên</span>}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-xs text-fg-muted">
          <span className="font-mono">{item.itemId}</span>
          <span>dòng {item.row}</span>
          {item.videoStatus && item.videoStatus !== "Shot" && <span>sheet: {item.videoStatus}</span>}
          {!item.inSheet && <span className="font-medium text-amber-600 dark:text-amber-400">Không còn trên sheet</span>}
          {item.itemLink && (
            <a className="inline-flex items-center gap-1 hover:text-fg" href={item.itemLink} target="_blank" rel="noreferrer">
              <ShoppingBag size={12} /> Shopee
            </a>
          )}
          {item.rawUrl && (
            <a className="inline-flex items-center gap-1 hover:text-fg" href={item.rawUrl} target="_blank" rel="noreferrer">
              <FolderOpen size={12} /> Drive
            </a>
          )}
        </p>
      </div>
      <p className={`col-start-2 text-xs text-fg-2 tabular-nums xl:col-start-auto ${item.remote ? "" : "max-xl:hidden"}`}>
        {item.remote ? (
          <>
            {item.remote.length} file · {mb(size)}
            {item.local > 0 && item.local < item.remote.length && <span className="block text-fg-muted">trên máy {item.local}/{item.remote.length}</span>}
          </>
        ) : (
          <span className="text-fg-muted">—</span>
        )}
      </p>
      <div className="col-start-2 min-w-0 xl:col-start-auto">
        <Badge tone={state.tone} pulse={state.pulse}>
          {state.label}
          {progress !== null && progress !== undefined && ` ${progress}%`}
        </Badge>
        {item.state === "downloading" && item.job?.detail && <p className="mt-1 truncate text-xs text-fg-muted" title={item.job.detail}>{item.job.detail}</p>}
        {item.error && <p className="mt-1 line-clamp-2 text-xs text-rose-600 dark:text-rose-400" title={item.error}>{item.error}</p>}
      </div>
      <div className="col-start-2 flex flex-wrap items-center gap-2 xl:col-start-auto xl:justify-end">
        {(item.state === "new" || item.state === "error") && (
          <button className="btn h-8 px-3" disabled={busy} onClick={onDownload}>
            {item.state === "error" ? <RotateCcw size={14} /> : <Download size={14} />}
            {item.state === "error" ? "Thử lại" : "Tải"}
          </button>
        )}
        {STARTABLE.includes(item.state) && (
          <button className="btn btn-primary h-8 px-3" disabled={busy} onClick={onMake}>
            <Wand2 size={14} /> Làm video
          </button>
        )}
        {item.state === "downloading" && (
          <button className="btn h-8 px-3" onClick={onCancel}>
            <X size={14} /> Huỷ tải
          </button>
        )}
        {open && (
          <Link className="btn h-8 px-3" to={open}>
            Mở <ExternalLink size={13} />
          </Link>
        )}
        {STARTABLE.includes(item.state) && (
          <button className="btn size-8 p-0" disabled={busy} title="Bỏ qua dòng này" aria-label={`Bỏ qua ${item.name}`} onClick={() => onSkip(true)}>
            <X size={14} />
          </button>
        )}
        {item.state === "skipped" && (
          <button className="btn h-8 px-3" disabled={busy} onClick={() => onSkip(false)}>
            <RotateCcw size={14} /> Khôi phục
          </button>
        )}
      </div>
    </li>
  );
}

function ScanHistory({ scans, names }: { scans: SheetScan[]; names: Map<string, string> }) {
  if (scans.length === 0) return null;
  const label = (id: string) => names.get(id) || id;
  return (
    <section className="card p-5">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-bold">
        <History size={16} className="text-fg-muted" /> Lịch sử quét
      </h2>
      <ul className="divide-y divide-line-subtle">
        {scans.map((scan) => {
          const { at, ago } = when(scan.createdAt);
          const details = scan.added.length + scan.changed.length + scan.removed.length;
          return (
            <li key={scan.id} className="py-2.5 text-[13px]">
              <details className="group">
                <summary className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${details ? "cursor-pointer" : "list-none"}`}>
                  <span className="font-semibold tabular-nums">{at}</span>
                  <span className="text-xs text-fg-muted">
                    {ago} · {scan.auto ? "tự động" : "bấm tay"}
                  </span>
                  {scan.finishedAt === null ? (
                    <Badge tone="blue" pulse>Đang quét</Badge>
                  ) : scan.error ? (
                    <span className="text-xs text-rose-600 dark:text-rose-400">{scan.error}</span>
                  ) : (
                    <span className="text-xs text-fg-2">
                      {scan.added.length} mới · {scan.changed.length} đổi trạng thái · {scan.removed.length} rời sheet · xếp tải {scan.queued}
                    </span>
                  )}
                </summary>
                {details > 0 && (
                  <div className="mt-2 space-y-1 rounded-xl bg-surface-2 p-3 text-xs text-fg-2">
                    {scan.changed.map((c) => (
                      <p key={`c${c.itemId}`}>
                        <b>{label(c.itemId)}</b>: {c.from || "trống"} → {c.to || "trống"}
                      </p>
                    ))}
                    {scan.removed.map((id) => (
                      <p key={`r${id}`}>
                        <b>{label(id)}</b>: không còn trên sheet
                      </p>
                    ))}
                    {scan.added.length > 0 && (
                      <p>
                        Mới: {scan.added.slice(0, 12).map(label).join(", ")}
                        {scan.added.length > 12 && ` và ${scan.added.length - 12} dòng khác`}
                      </p>
                    )}
                  </div>
                )}
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
