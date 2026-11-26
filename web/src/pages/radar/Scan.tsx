import { useQuery } from "@tanstack/react-query";
import { CircleSlash, Clock, ExternalLink, Hourglass, ListChecks, SearchCheck, SearchX, Target, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { MIN_LEAD_SCORE, SOURCE_IDS, SOURCE_LABELS, type Lead, type ScanDetail } from "@shared/contract";
import { api } from "../../api";
import { duration, isLive, LiveScan, PostedAt, SCAN_STATUS, scoreTone, when } from "../../components/Scans";
import { SourceLogo, SourceTag } from "../../components/Sources";
import { Steps } from "../../components/Steps";
import { Badge, Callout, EmptyState, ErrorState, PageHeader, Segmented, StatTile, type Tone, TONES, useNow } from "../../components/ui";

type Filter = "qualified" | "below" | "unscored" | "all";

const FILTERS: Record<Filter, { label: string; test: (lead: Lead) => boolean }> = {
  qualified: { label: `Đạt từ ${MIN_LEAD_SCORE} điểm`, test: (l) => l.score !== null && l.score >= MIN_LEAD_SCORE },
  below: { label: `Dưới ${MIN_LEAD_SCORE} điểm`, test: (l) => l.score !== null && l.score < MIN_LEAD_SCORE },
  unscored: { label: "Chưa chấm", test: (l) => l.score === null },
  all: { label: "Tất cả", test: () => true },
};

function leadState(lead: Lead): { label: string; tone: Tone } {
  if (lead.status === "replied") return { label: "Đã trả lời", tone: "emerald" };
  if (lead.status === "dismissed") return { label: "Đã bỏ qua", tone: "slate" };
  if (lead.score === null) return { label: "Chờ chấm", tone: "slate" };
  return lead.score >= MIN_LEAD_SCORE ? { label: "Trong hàng đợi", tone: "blue" } : { label: "Không vào hàng đợi", tone: "slate" };
}

function LeadRow({ lead }: { lead: Lead }) {
  const [open, setOpen] = useState(false);
  const state = leadState(lead);
  const long = lead.body.length > 220;

  return (
    <li className="flex gap-4 py-4">
      <span
        title="Điểm phù hợp do Claude chấm"
        className={`flex size-10 shrink-0 items-center justify-center rounded-[10px] text-sm font-bold tabular-nums ${TONES[scoreTone(lead.score)].icon}`}
      >
        {lead.score ?? "–"}
      </span>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-fg-muted">
          <SourceTag source={lead.source} />
          <PostedAt lead={lead} />
          {lead.topic && <span className="font-semibold text-fg">{lead.topic}</span>}
          {lead.productId && (
            <Link className="font-mono text-brand-600 hover:underline dark:text-brand-300" to={`/products/${lead.productId}`}>{lead.productId}</Link>
          )}
          <span className="ml-auto flex items-center gap-2">
            <Badge tone={state.tone}>{state.label}</Badge>
            {lead.url && (
              <a href={lead.url} target="_blank" rel="noopener noreferrer" className="btn h-7 px-2 text-xs" aria-label="Mở bài gốc">
                <ExternalLink size={13} /> Mở bài
              </a>
            )}
          </span>
        </div>
        {lead.context && <p className="truncate text-xs text-fg-muted">{lead.context}</p>}
        <p className={`text-[13px] leading-[21px] whitespace-pre-wrap ${open ? "" : "line-clamp-3"}`}>
          {lead.author && <span className="font-semibold text-fg-2">{lead.author}: </span>}
          {lead.body}
        </p>
        {(long || lead.draft) && (
          <button className="cursor-pointer text-xs font-medium text-brand-600 hover:underline dark:text-brand-300" onClick={() => setOpen(!open)}>
            {open ? "Thu gọn" : lead.draft ? "Xem đầy đủ và câu trả lời soạn sẵn" : "Xem đầy đủ"}
          </button>
        )}
        {open && lead.draft && (
          <blockquote className="animate-fade-in border-l-2 border-cyan-400 bg-surface-2 py-2 pr-3 pl-3.5 text-[13px] leading-[21px] whitespace-pre-wrap text-fg-2">
            {lead.draft}
          </blockquote>
        )}
      </div>
    </li>
  );
}

function Participants({ scan }: { scan: ScanDetail }) {
  const unrecorded = scan.sources.length === 0 && scan.keywords.length === 0;
  return (
    <section className="card space-y-5 p-6">
      <h2 className="text-base font-bold">Tham gia</h2>
      <div>
        <p className="label">Từ khoá</p>
        {scan.keywords.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {scan.keywords.map((k) => <span key={k} className="chip chip-on cursor-default">{k}</span>)}
          </div>
        ) : (
          <p className="text-xs text-fg-muted">Lần quét này có từ trước khi app lưu từ khoá.</p>
        )}
      </div>
      <div>
        <p className="label">Nguồn</p>
        {unrecorded && <p className="mb-2 text-xs text-fg-muted">Lần quét cũ, app chưa ghi lại nguồn tham gia.</p>}
        <ul className="space-y-1.5">
          {SOURCE_IDS.map((id) => {
            const row = scan.sources.find((s) => s.source === id);
            return (
              <li key={id} className={`flex items-start gap-3 rounded-[10px] border px-3 py-2.5 ${row ? (row.error ? "border-rose-200 dark:border-rose-500/30" : "border-line") : "border-dashed border-line"}`}>
                <span className={`flex size-7 shrink-0 items-center justify-center rounded-lg border ${row ? "border-line bg-white text-fg dark:bg-white/10" : "border-transparent bg-surface-2 text-fg-muted"}`}>
                  <SourceLogo source={id} size={16} muted={!row} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className={`text-[13px] font-medium ${row ? "" : "text-fg-muted"}`}>{SOURCE_LABELS[id]}</p>
                  {row?.error && <p className="mt-0.5 text-xs break-words text-rose-600 dark:text-rose-400">{row.error}</p>}
                </div>
                <span className="shrink-0 pt-0.5 text-xs text-fg-muted tabular-nums">
                  {row ? (row.error ? "Lỗi" : <><b className="text-fg">{row.found}</b> mục mới</>) : "Không tham gia"}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

export function RadarScanDetail() {
  const { id = "" } = useParams();
  const { data, error, refetch } = useQuery({ queryKey: ["radar-scan", id], queryFn: () => api.scanDetail(id) });
  const [picked, setPicked] = useState<Filter | null>(null);
  const now = useNow(data ? isLive(data.status) : false);

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) {
    return (
      <div className="space-y-6">
        <div className="skeleton h-16 w-80" />
        <div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-24 rounded-card" />)}</div>
        <div className="skeleton h-96 rounded-card" />
      </div>
    );
  }

  const status = SCAN_STATUS[data.status];
  const { at, ago } = when(data.createdAt);
  const took = duration(data, now);
  const counts = Object.fromEntries((Object.keys(FILTERS) as Filter[]).map((f) => [f, data.leads.filter(FILTERS[f].test).length])) as Record<Filter, number>;
  const filter = picked ?? (counts.qualified > 0 ? "qualified" : "all");
  const tabs = (Object.keys(FILTERS) as Filter[]).filter((f) => f !== "unscored" || counts.unscored > 0);
  const shown = data.leads.filter(FILTERS[filter].test);
  const replied = data.leads.filter((l) => l.status === "replied").length;
  const tiles: { icon: LucideIcon; label: string; value: number; tone: Tone; hint: string }[] = [
    { icon: SearchCheck, label: "Mục mới tìm được", value: data.found, tone: "blue", hint: "Không tính bài đã thấy" },
    { icon: Target, label: `Đạt từ ${MIN_LEAD_SCORE} điểm`, value: data.qualified, tone: "emerald", hint: "Vào hàng đợi trả lời" },
    { icon: CircleSlash, label: `Dưới ${MIN_LEAD_SCORE} điểm`, value: counts.below, tone: "slate", hint: "Bán hàng, lạc đề" },
    data.unscored > 0
      ? { icon: Hourglass, label: "Chưa chấm", value: data.unscored, tone: "amber", hint: "Chấm ở lần quét sau" }
      : { icon: ListChecks, label: "Đã trả lời", value: replied, tone: "violet", hint: "Từ lần quét này" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        parent={{ to: "/radar/scans", label: "Lịch sử quét" }}
        crumb={`Lần quét #${data.id}`}
        title={`Lần quét lúc ${at}`}
        description={
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{ago}</span>
            {took && (
              <span className="inline-flex items-center gap-1">
                <Clock size={13} /> chạy {took}
              </span>
            )}
          </span>
        }
        actions={<Badge tone={status.tone} pulse={isLive(data.status)}>{status.label}</Badge>}
      />

      {isLive(data.status) && <LiveScan scan={data} jobs={data.jobs} linked={false} />}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {tiles.map((t) => <StatTile key={t.label} {...t} />)}
      </div>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="card p-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold">Kết quả</h2>
            {data.leads.length > 0 && (
              <Segmented label="Lọc theo điểm" value={filter} onChange={setPicked} items={tabs.map((f) => ({ key: f, label: FILTERS[f].label, count: counts[f] }))} />
            )}
          </div>
          {data.leads.length === 0 ? (
            isLive(data.status) ? (
              <EmptyState icon={Hourglass} title="Đang quét">Mục tìm được sẽ hiện ở đây ngay khi từng nguồn quét xong.</EmptyState>
            ) : (
              <EmptyState icon={SearchX} title="Lần quét này không có mục mới">
                Bài đã thấy ở các lần quét trước không được tính lại. Thử thêm từ khoá dạng câu hỏi như "quạt mini nào mát" để gặp người đang hỏi mua.
              </EmptyState>
            )
          ) : shown.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-fg-muted">Không có mục nào trong nhóm này.</p>
          ) : (
            <>
              {filter === "below" && (
                <div className="mt-3">
                  <Callout kind="info">Các mục này không vào hàng đợi trả lời. Xem lý do qua chủ đề Claude ghi lại; nếu toàn bài bán hàng, đổi từ khoá sang dạng câu hỏi.</Callout>
                </div>
              )}
              <ul className="divide-y divide-line-subtle">
                {shown.map((lead) => <LeadRow key={lead.id} lead={lead} />)}
              </ul>
            </>
          )}
        </section>

        <div className="space-y-6">
          <Participants scan={data} />
          <section className="card p-6">
            <h2 className="mb-3 text-base font-bold">Các bước và nhật ký</h2>
            {data.jobs.length > 0 ? <Steps jobs={data.jobs} keepLog /> : <p className="text-xs text-fg-muted">Không còn nhật ký của lần quét này.</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
