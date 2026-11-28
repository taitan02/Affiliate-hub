import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CircleCheck, Clapperboard, ExternalLink, HardDrive, Hourglass, LoaderCircle, Package, Play, Plus, SearchX, TriangleAlert, X } from "lucide-react";
import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { shopeeItemId, type ProductCard } from "@shared/contract";
import { api, media, variantCover, variantVideo } from "../api";
import { ArchiveButton } from "../components/Lifecycle";
import { vnd } from "../components/Posts";
import { Badge, clock, EmptyState, ErrorState, Segmented, StatTile, type Tone } from "../components/ui";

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
  activity: "Mới hoạt động",
  created: "Mới tạo",
  priority: "Cần xử lý trước",
  name: "Tên A–Z",
  commission: "Hoa hồng cao nhất",
} as const;
type Sort = keyof typeof SORTS;

type Sales = { orders: number; commission: number };

// Measured against the last fetch, which every live update triggers, so no timer is needed.
const FRESH_MS = 10 * 60_000;

function VideoCard({ product, sales, fresh }: { product: ProductCard; sales?: Sales; fresh: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState<number>();
  const variant = product.variants.find((v) => v.video || v.onDrive) ?? product.variants[0];
  const cover = variant ? variantCover(product.id, variant) : null;
  const extra = product.extraVideos[0];
  const src = (variant ? variantVideo(product.id, variant) : null) ?? (extra ? media(extra) : null);
  const status = STATUS[product.column];
  const href = product.column === "choosing" && product.activeRunId ? `/runs/${product.activeRunId}` : `/products/${product.id}`;

  return (
    <article
      className={`group card relative flex flex-col overflow-hidden transition duration-200 ease-out hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-card-hover dark:hover:border-brand-500/50 ${fresh ? "border-brand-400 ring-2 ring-brand-500/25 dark:border-brand-500/60" : ""}`}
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
            poster={cover ?? undefined}
            src={src}
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
            className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
          />
        ) : cover ? (
          <img src={cover} alt="" className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-105" />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-2 bg-linear-to-br from-slate-800 to-slate-900 text-slate-400">
            <Clapperboard size={30} strokeWidth={1.5} />
            <span className="text-xs">Chưa render</span>
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-linear-to-t from-black/60 to-transparent" />
        <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
          <Badge tone={product.failed ? "rose" : status.tone} pulse={product.column === "running"}>
            {product.failed ? "Có lỗi" : status.label}
          </Badge>
          {fresh && <Badge tone="violet">Vừa cập nhật</Badge>}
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
          <span>
            {product.variants.length} biến thể
            {product.openRuns.length > 0 && ` · ${product.openRuns.length} đang làm`}
          </span>
          <span>{sales?.orders ?? 0} đơn</span>
          {!!sales?.commission && <span className="font-semibold text-emerald-600 dark:text-emerald-400">{vnd(sales.commission)}</span>}
          {product.drive && (
            <span className="flex items-center gap-1 text-fg-muted" title={`Đã đưa lên Google Drive: ${product.drive.folderName}`}>
              <HardDrive size={12} /> Drive
            </span>
          )}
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
          <span className="flex items-center">
            <ArchiveButton product={product} compact />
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
          </span>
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
  const sort = (params.get("sort") ?? "activity") as Sort;
  const q = params.get("q")?.toLowerCase() ?? "";
  const filter = (params.get("status") ?? "all") as Column | "all" | "failed" | "archived";
  const brand = params.get("brand") ?? "all";

  const all = (products.data ?? []).filter((p) => p.kind === "footage");
  const live = all.filter((p) => !p.archived);
  const archived = all.length - live.length;
  const count = (column: Column) => live.filter((p) => p.column === column).length;
  const failed = live.filter((p) => p.failed).length;
  // Brands are grouped case-insensitively since the studio JSON spells them either way.
  const brandKey = (p: ProductCard) => p.brand?.toLowerCase() ?? "none";
  const inStatus = (p: ProductCard) =>
    filter === "archived" ? p.archived : !p.archived && (filter === "all" ? true : filter === "failed" ? p.failed : p.column === filter);
  const inBrand = (p: ProductCard) => brand === "all" || brandKey(p) === brand;

  const sales = new Map<string, Sales>();
  for (const post of links.data?.posts ?? []) {
    const current = sales.get(post.productId) ?? { orders: 0, commission: 0 };
    sales.set(post.productId, {
      orders: current.orders + post.orders,
      commission: current.commission + post.commissionCompleted + post.commissionPending,
    });
  }

  const shown = all
    .filter((p) => inStatus(p) && inBrand(p))
    .filter((p) => !q || p.id.includes(q) || p.name?.toLowerCase().includes(q) || p.brand?.toLowerCase().includes(q) || p.drive?.folderName.toLowerCase().includes(q) || shopeeItemId(p.shopeeUrl)?.includes(q))
    .sort((a, b) => {
      if (sort === "name") return (a.name ?? a.id).localeCompare(b.name ?? b.id, "vi");
      if (sort === "commission") return (sales.get(b.id)?.commission ?? 0) - (sales.get(a.id)?.commission ?? 0);
      if (sort === "activity") return (b.activityAt ?? 0) - (a.activityAt ?? 0);
      if (sort === "created") return (b.createdAt ?? 0) - (a.createdAt ?? 0);
      return Number(b.failed) - Number(a.failed) || PRIORITY.indexOf(a.column) - PRIORITY.indexOf(b.column);
    });

  // Each filter's counts follow the other filter, so a pick never leads to a surprise empty grid.
  const ofBrand = live.filter(inBrand);
  const failedOfBrand = ofBrand.filter((p) => p.failed).length;
  const archivedOfBrand = all.filter((p) => p.archived && inBrand(p)).length;
  const tabs: { key: typeof filter; label: string; count: number }[] = [
    { key: "all", label: "Tất cả", count: ofBrand.length },
    ...PRIORITY.map((key) => ({ key, label: STATUS[key].label, count: ofBrand.filter((p) => p.column === key).length })),
    ...(failedOfBrand ? [{ key: "failed" as const, label: "Có lỗi", count: failedOfBrand }] : []),
    ...(archived || filter === "archived" ? [{ key: "archived" as const, label: "Lưu trữ", count: archivedOfBrand }] : []),
  ];
  const brands = new Map<string, { label: string; count: number }>();
  for (const p of all.filter(inStatus)) {
    const key = brandKey(p);
    brands.set(key, { label: p.brand ?? "Chưa rõ", count: (brands.get(key)?.count ?? 0) + 1 });
  }
  // A brand picked earlier stays in the list even when the status filter leaves none of it.
  if (brand !== "all" && !brands.has(brand)) brands.set(brand, { label: all.find((p) => brandKey(p) === brand)?.brand ?? "Chưa rõ", count: 0 });
  const brandOptions = [
    { key: "all", label: "Mọi brand", count: all.filter(inStatus).length },
    ...[...brands]
      .sort(([a, x], [b, y]) => Number(a === "none") - Number(b === "none") || y.count - x.count || x.label.localeCompare(y.label, "vi"))
      .map(([key, v]) => ({ key, ...v })),
  ];
  const setParam = (name: string, key: string, fallback = "all") =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (key === fallback) next.delete(name);
      else next.set(name, key);
      return next;
    }, { replace: true });

  const waiting = count("choosing") + count("review");

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-linear-to-br from-brand-600 via-violet-600 to-fuchsia-600 px-8 py-7 text-white shadow-brand">
        <div className="aurora pointer-events-none absolute -inset-x-1/4 inset-y-0 animate-aurora" />
        <div className="orb pointer-events-none -top-24 -right-16 size-80 animate-drift text-white/20" />
        <div className="orb pointer-events-none -bottom-32 left-1/3 size-72 animate-drift-alt text-cyan-300/30" />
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
            <StatTile icon={Package} label="Sản phẩm" value={live.length} hint={`${live.reduce((n, p) => n + p.variants.length, 0)} biến thể video${archived ? ` · ${archived} đã lưu trữ` : ""}`} tone="brand" />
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
                <Segmented label="Lọc theo trạng thái" items={tabs} value={filter} onChange={(key) => setParam("status", key)} />
                <div className="flex flex-wrap items-center gap-3">
                  {brand !== "all" && (
                    <button
                      onClick={() => setParam("brand", "all")}
                      title="Bỏ lọc brand"
                      className="flex h-7 cursor-pointer items-center gap-1 rounded-full bg-brand-50 pr-2 pl-3 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-100 dark:bg-brand-500/15 dark:text-brand-200 dark:hover:bg-brand-500/25"
                    >
                      {brands.get(brand)?.label}
                      <X size={13} />
                    </button>
                  )}
                  {brandOptions.length > 2 && (
                    <label className="flex items-center gap-2 text-xs text-fg-muted">
                      Brand
                      <select className="input h-9.5 w-auto py-0" value={brand} onChange={(e) => setParam("brand", e.target.value)}>
                        {brandOptions.map((b) => <option key={b.key} value={b.key}>{b.label} ({b.count})</option>)}
                      </select>
                    </label>
                  )}
                  <label className="flex items-center gap-2 text-xs text-fg-muted">
                    Sắp xếp
                    <select className="input h-9.5 w-auto py-0" value={sort} onChange={(e) => setParam("sort", e.target.value, "activity")}>
                      {Object.entries(SORTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                    </select>
                  </label>
                </div>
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
                <div key={`${filter}-${brand}-${sort}`} className="grid animate-slide-up grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
                  {shown.map((p) => (
                    <VideoCard key={p.id} product={p} sales={sales.get(p.id)} fresh={(p.activityAt ?? 0) > products.dataUpdatedAt - FRESH_MS} />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
