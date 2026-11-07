import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import type { Lead } from "@shared/contract";
import { api } from "../api";
import { Sources } from "../components/Sources";
import { Steps } from "../components/Steps";

const replyText = (draft: string, link: string | null) => (link ? `${draft}\n${link} (link affiliate)` : draft);

function LeadCard({ lead, atLimit }: { lead: Lead; atLimit: boolean }) {
  const [draft, setDraft] = useState(lead.draft ?? "");
  const [copied, setCopied] = useState(false);
  const update = useMutation({ mutationFn: (body: Parameters<typeof api.updateLead>[1]) => api.updateLead(lead.id, body) });
  const open = async () => {
    await navigator.clipboard.writeText(replyText(draft, lead.link));
    setCopied(true);
    if (lead.url) window.open(lead.url, "_blank", "noopener");
  };

  return (
    <article className="card space-y-2 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
        <span className="chip chip-on">{lead.score}</span>
        {lead.productId && <Link className="underline" to={`/products/${lead.productId}`}>{lead.productId}</Link>}
        <span>{lead.topic}</span>
        {lead.url && <span className="ml-auto">{new URL(lead.url).hostname.replace(/^www\./, "")}</span>}
      </div>
      {lead.context && <p className="text-xs text-stone-500">{lead.context}</p>}
      <p className="whitespace-pre-wrap">{lead.author && <span className="text-stone-500">{lead.author}: </span>}{lead.body}</p>
      <textarea
        className="input min-h-20"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft !== (lead.draft ?? "") && update.mutate({ draft })}
      />
      {!lead.link && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          Chưa có link. Ở trang sản phẩm, thêm nơi đăng "Comment trả lời" và dán link.
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button className="btn" onClick={() => update.mutate({ status: "dismissed" })}>Bỏ qua</button>
        <button className="btn" onClick={() => void open()} disabled={atLimit}>{lead.url ? "Copy và mở bài" : "Copy trả lời"}</button>
        <button className="btn btn-primary" onClick={() => update.mutate({ status: "replied" })} disabled={!copied}>Đã trả lời</button>
      </div>
    </article>
  );
}

export function Radar() {
  const { data, error } = useQuery({ queryKey: ["radar"], queryFn: api.radar });
  const [keyword, setKeyword] = useState("");
  const add = useMutation({ mutationFn: () => api.addKeyword(keyword), onSuccess: () => setKeyword("") });
  const remove = useMutation({ mutationFn: api.deleteKeyword });
  const scan = useMutation({ mutationFn: api.scan });
  const limit = useMutation({ mutationFn: api.setDailyLimit });
  if (error) return <p className="text-sm text-red-600">{error.message}</p>;
  if (!data) return null;
  const atLimit = data.repliedToday >= data.dailyLimit;
  const busy = data.jobs.some((j) => j.status === "running" || j.status === "queued");
  const canScan = data.sources.some((s) => s.enabled && s.ready);

  return (
    <div className="space-y-4">
      <section className="card space-y-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-medium">Từ khoá</h2>
          <button className="btn btn-primary" onClick={() => scan.mutate()} disabled={busy || scan.isPending || !canScan}>Quét</button>
        </div>
        {data.keywords.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {data.keywords.map((k) => (
              <button key={k.id} className="chip" onClick={() => remove.mutate(k.id)} title="Bấm để xoá">{k.keyword} ×</button>
            ))}
          </div>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (keyword.trim()) add.mutate();
          }}
        >
          <input className="input" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Viết như người đang hỏi: pin dự phòng nào tốt, tư vấn củ sạc" />
          <button className="btn shrink-0">Thêm</button>
        </form>
        {!canScan && <p className="text-xs text-stone-500">Bật ít nhất một nguồn đã sẵn sàng để quét.</p>}
        {scan.error && <p className="text-sm text-red-600">{scan.error.message}</p>}
        {data.jobs.length > 0 && <Steps jobs={data.jobs} />}
      </section>

      <Sources sources={data.sources} webDomains={data.webDomains} />

      {(data.trends.length > 0 || data.topics.length > 0) && (
        <section className="grid gap-4 md:grid-cols-2">
          <div className="card p-5">
            <h2 className="mb-2 text-sm font-medium">Xu hướng từ khoá (90 ngày)</h2>
            <ul className="space-y-1 text-sm">
              {data.trends.map((t) => (
                <li key={t.keyword} className="flex justify-between gap-3">
                  <span>{t.keyword}</span>
                  <span className="shrink-0 text-xs text-stone-500">{t.recent} video tuần này · {t.views.toLocaleString("vi-VN")} view</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="card p-5">
            <h2 className="mb-2 text-sm font-medium">Câu hỏi lặp lại, gợi ý làm video</h2>
            <ul className="space-y-1 text-sm">
              {data.topics.map((t) => (
                <li key={t.topic} className="flex justify-between gap-3"><span>{t.topic}</span><span className="text-xs text-stone-500">{t.count}</span></li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium">Hàng đợi trả lời · {data.leads.length}</h2>
          <label className="flex items-center gap-2 text-xs text-stone-500">
            Hôm nay {data.repliedToday}/
            <input
              key={data.dailyLimit}
              type="number"
              min={1}
              className="input w-16 px-2 py-1 text-xs"
              defaultValue={data.dailyLimit}
              onBlur={(e) => Number(e.target.value) !== data.dailyLimit && limit.mutate(Number(e.target.value))}
            />
          </label>
        </div>
        {atLimit && <p className="text-sm text-amber-700 dark:text-amber-400">Đã tới giới hạn hôm nay. Trả lời quá nhiều trong một ngày dễ bị đánh spam.</p>}
        {data.leads.map((lead) => <LeadCard key={lead.id} lead={lead} atLimit={atLimit} />)}
      </section>
    </div>
  );
}
