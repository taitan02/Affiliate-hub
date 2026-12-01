import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Clapperboard, Play, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { BUYERS_STEPS, type BuyersCard, type SeriesKind } from "@shared/contract";
import { api, media } from "../../api";
import { Badge, clock, EmptyState, ErrorState } from "../../components/ui";
import { SERIES } from "./series";

export const stepLabel = (key: BuyersCard["stage"]) => BUYERS_STEPS.find((s) => s.key === key)!.label;

function Card({ item }: { item: BuyersCard }) {
  const video = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState<number>();
  const shops = item.links.length;
  const series = SERIES[item.kind];

  return (
    <article
      className={`group card relative flex flex-col overflow-hidden transition duration-200 ease-out hover:-translate-y-0.5 hover:shadow-card-hover ${series.cardHover}`}
      onMouseEnter={() => void video.current?.play().catch(() => undefined)}
      onMouseLeave={() => {
        if (!video.current) return;
        video.current.pause();
        video.current.currentTime = 1;
      }}
    >
      <div className="relative aspect-[3/4] overflow-hidden bg-slate-900">
        {item.video ? (
          <video
            ref={video}
            muted
            loop
            playsInline
            preload="metadata"
            // No cover is rendered for these yet; a frame past the fade-in stands in for one.
            src={`${media(item.video)}#t=1`}
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
            className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
          />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-2 bg-linear-to-br from-slate-800 to-slate-900 text-slate-400">
            <Clapperboard size={30} strokeWidth={1.5} />
            <span className="text-xs">Chưa có bản nào</span>
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-linear-to-t from-black/60 to-transparent" />
        <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
          <Badge tone="amber">Bước: {stepLabel(item.stage)}</Badge>
          {item.imported && <Badge tone="slate">Làm ngoài app</Badge>}
        </div>
        {item.video && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-200 group-hover:opacity-0">
            <span className="flex size-11 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur-sm">
              <Play size={18} fill="currentColor" />
            </span>
          </span>
        )}
        {duration !== undefined && (
          <span className="absolute right-2.5 bottom-2.5 rounded-md bg-black/60 px-1.5 py-0.5 font-mono text-[11px] text-white">{clock(duration)}</span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="min-w-0">
          <h3 className="line-clamp-2 text-sm leading-5 font-semibold">{item.name ?? item.id}</h3>
          {item.name && <p className="truncate font-mono text-[11px] text-fg-muted">{item.id}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-2">
          {item.version !== null && <span>Bản {item.version}</span>}
          {item.scenes > 0 && <span>{item.scenes} cảnh</span>}
          <span>{shops} link nguồn</span>
        </div>
        <Link
          to={`${series.path}/${item.id}`}
          className={`mt-auto flex items-center gap-1 pt-1 text-[13px] font-semibold after:absolute after:inset-0 ${series.link}`}
        >
          Mở
          <ArrowRight size={14} className="transition-transform duration-150 group-hover:translate-x-0.5" />
        </Link>
      </div>
    </article>
  );
}

export function BuyersBoard({ kind }: { kind: SeriesKind }) {
  const list = useQuery({ queryKey: [kind], queryFn: () => api.series(kind) });
  const shown = list.data?.filter((b) => !b.archived);
  const { icon: Icon, label, heading, blurb, hero, canCreate } = SERIES[kind];

  return (
    <div className="space-y-6">
      <section className={`relative overflow-hidden rounded-2xl bg-linear-to-br px-8 py-7 text-white shadow-lg ${hero}`}>
        <div className="aurora pointer-events-none absolute -inset-x-1/4 inset-y-0 animate-aurora" />
        <div className="orb pointer-events-none -top-24 -right-16 size-80 animate-drift text-white/20" />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div className="max-w-xl">
            <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-white/80">
              <Icon size={14} /> {label}
            </p>
            <h1 className="text-[26px] leading-[34px] font-bold">{heading}</h1>
            <p className="mt-1.5 text-[13px] text-white/85">{blurb}</p>
          </div>
          {canCreate && <Link
            to="/new?kind=buyers"
            className="inline-flex h-11 items-center gap-2 rounded-control bg-white px-5 text-sm font-semibold text-orange-700 shadow-lg shadow-black/10 transition duration-150 hover:-translate-y-px hover:shadow-xl active:scale-[0.98]"
          >
            <Plus size={17} strokeWidth={2.2} />
            Tạo video
          </Link>}
        </div>
      </section>

      {list.error ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : !shown ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
          {Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton aspect-[3/5] rounded-card" />)}
        </div>
      ) : shown.length === 0 ? (
        <EmptyState
          icon={Icon}
          title="Chưa có video nào"
          action={canCreate && <Link to="/new?kind=buyers" className="btn btn-primary"><Plus size={16} />Tạo video</Link>}
        >
          {canCreate ? "Dán link sản phẩm ở các shop Shopee/Lazada để bắt đầu." : "Video so sánh dựng trong studio sẽ tự hiện ở đây."}
        </EmptyState>
      ) : (
        <div className="grid animate-slide-up grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
          {shown.map((b) => <Card key={b.id} item={b} />)}
        </div>
      )}
    </div>
  );
}
