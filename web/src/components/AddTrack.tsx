import { useMutation } from "@tanstack/react-query";
import { LoaderCircle, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { api } from "../api";
import { Callout, toast } from "./ui";

/** Upload a track into the shared library, keeping its source page for Content ID disputes. */
export function AddTrack({ onAdded }: { onAdded?: (file: string) => void }) {
  const [sourceUrl, setSourceUrl] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const add = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("sourceUrl", sourceUrl);
      form.append("file", file);
      return api.addTrack(form);
    },
    onSuccess: ({ file }) => {
      setSourceUrl("");
      toast("Đã thêm bài nhạc.");
      onAdded?.(file);
    },
  });

  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-60 flex-1">
          <span className="label">Link trang bài trên Pixabay</span>
          <input className="input" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://pixabay.com/music/…" />
        </label>
        <button className="btn btn-primary" onClick={() => input.current?.click()} disabled={add.isPending}>
          {add.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <Upload size={15} />}
          Thêm file nhạc
        </button>
        <input
          ref={input}
          type="file"
          accept="audio/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) add.mutate(file);
          }}
        />
      </div>
      {add.error && <div className="mt-3"><Callout kind="error">{add.error.message}</Callout></div>}
    </div>
  );
}
