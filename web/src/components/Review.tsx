import { useMutation } from "@tanstack/react-query";
import { ExternalLink, LoaderCircle, Play, Send } from "lucide-react";
import { useState } from "react";
import type { Variant } from "@shared/contract";
import { api } from "../api";
import { Callout, toast } from "./ui";

export function Review({ productId, variant }: { productId: string; variant: Variant }) {
  const [request, setRequest] = useState("");
  const studio = useMutation({
    mutationFn: api.studio,
    onSuccess: ({ url }) => window.open(`${url}/${variant.id}`, "_blank"),
  });
  const revise = useMutation({
    mutationFn: () => api.revise(productId, { file: variant.file, variantId: variant.id, request }),
    onSuccess: () => {
      setRequest("");
      toast("Đã gửi yêu cầu sửa. Claude đang xử lý.");
    },
  });
  const render = useMutation({
    mutationFn: () => api.render(productId, variant.file, variant.id),
    onSuccess: () => toast("Đã đưa vào hàng đợi render."),
  });
  const error = studio.error ?? revise.error ?? render.error;

  return (
    <div className="space-y-3 rounded-xl bg-surface-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-fg-2">Duyệt và render</p>
        <div className="flex gap-2">
          <button className="btn" onClick={() => studio.mutate()} disabled={studio.isPending}>
            {studio.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <ExternalLink size={15} />}
            Mở Studio để duyệt
          </button>
          <button className="btn btn-primary" onClick={() => render.mutate()} disabled={render.isPending}>
            {render.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <Play size={15} fill="currentColor" />}
            {variant.video ? "Render lại" : "Render"}
          </button>
        </div>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (request.trim()) revise.mutate();
        }}
      >
        <input
          className="input"
          aria-label="Yêu cầu sửa"
          value={request}
          onChange={(e) => setRequest(e.target.value)}
          placeholder="Yêu cầu sửa, ví dụ: đổi cảnh 3 cho nhanh hơn"
        />
        <button className="btn shrink-0" disabled={!request.trim() || revise.isPending}>
          {revise.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <Send size={15} />}
          Gửi
        </button>
      </form>
      {error && <Callout kind="error">{error.message}</Callout>}
    </div>
  );
}
