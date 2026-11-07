import { useMutation } from "@tanstack/react-query";
import { Check, ChevronRight, Copy, ExternalLink, Inbox, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { MIN_LEAD_SCORE, SOURCE_LABELS, type Lead, type SourceId } from "@shared/contract";
import { api } from "../../api";
import { isLive, SCAN_STATUS, scoreTone, when } from "../../components/Scans";
import { SourceTag } from "../../components/Sources";
import { Callout, copy, EmptyState, Segmented, TONES } from "../../components/ui";
import { useRadar } from "./Layout";

const replyText = (draft: string, link: string | null) => (link ? `${draft}\n${link} (link affiliate)` : draft);

function Metric({ label, children, hint, aside }: { label: string; children: ReactNode; hint?: ReactNode; aside?: ReactNode }) {
  return (
    <div className="card flex flex-col p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium text-fg-muted">{label}</p>
        {aside}
      </div>
      <div className="mt-1.5 text-[26px] leading-9 font-bold tabular-nums">{children}</div>
      {hint && <div className="mt-auto pt-1 text-xs text-fg-muted">{hint}</div>}
    </div>
  );
}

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
    <article className="card p-5">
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
            <SourceTag source={lead.source} />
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
          {!lead.link && <Callout kind="warning">Chưa có link. Ở trang sản phẩm, thêm nơi đăng "Comment trả lời" và dán link affiliate.</Callout>}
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

export function RadarQueue() {
  const { leads, repliedToday, dailyLimit, scans, keywords } = useRadar();
  const [source, setSource] = useState<SourceId | null>(null);
  const latest = scans[0];
  const atLimit = repliedToday >= dailyLimit;
  const present = [...new Set(leads.map((l) => l.source))];
  const shown = source ? leads.filter((l) => l.source === source) : leads;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <Metric label="Chờ trả lời" hint={`Mục từ ${MIN_LEAD_SCORE} điểm, cao điểm xếp trước`}>{leads.length}</Metric>
        <Metric
          label="Đã trả lời hôm nay"
          hint={
            <div className="space-y-1.5">
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                <div
                  className={`h-full rounded-full transition-[width] duration-500 ${atLimit ? "bg-amber-500" : "bg-linear-to-r from-emerald-400 to-emerald-500"}`}
                  style={{ width: `${Math.min(100, (repliedToday / dailyLimit) * 100)}%` }}
                />
              </div>
              <p>
                Giới hạn {dailyLimit}/ngày ·{" "}
                <Link to="/radar/settings" className="text-brand-600 hover:underline dark:text-brand-300">đổi</Link>
              </p>
            </div>
          }
        >
          {repliedToday}
          <span className="text-base font-semibold text-fg-muted">/{dailyLimit}</span>
        </Metric>
        <Metric
          label="Lần quét gần nhất"
          aside={latest && <span className={`rounded-full px-2 text-[11px] leading-5 font-semibold ${TONES[SCAN_STATUS[latest.status].tone].soft}`}>{SCAN_STATUS[latest.status].label}</span>}
          hint={
            latest ? (
              <Link to={`/radar/scans/${latest.id}`} className="inline-flex items-center gap-0.5 text-brand-600 hover:underline dark:text-brand-300">
                {isLive(latest.status) ? "Theo dõi lần quét" : `${latest.found} mục mới · ${latest.qualified} đạt`} <ChevronRight size={13} />
              </Link>
            ) : (
              "Bấm Quét ngay để bắt đầu"
            )
          }
        >
          <span className="text-[22px]">{latest ? when(latest.createdAt).ago : "Chưa có"}</span>
        </Metric>
      </div>

      {atLimit && <Callout kind="warning" title="Đã tới giới hạn hôm nay">Trả lời quá nhiều trong một ngày dễ bị đánh spam. Nút Copy tạm khoá tới mai.</Callout>}

      {leads.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="Không có ai đang chờ trả lời"
          action={
            keywords.length === 0 ? (
              <Link to="/radar/settings" className="btn btn-primary">Thêm từ khoá</Link>
            ) : (
              latest && <Link to={`/radar/scans/${latest.id}`} className="btn">Xem kết quả lần quét gần nhất</Link>
            )
          }
        >
          Bài từ {MIN_LEAD_SCORE} điểm sẽ hiện ở đây kèm câu trả lời soạn sẵn. Mục điểm thấp hơn vẫn xem được trong Lịch sử quét.
        </EmptyState>
      ) : (
        <section className="space-y-4">
          {present.length > 1 && (
            <Segmented
              label="Lọc theo nguồn"
              value={source}
              onChange={setSource}
              items={[
                { key: null, label: "Tất cả", count: leads.length },
                ...present.map((id) => ({ key: id, label: SOURCE_LABELS[id], count: leads.filter((l) => l.source === id).length })),
              ]}
            />
          )}
          {shown.map((lead) => <LeadCard key={lead.id} lead={lead} atLimit={atLimit} />)}
        </section>
      )}
    </div>
  );
}
