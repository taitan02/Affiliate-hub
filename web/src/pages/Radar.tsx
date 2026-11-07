import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, Inbox, LoaderCircle, MessageCircleQuestion, Plus, Radar as RadarIcon, TrendingUp, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { MIN_LEAD_SCORE, type Lead } from "@shared/contract";
import { api } from "../api";
import { Sources } from "../components/Sources";
import { Steps } from "../components/Steps";
import { Callout, copy, EmptyState, ErrorState, PageHeader, type Tone, TONES } from "../components/ui";

const replyText = (draft: string, link: string | null) => (link ? `${draft}\n${link} (link affiliate)` : draft);

const scoreTone = (score: number | null): Tone => (score === null ? "slate" : score >= 80 ? "emerald" : score >= 60 ? "blue" : score >= 40 ? "amber" : "slate");

function LeadCard({ lead, atLimit }: { lead: Lead; atLimit: boolean }) {
  const [draft, setDraft] = useState(lead.draft ?? "");
  const [copied, setCopied] = useState(false);
  const update = useMutation({ mutationFn: (body: Parameters<typeof api.updateLead>[1]) => api.updateLead(lead.id, body) });
  const open = async () => {
    if (!(await copy(replyText(draft, lead.link), "câu trả lời"))) return;
    setCopied(true);
    if (lead.url) window.open(lead.url, "_blank", "noopener");
  };

  return (
    <article className="card animate-slide-up p-5">
      <div className="flex gap-4">
        <span
          title="Điểm phù hợp do Claude chấm"
          className={`flex size-12 shrink-0 flex-col items-center justify-center rounded-xl text-lg leading-none font-bold tabular-nums ${TONES[scoreTone(lead.score)].icon}`}
        >
          {lead.score ?? "–"}
          <span className="mt-0.5 text-[9px] font-semibold uppercase opacity-70">điểm</span>
        </span>
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
            {lead.topic && <span className="font-semibold text-fg">{lead.topic}</span>}
            {lead.productId && (
              <Link className="font-mono text-brand-600 hover:underline dark:text-brand-300" to={`/products/${lead.productId}`}>{lead.productId}</Link>
            )}
            {lead.url && <span className="ml-auto">{new URL(lead.url).hostname.replace(/^www\./, "")}</span>}
          </div>
          {lead.context && <p className="text-xs text-fg-muted">{lead.context}</p>}
          <blockquote className="border-l-2 border-cyan-400 bg-surface-2 py-2.5 pr-3 pl-3.5 text-[13px] leading-[22px] whitespace-pre-wrap">
            {lead.author && <span className="font-semibold text-fg-2">{lead.author}: </span>}
            {lead.body}
          </blockquote>
          <label className="block">
            <span className="label">Câu trả lời soạn sẵn</span>
            <textarea
              className="input min-h-24 resize-y leading-5"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => draft !== (lead.draft ?? "") && update.mutate({ draft })}
            />
          </label>
          {!lead.link && (
            <Callout kind="warning">Chưa có link. Ở trang sản phẩm, thêm nơi đăng "Comment trả lời" và dán link affiliate.</Callout>
          )}
          {update.error && <Callout kind="error">{update.error.message}</Callout>}
          <div className="flex flex-wrap justify-end gap-2">
            <button className="btn border-transparent bg-transparent text-fg-2 hover:bg-surface-2" onClick={() => update.mutate({ status: "dismissed" })} disabled={update.isPending}>
              <X size={15} /> Bỏ qua
            </button>
            <button className="btn" onClick={() => void open()} disabled={atLimit}>
              {lead.url ? <ExternalLink size={15} /> : <Copy size={15} />}
              {lead.url ? "Copy và mở bài" : "Copy trả lời"}
            </button>
            <button
              className="btn btn-primary"
              onClick={() => update.mutate({ status: "replied" })}
              disabled={!copied || update.isPending}
              title={copied ? undefined : "Copy câu trả lời và tự đăng trước"}
            >
              <Check size={15} /> Đã trả lời
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

export function Radar() {
  const { data, error, refetch } = useQuery({ queryKey: ["radar"], queryFn: api.radar });
  const [keyword, setKeyword] = useState("");
  const add = useMutation({ mutationFn: () => api.addKeyword(keyword), onSuccess: () => setKeyword("") });
  const remove = useMutation({ mutationFn: api.deleteKeyword });
  const scan = useMutation({ mutationFn: api.scan });
  const limit = useMutation({ mutationFn: api.setDailyLimit });

  const busy = data?.jobs.some((j) => j.status === "running" || j.status === "queued") ?? false;
  const canScan = data?.sources.some((s) => s.enabled && s.ready) ?? false;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Radar"
        description="Tìm người đang hỏi mua từ từ khoá. App chấm điểm và soạn trả lời, bạn tự đăng."
        actions={
          data && (
            <button className="btn btn-primary h-11 px-5 text-sm" onClick={() => scan.mutate()} disabled={busy || scan.isPending || !canScan}>
              {busy || scan.isPending ? <LoaderCircle size={17} className="animate-spin" /> : <RadarIcon size={17} />}
              {busy ? "Đang quét…" : "Quét"}
            </button>
          )
        }
      />
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <>
          <div className="skeleton h-40 rounded-card" />
          <div className="skeleton h-80 rounded-card" />
        </>
      ) : (
        <>
          <section className="card space-y-4 p-6">
            <h2 className="text-base font-bold">Từ khoá</h2>
            {data.keywords.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {data.keywords.map((k) => (
                  <span key={k.id} className="chip chip-on cursor-default pr-1">
                    {k.keyword}
                    <button
                      aria-label={`Xoá từ khoá ${k.keyword}`}
                      className="flex size-5 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-brand-200 dark:hover:bg-brand-500/30"
                      onClick={() => remove.mutate(k.id)}
                    >
                      <X size={12} />
                    </button>
                  </span>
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
              <input
                className="input"
                aria-label="Từ khoá mới"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Viết như người đang hỏi: pin dự phòng nào tốt, tư vấn củ sạc"
              />
              <button className="btn shrink-0" disabled={add.isPending}>
                <Plus size={15} /> Thêm
              </button>
            </form>
            {!canScan && <Callout kind="info">Bật ít nhất một nguồn đã sẵn sàng để quét.</Callout>}
            {(scan.error ?? add.error ?? remove.error) && <Callout kind="error">{(scan.error ?? add.error ?? remove.error)!.message}</Callout>}
            {data.jobs.length > 0 && (
              <div className="border-t border-line pt-4">
                <p className="mb-2 text-xs font-semibold text-fg-2">Lần quét gần nhất</p>
                <Steps jobs={data.jobs} />
              </div>
            )}
          </section>

          <Sources sources={data.sources} webDomains={data.webDomains} />

          {(data.trends.length > 0 || data.topics.length > 0) && (
            <section className="grid gap-5 xl:grid-cols-2">
              <div className="card p-6">
                <h2 className="mb-3 flex items-center gap-2 text-base font-bold">
                  <TrendingUp size={18} className="text-cyan-500" /> Xu hướng từ khoá (90 ngày)
                </h2>
                <ul className="divide-y divide-line-subtle text-[13px]">
                  {data.trends.map((t) => (
                    <li key={t.keyword} className="flex justify-between gap-3 py-2">
                      <span className="font-medium">{t.keyword}</span>
                      <span className="shrink-0 text-xs text-fg-muted tabular-nums">{t.recent} video tuần này · {t.views.toLocaleString("vi-VN")} view</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="card p-6">
                <h2 className="mb-3 flex items-center gap-2 text-base font-bold">
                  <MessageCircleQuestion size={18} className="text-pink-500" /> Câu hỏi lặp lại, gợi ý làm video
                </h2>
                <ul className="divide-y divide-line-subtle text-[13px]">
                  {data.topics.map((t) => (
                    <li key={t.topic} className="flex justify-between gap-3 py-2">
                      <span>{t.topic}</span>
                      <span className="rounded-full bg-pink-50 px-2 text-xs font-semibold text-pink-700 tabular-nums dark:bg-pink-500/15 dark:text-pink-200">{t.count}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}

          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold">
                Hàng đợi trả lời <span className="text-fg-muted">· {data.leads.length}</span>
              </h2>
              <label className="flex items-center gap-2 text-xs text-fg-2">
                Đã trả lời hôm nay
                <b className={`text-sm tabular-nums ${data.repliedToday >= data.dailyLimit ? "text-amber-600 dark:text-amber-400" : "text-fg"}`}>{data.repliedToday}</b>/
                <input
                  key={data.dailyLimit}
                  type="number"
                  min={1}
                  aria-label="Giới hạn trả lời mỗi ngày"
                  className="input h-8 w-16 px-2 py-0 text-center"
                  defaultValue={data.dailyLimit}
                  onBlur={(e) => Number(e.target.value) !== data.dailyLimit && limit.mutate(Number(e.target.value))}
                />
              </label>
            </div>
            {data.repliedToday >= data.dailyLimit && (
              <Callout kind="warning" title="Đã tới giới hạn hôm nay">Trả lời quá nhiều trong một ngày dễ bị đánh spam. Nút Copy tạm khoá tới mai.</Callout>
            )}
            {data.leads.length === 0 ? (
              <EmptyState icon={Inbox} title="Chưa có ai cần trả lời">
                Thêm từ khoá dạng câu hỏi rồi bấm Quét. Bài có điểm từ {MIN_LEAD_SCORE} trở lên sẽ hiện ở đây kèm câu trả lời soạn sẵn.
              </EmptyState>
            ) : (
              data.leads.map((lead) => <LeadCard key={lead.id} lead={lead} atLimit={data.repliedToday >= data.dailyLimit} />)
            )}
          </section>
        </>
      )}
    </div>
  );
}
