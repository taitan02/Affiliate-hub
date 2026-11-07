import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { api, media } from "../api";

export function Music() {
  const { data } = useQuery({ queryKey: ["tracks"], queryFn: api.tracks });
  const [sourceUrl, setSourceUrl] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const add = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("sourceUrl", sourceUrl);
      form.append("file", file);
      return api.addTrack(form);
    },
    onSuccess: () => setSourceUrl(""),
  });

  return (
    <div className="space-y-4">
      <section className="card flex flex-wrap items-center gap-2 p-5">
        <input className="input min-w-60 flex-1" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="Link trang bài trên Pixabay (để kháng nghị Content ID)" />
        <button className="btn btn-primary" onClick={() => input.current?.click()} disabled={add.isPending}>Thêm file nhạc</button>
        <input ref={input} type="file" accept="audio/*" hidden onChange={(e) => e.target.files?.[0] && add.mutate(e.target.files[0])} />
        {add.error && <p className="w-full text-sm text-red-600">{add.error.message}</p>}
      </section>
      <section className="card divide-y divide-stone-200 dark:divide-stone-800">
        {data?.map((track) => (
          <div key={track.file} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
            <span className="min-w-0">
              {track.title}
              {track.source === "product" && <span className="ml-2 text-xs text-stone-500">từ sản phẩm cũ</span>}
              {track.sourceUrl && <a href={track.sourceUrl} className="ml-2 text-xs text-blue-600 underline">Nguồn</a>}
            </span>
            <audio controls preload="none" src={media(track.file)} className="h-8" />
          </div>
        ))}
      </section>
    </div>
  );
}
