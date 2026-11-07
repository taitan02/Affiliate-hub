import { useMutation, useQuery } from "@tanstack/react-query";
import { ExternalLink, LoaderCircle, Music2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { api, media } from "../api";
import { AudioPlayer, Badge, Callout, EmptyState, ErrorState, PageHeader, toast } from "../components/ui";

export function Music() {
  const { data, error, refetch } = useQuery({ queryKey: ["tracks"], queryFn: api.tracks });
  const [sourceUrl, setSourceUrl] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const add = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("sourceUrl", sourceUrl);
      form.append("file", file);
      return api.addTrack(form);
    },
    onSuccess: () => {
      setSourceUrl("");
      toast("Đã thêm bài nhạc.");
    },
  });
  const pickFile = (
    <button className="btn btn-primary" onClick={() => input.current?.click()} disabled={add.isPending}>
      {add.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <Upload size={15} />}
      Thêm file nhạc
    </button>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Thư viện nhạc" description="Nhạc nền dùng chung cho mọi video. Ghi lại link nguồn để kháng nghị khi bị Content ID." />

      <section className="card p-6">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-60 flex-1">
            <span className="label">Link trang bài trên Pixabay</span>
            <input className="input" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://pixabay.com/music/…" />
          </label>
          {pickFile}
          <input ref={input} type="file" accept="audio/*" hidden onChange={(e) => e.target.files?.[0] && add.mutate(e.target.files[0])} />
        </div>
        {add.error && <div className="mt-3"><Callout kind="error">{add.error.message}</Callout></div>}
      </section>

      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <div className="grid gap-3 xl:grid-cols-2">
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton h-24 rounded-card" />)}
        </div>
      ) : data.length === 0 ? (
        <EmptyState icon={Music2} title="Thư viện trống" action={pickFile}>
          Tải nhạc miễn phí bản quyền từ Pixabay, dán link trang bài rồi thêm file.
        </EmptyState>
      ) : (
        <ul className="grid gap-3 xl:grid-cols-2">
          {data.map((track) => (
            <li key={track.file} className="card p-4">
              <div className="flex items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-pink-100 text-pink-600 dark:bg-pink-500/20 dark:text-pink-300">
                  <Music2 size={17} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{track.title}</span>
                {track.source === "product" && <Badge tone="slate">Từ sản phẩm cũ</Badge>}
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
