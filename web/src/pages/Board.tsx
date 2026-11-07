import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CircleCheck, Clapperboard, ExternalLink, Hourglass, LoaderCircle, Package, Play, Plus, SearchX, TriangleAlert } from "lucide-react";
import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { ProductCard } from "@shared/contract";
import { api, media } from "../api";
import { vnd } from "../components/Posts";
import { Badge, EmptyState, ErrorState, StatTile, type Tone } from "../components/ui";

type Column = ProductCard["column"];

const STATUS: Record<Column, { label: string; tone: Tone; action: string }> = {
  choosing: { label: "Chờ chọn", tone: "violet", action: "Chọn option" },
  running: { label: "Đang chạy", tone: "blue", action: "Xem tiến trình" },
  review: { label: "Chờ duyệt", tone: "amber", action: "Duyệt và render" },
  rendered: { label: "Đã render", tone: "emerald", action: "Xem video" },
};
// Work waiting on the user comes first.
const PRIORITY: Column[] = ["choosing", "review", "running", "rendered"];

const SORTS = {
  priority: "Cần xử lý trước",
  name: "Tên A–Z",
  commission: "Hoa hồng cao nhất",
} as const;
type Sort = keyof typeof SORTS;

type Sales = { orders: number; commission: number };

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;

function VideoCard({ product, sales }: { product: ProductCard; sales?: Sales }) {
  const video = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState<number>();
  const variant = product.variants.find((v) => v.video) ?? product.variants[0];
  const src = variant?.video ?? product.extraVideos[0];
  const status = STATUS[product.column];
  const href = product.column === "choosing" && product.activeRunId ? `/runs/${product.activeRunId}` : `/products/${product.id}`;

  return (
    <article
      className="group card relative flex flex-col overflow-hidden transition duration-200 ease-out hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-card-hover dark:hover:border-brand-500/50"
      onMouseEnter={() => void video.current?.play().catch(() => undefined)}
      onMouseLeave={() => {
        if (!video.current) return;
        video.current.pause();
        video.current.currentTime = 0;
      }}
    >
      <div className="relative aspect-[3/4] overflow-hidden bg-slate-900">
        {src ? (
          <video
            ref={video}
            muted
            loop
            playsInline
            preload="metadata"
            poster={variant?.cover ? media(variant.cover) : undefined}
            src={media(src)}
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
            className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
          />
        ) : variant?.cover ? (
          <img src={media(variant.cover)} alt="" className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-105" />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-2 bg-linear-to-br from-slate-800 to-slate-900 text-slate-400">
            <Clapperboard size={30} strokeWidth={1.5} />
            <span className="text-xs">Chưa render</span>
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-linear-to-t from-black/60 to-transparent" />
        <div className="absolute top-2.5 left-2.5">
          <Badge tone={product.failed ? "rose" : status.tone} pulse={product.column === "running"}>
            {product.failed ? "Có lỗi" : status.label}
          </Badge>
        </div>
        {src && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-200 group-hover:opacity-0">
            <span className="flex size-11 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur-sm">
              <Play size={18} fill="currentColor" />
            </span>
          </span>
        )}
        {duration !== undefined && (
          <span className="absolute right-2.5 bottom-2.5 rounded-md bg-black/60 px-1.5 py-0.5 font-mono text-[11px] text-white">{clock(duration)}</span>
        )}
        {product.column === "running" && (
          <div className="absolute inset-x-0 bottom-0 h-1 overflow-hidden bg-white/15">
            <div className="h-full w-2/5 animate-indeterminate bg-cyan-400" />
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="min-w-0">
          <h3 className="line-clamp-2 text-sm leading-5 font-semibold">{product.name ?? product.id}</h3>
          {product.name && <p className="truncate font-mono text-[11px] text-fg-muted">{product.id}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-2">
          <span>{product.variants.length} biến thể</span>
          <span>{sales?.orders ?? 0} đơn</span>
          {!!sales?.commission && <span className="font-semibold text-emerald-600 dark:text-emerald-400">{vnd(sales.commission)}</span>}
        </div>
        {product.note && (
          <p className={`flex items-center gap-1.5 text-xs ${product.failed ? "text-rose-600 dark:text-rose-400" : "text-blue-600 dark:text-blue-400"}`}>
            {product.failed ? <TriangleAlert size={13} /> : <LoaderCircle size={13} className="animate-spin" />}
            <span className="truncate">{product.note}</span>
          </p>
        )}
        <div className="mt-auto flex items-center justify-between pt-1">
          <Link
            to={href}
            className="flex items-center gap-1 text-[13px] font-semibold text-brand-600 after:absolute after:inset-0 dark:text-brand-300"
          >
            {status.action}
            <ArrowRight size={14} className="transition-transform duration-150 group-hover:translate-x-0.5" />
          </Link>
          {product.shopeeUrl && (
            <a
              href={product.shopeeUrl}
              target="_blank"
              rel="noreferrer"
              title="Mở trang sản phẩm Shopee"
              aria-label="Mở trang sản phẩm Shopee"
              className="relative z-10 flex size-8 items-center justify-center rounded-control text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <ExternalLink size={15} />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

function Loading() {
  return (
    <>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton h-[98px] rounded-card" />)}
      </div>
      <div className="skeleton h-10 w-2/3" />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
        {Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton aspect-[3/5] rounded-card" />)}
      </div>
    </>
  );
}

export function Board() {
  const products = useQuery({ queryKey: ["products"], queryFn: api.products });
  const links = useQuery({ queryKey: ["links"], queryFn: api.links });
  const [params, setParams] = useSearchParams();
  const [sort, setSort] = useState<Sort>("priority");
  const q = params.get("q")?.toLowerCase() ?? "";
  const filter = (params.get("status") ?? "all") as Column | "all" | "failed";

  const all = products.data ?? [];
  const count = (column: Column) => all.filter((p) => p.column === column).length;
  const failed = all.filter((p) => p.failed).length;

  const sales = new Map<string, Sales>();
  for (const post of links.data?.posts ?? []) {
    const current = sales.get(post.productId) ?? { orders: 0, commission: 0 };
    sales.set(post.productId, {
      orders: current.orders + post.orders,
      commission: current.commission + post.commissionCompleted + post.commissionPending,
    });
  }

  const shown = all
    .filter((p) => (filter === "all" ? true : filter === "failed" ? p.failed : p.column === filter))
    .filter((p) => !q || p.id.includes(q) || p.name?.toLowerCase().includes(q))
    .sort((a, b) => {
      if (sort === "name") return (a.name ?? a.id).localeCompare(b.name ?? b.id, "vi");
      if (sort === "commission") return (sales.get(b.id)?.commission ?? 0) - (sales.get(a.id)?.commission ?? 0);
      return Number(b.failed) - Number(a.failed) || PRIORITY.indexOf(a.column) - PRIORITY.indexOf(b.column);
    });

  const tabs: { key: typeof filter; label: string; count: number }[] = [
    { key: "all", label: "Tất cả", count: all.length },
    ...PRIORITY.map((key) => ({ key, label: STATUS[key].label, count: count(key) })),
    ...(failed ? [{ key: "failed" as const, label: "Có lỗi", count: failed }] : []),
  ];
  const setFilter = (key: typeof filter) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (key === "all") next.delete("status");
      else next.set("status", key);
      return next;
    }, { replace: true });

  const waiting = count("choosing") + count("review");

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-linear-to-br from-brand-600 via-violet-600 to-fuchsia-600 px-8 py-7 text-white shadow-brand">
        <div className="pointer-events-none absolute -top-16 -right-10 size-64 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 size-56 rounded-full bg-cyan-400/20 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div className="max-w-xl">
            <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-white/80">
              <Clapperboard size={14} /> Video
            </p>
            <h1 className="text-[26px] leading-[34px] font-bold">Biến footage thành video bán hàng</h1>
            <p className="mt-1.5 text-[13px] text-white/85">
              Đưa footage vào, chọn kịch bản trên một trang, app chạy tới bước chờ duyệt. Bạn tự bấm Render.
            </p>
          </div>
          <Link
            to="/new"
            className="inline-flex h-11 items-center gap-2 rounded-control bg-white px-5 text-sm font-semibold text-brand-700 shadow-lg shadow-black/10 transition duration-150 hover:-translate-y-px hover:shadow-xl active:scale-[0.98]"
          >
            <Plus size={17} strokeWidth={2.2} />
            Tạo video
          </Link>
        </div>
      </section>

      {products.error ? (
        <ErrorState error={products.error} onRetry={() => void products.refetch()} />
      ) : !products.data ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <StatTile icon={Package} label="Sản phẩm" value={all.length} hint={`${all.reduce((n, p) => n + p.variants.length, 0)} biến thể video`} tone="brand" />
            <StatTile icon={LoaderCircle} label="Đang chạy" value={count("running")} hint="Pipeline đang xử lý" tone="blue" />
            <StatTile icon={Hourglass} label="Chờ bạn xử lý" value={waiting} hint={`Chọn ${count("choosing")} · Duyệt ${count("review")}`} tone="amber" />
            <StatTile icon={CircleCheck} label="Đã render" value={count("rendered")} hint={failed ? `${failed} sản phẩm có bước lỗi` : "Sẵn sàng đăng"} tone="emerald" />
          </div>

          {all.length === 0 ? (
            <EmptyState
              icon={Clapperboard}
              title="Chưa có video nào"
              action={<Link to="/new" className="btn btn-primary"><Plus size={16} />Tạo video</Link>}
            >
              Chọn thư mục footage của sản phẩm đầu tiên để bắt đầu quy trình sản xuất video.
            </EmptyState>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div role="tablist" aria-label="Lọc theo trạng thái" className="flex flex-wrap gap-1 rounded-xl border border-line bg-surface p-1">
                  {tabs.map((tab) => (
                    <button
                      key={tab.key}
                      role="tab"
                      aria-selected={filter === tab.key}
                      onClick={() => setFilter(tab.key)}
                      className={`flex h-8 cursor-pointer items-center gap-2 rounded-lg px-3 text-[13px] font-medium transition-colors duration-150 ${
                        filter === tab.key ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200" : "text-fg-2 hover:bg-surface-2 hover:text-fg"
                      }`}
                    >
                      {tab.label}
                      <span className={`text-[11px] tabular-nums ${filter === tab.key ? "" : "text-fg-muted"}`}>{tab.count}</span>
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-xs text-fg-muted">
                  Sắp xếp
                  <select className="input h-9.5 w-auto py-0" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                    {Object.entries(SORTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                  </select>
                </label>
              </div>

              {shown.length === 0 ? (
                <EmptyState
                  icon={SearchX}
                  title="Không có sản phẩm nào khớp"
                  action={<button className="btn" onClick={() => setParams({}, { replace: true })}>Xoá bộ lọc</button>}
                >
                  {q ? `Không tìm thấy "${q}" trong mục đang lọc.` : "Mục này đang trống."}
                </EmptyState>
              ) : (
                <div key={`${filter}-${sort}`} className="grid animate-slide-up grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
                  {shown.map((p) => <VideoCard key={p.id} product={p} sales={sales.get(p.id)} />)}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
