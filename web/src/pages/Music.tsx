import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Music2 } from "lucide-react";
import { api, media } from "../api";
import { AddTrack } from "../components/AddTrack";
import { AudioPlayer, Badge, EmptyState, ErrorState, PageHeader } from "../components/ui";

export function Music() {
  const { data, error, refetch } = useQuery({ queryKey: ["tracks"], queryFn: api.tracks });

  return (
    <div className="space-y-6">
      <PageHeader title="Thư viện nhạc" description="Nhạc nền dùng chung cho mọi video. Ghi lại link nguồn để kháng nghị khi bị Content ID." />

      <section className="card p-6">
        <AddTrack />
      </section>

      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton h-24 rounded-card" />)}
        </div>
      ) : data.length === 0 ? (
        <EmptyState icon={Music2} title="Thư viện trống">
          Tải nhạc miễn phí bản quyền từ Pixabay, dán link trang bài ở ô bên trên rồi thêm file.
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {data.map((track) => (
            <li key={track.file} className="card p-4">
              <div className="flex items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-pink-100 text-pink-600 dark:bg-pink-500/20 dark:text-pink-300">
                  <Music2 size={17} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{track.title}</span>
                {track.source === "product" && <Badge tone="slate">Từ sản phẩm cũ</Badge>}
                {track.contentId && <Badge tone="rose">Content ID</Badge>}
                {track.sourceUrl && (
                  <a href={track.sourceUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">
                    Nguồn <ExternalLink size={12} />
                  </a>
                )}
              </div>
              <AudioPlayer src={media(track.file)} label={track.title} preload="none" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
