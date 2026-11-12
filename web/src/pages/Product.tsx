import { useMutation, useQuery } from "@tanstack/react-query";
import { Activity, Clapperboard, Film, LoaderCircle, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { api, media } from "../api";
import { Drive } from "../components/Drive";
import { Posts } from "../components/Posts";
import { Review } from "../components/Review";
import { STEP_LABELS, workedMs } from "@shared/contract";
import { ArchiveButton } from "../components/Lifecycle";
import { ProgressStrip, Steps } from "../components/Steps";
import { Timing } from "../components/Timing";
import { Badge, Callout, clock, ErrorState, PageHeader, toast, useNow } from "../components/ui";

export function Product() {
  const { id = "" } = useParams();
  const { data, error, refetch } = useQuery({ queryKey: ["product", id], queryFn: () => api.product(id) });
  const now = useNow(!!data?.jobs.some((j) => j.status === "running"));
  const navigate = useNavigate();
  const remove = useMutation({
    mutationFn: () => api.deleteProduct(id),
    onSuccess: () => {
      toast("Đã xoá sản phẩm. Thư mục nằm trong Thùng rác.");
      navigate("/", { replace: true });
    },
    onError: (err) => toast(err.message, "error"),
  });
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) {
    return (
      <div className="space-y-5">
        <div className="skeleton h-14 w-80" />
        <div className="skeleton h-96 rounded-card" />
      </div>
    );
  }
  const open = data.jobs.filter((j) => j.status !== "done" && j.status !== "cancelled");
  const recent = open.length > 0 ? open : data.jobs.slice(0, 8);
  const runJobs = data.run ? data.jobs.filter((j) => j.runId === data.run?.id) : [];
  const running = open.find((j) => j.status === "running");
  const blocked = open.find((j) => j.status === "failed" || j.status === "interrupted");
  const next = running ?? blocked ?? open.at(-1);

  return (
    <div className="space-y-6">
      <PageHeader
        crumb={data.id}
        title={<ProductName id={data.id} name={data.name} />}
        description={`${data.variants.length} biến thể video${data.posts.length ? ` · ${data.posts.length} nơi đăng` : ""}`}
        actions={
          <>
            <ArchiveButton product={data} />
            <button
              className="btn"
              disabled={remove.isPending}
              onClick={() =>
                window.confirm(
                  `Xoá hẳn ${data.name ?? data.id}?\nThư mục sản phẩm trong product-ad-studio chuyển vào Thùng rác; các lần chạy, job và nơi đăng bị xoá khỏi app. Footage gốc không bị đụng tới.`,
                ) && remove.mutate()
              }
            >
              {remove.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <Trash2 size={15} />}
              Xoá
            </button>
          </>
        }
      />

      {data.archived && <Callout kind="info" title="Sản phẩm đã lưu trữ">Không hiện trên trang Video. Bấm Khôi phục để đưa lại.</Callout>}

      {next && (
        <ProgressStrip
          title={`${running ? "Đang chạy" : blocked ? "Bị dừng ở" : "Đang chờ tới lượt"}: ${STEP_LABELS[next.step] ?? next.step}`}
          sub={
            <>
              Còn {open.length} bước
              {running?.ask ? (
                <> · <b className="text-amber-600 dark:text-amber-400">Claude đang xin quyền, xem bên dưới</b></>
              ) : (
                running?.startedAt && <> · bước này đã chạy <b className="font-mono text-fg tabular-nums">{clock((workedMs(running, now) ?? 0) / 1000)}</b></>
              )}
              {running?.detail && <> · {running.detail}</>}
            </>
          }
          percent={running && running.progress !== null ? Math.round(running.progress) : null}
          active={!!running}
          stuck={!!blocked && !running}
        />
      )}

      {open.length > 0 && (
        <section className="card animate-fade-in p-6">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold">
            <Activity size={18} className="text-blue-500" /> Đang xử lý
          </h2>
          <Steps jobs={[...open].reverse()} />
        </section>
      )}

      {data.variants.map((variant) => (
        <section key={variant.id} className="card grid gap-6 p-6 lg:grid-cols-[220px_minmax(0,1fr)]">
          <div className="w-full max-w-[220px]">
            {variant.video ? (
              <video
                controls
                preload="metadata"
                poster={variant.cover ? media(variant.cover) : undefined}
                src={media(variant.video)}
                className="aspect-[9/16] w-full rounded-xl bg-slate-900 object-cover shadow-card"
              />
            ) : (
              <div className="flex aspect-[9/16] flex-col items-center justify-center gap-2 rounded-xl bg-linear-to-br from-slate-800 to-slate-900 text-slate-400">
                <Clapperboard size={30} strokeWidth={1.5} />
                <span className="text-xs">Chưa render</span>
              </div>
            )}
          </div>
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-sm font-semibold">{variant.id}</h2>
              <Badge tone={variant.video ? "emerald" : "amber"}>{variant.video ? "Đã render" : "Chờ render"}</Badge>
              <Badge tone={variant.hasVoice ? "violet" : "slate"}>{variant.composition === "MusicAd" ? "Chỉ nhạc" : variant.hasVoice ? "Có giọng đọc" : "Chưa có giọng"}</Badge>
            </div>
            <ol className="space-y-1.5">
              {variant.scenes.map((scene, i) => (
                <li key={scene.id} className="flex gap-3 text-[13px] leading-5">
                  <span className="w-5 shrink-0 pt-px font-mono text-xs font-semibold text-brand-600 dark:text-brand-300">{String(i + 1).padStart(2, "0")}</span>
                  <span className="min-w-0">{scene.caption ?? scene.voice ?? scene.text}</span>
                </li>
              ))}
            </ol>
            <Review productId={data.id} variant={variant} />
          </div>
        </section>
      ))}

      <Drive product={data} />

      <Posts product={data} key={data.shopeeUrl ?? ""} />

      {data.extraVideos.length > 0 && (
        <section className="card p-6">
          <h2 className="mb-4 flex items-center gap-2 text-base font-bold">
            <Film size={18} className="text-pink-500" /> Video khác
          </h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-4">
            {data.extraVideos.map((file) => (
              <video key={file} controls preload="metadata" src={media(file)} className="aspect-[9/16] w-full rounded-xl bg-slate-900 object-cover" />
            ))}
          </div>
        </section>
      )}

      {runJobs.length > 0 && <Timing jobs={runJobs} />}

      {open.length === 0 && recent.length > 0 && (
        <section className="card p-6">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold">
            <Activity size={18} className="text-fg-muted" /> Lịch sử xử lý
          </h2>
          <Steps jobs={[...recent].reverse()} />
        </section>
      )}
    </div>
  );
}

function ProductName({ id, name }: { id: string; name: string | null }) {
  const [draft, setDraft] = useState<string | null>(null);
  const rename = useMutation({
    mutationFn: (value: string) => api.rename(id, value),
    onSuccess: () => setDraft(null),
    onError: (err) => toast(err.message, "error"),
  });
  const commit = () => {
    if (draft === null || rename.isPending) return;
    if (draft.trim() === (name ?? "")) setDraft(null);
    else rename.mutate(draft);
  };

  if (draft !== null) {
    return (
      <input
        autoFocus
        className="input h-10 w-[min(32rem,100%)] text-xl font-bold"
        value={draft}
        placeholder="Tên sản phẩm (để trống: dùng tên lúc tạo video)"
        disabled={rename.isPending}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") setDraft(null);
        }}
      />
    );
  }
  return (
    <button className="group flex items-center gap-2 text-left" title="Sửa tên" onClick={() => setDraft(name ?? "")}>
      <span className={name ? undefined : "font-mono text-fg-muted"}>{name ?? id}</span>
      <Pencil size={16} className="text-fg-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
      {!name && <span className="text-sm font-medium text-brand-500">Đặt tên</span>}
    </button>
  );
}
