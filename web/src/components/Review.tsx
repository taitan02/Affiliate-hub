import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import type { Variant } from "@shared/contract";
import { api } from "../api";

export function Review({ productId, variant }: { productId: string; variant: Variant }) {
  const [request, setRequest] = useState("");
  const studio = useMutation({
    mutationFn: api.studio,
    onSuccess: ({ url }) => window.open(`${url}/${variant.id}`, "_blank"),
  });
  const revise = useMutation({
    mutationFn: () => api.revise(productId, { file: variant.file, variantId: variant.id, request }),
    onSuccess: () => setRequest(""),
  });
  const render = useMutation({ mutationFn: () => api.render(productId, variant.file) });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap justify-end gap-2">
        <button className="btn" onClick={() => studio.mutate()}>Mở Studio để duyệt</button>
        <button className="btn btn-primary" onClick={() => render.mutate()} disabled={render.isPending}>
          {variant.video ? "Render lại" : "Render"}
        </button>
      </div>
      <div className="flex gap-2">
        <input
          className="input"
          value={request}
          onChange={(e) => setRequest(e.target.value)}
          placeholder="Yêu cầu sửa, ví dụ: đổi cảnh 3 cho nhanh hơn"
        />
        <button className="btn shrink-0" onClick={() => revise.mutate()} disabled={!request.trim() || revise.isPending}>Gửi</button>
      </div>
    </div>
  );
}
