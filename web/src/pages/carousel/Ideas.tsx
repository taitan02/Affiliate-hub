import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, Lightbulb, LoaderCircle, RefreshCw, RotateCw, Sparkles, UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { BAND_LABELS, IDEA_FORMATS, type IdeaBatch, type IdeaFormat, type IdeaRequest, type MarketItem, type PriceBand } from "@shared/carousel";
import { Badge, Callout, EmptyState, ErrorState, Segmented, toast } from "../../components/ui";
import { when } from "../../components/Scans";
import { api } from "../../api";
import { carouselApi } from "./api";

const LIVE = new Set(["queued", "running"]);

function Chips<T extends string>({ items, value, onChange, label }: { items: { key: T; label: string; count?: number }[]; value: T[]; onChange: (v: T[]) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {items.map((item) => {
        const on = value.includes(item.key);
        return (
          <button key={item.key} type="button" aria-pressed={on} className={`chip ${on ? "chip-on" : ""}`} onClick={() => onChange(on ? value.filter((v) => v !== item.key) : [...value, item.key])}>
            {item.label}
            {item.count !== undefined && <span className="text-[10px] opacity-70 tabular-nums">{item.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

function IdeaForm({ items, busy }: { items: MarketItem[]; busy: boolean }) {
  const [form, setForm] = useState<IdeaRequest>({ direction: "", categories: [], bands: [], formats: [], count: 15 });
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const i of items) if (i.l3) counts.set(i.l3, (counts.get(i.l3) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]).map(([key, count]) => ({ key, label: key, count }));
  }, [items]);
  const matching = items.filter((i) => (!form.categories.length || form.categories.includes(i.l3)) && (!form.bands.length || (i.band && form.bands.includes(i.band)))).length;
  const start = useMutation({ mutationFn: () => carouselApi.startIdeas(form), onSuccess: () => toast("Claude đang lên ý tưởng…"), onError: (e) => toast(e.message, "error") });

  return (
    <section className="card p-5">
      <div className="mb-4 flex items-center gap-2">
        <Sparkles size={18} className="text-brand-500" />
        <h2 className="text-base font-bold">Lên danh sách ý tưởng</h2>
      </div>
      <label className="block">
        <span className="label">Hướng mong muốn</span>
        <textarea
          className="input min-h-24"
          placeholder="Ví dụ: nhắm sinh viên, giọng hài hước, tập trung sạc dự phòng và củ sạc, tránh ốp lưng. Muốn có series để người xem chờ phần sau."
          value={form.direction}
          onChange={(e) => setForm({ ...form, direction: e.target.value })}
        />
      </label>
      <div className="mt-4 space-y-4">
        <div>
          <span className="label">Dạng nội dung (bỏ trống để Claude tự chọn)</span>
          <Chips label="Dạng nội dung" items={(Object.keys(IDEA_FORMATS) as IdeaFormat[]).map((k) => ({ key: k, label: IDEA_FORMATS[k] }))} value={form.formats} onChange={(formats) => setForm({ ...form, formats })} />
        </div>
        <div>
          <span className="label">Danh mục (bỏ trống = tất cả)</span>
          <Chips label="Danh mục" items={categories} value={form.categories} onChange={(c) => setForm({ ...form, categories: c })} />
        </div>
        <div>
          <span className="label">Khoảng giá theo dữ liệu tham khảo (bỏ trống = tất cả)</span>
          <Chips label="Khoảng giá" items={BAND_LABELS.map((b) => ({ key: b, label: b }))} value={form.bands} onChange={(bands) => setForm({ ...form, bands: bands as PriceBand[] })} />
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="label">Số ý tưởng</span>
            <Segmented label="Số ý tưởng" items={[10, 15, 20].map((n) => ({ key: String(n), label: String(n) }))} value={String(form.count)} onChange={(v) => setForm({ ...form, count: Number(v) as 10 | 15 | 20 })} />
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-fg-muted">{matching} sản phẩm khớp bộ lọc</span>
            <button className="btn btn-primary h-11 px-5 text-sm" disabled={busy || start.isPending || matching === 0} onClick={() => start.mutate()}>
              {busy || start.isPending ? <LoaderCircle size={17} className="animate-spin" /> : <Lightbulb size={17} />}
              {busy ? "Đang lên ý tưởng…" : "Lên ý tưởng"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function Batch({ batch, items, latest, busy }: { batch: IdeaBatch; items: Map<string, MarketItem>; latest: boolean; busy: boolean }) {
  const navigate = useNavigate();
  const [feedback, setFeedback] = useState("");
  const more = useMutation({
    mutationFn: () => carouselApi.moreIdeas(batch.id, feedback),
    onSuccess: () => (setFeedback(""), toast("Đang lên danh sách khác…")),
    onError: (e) => toast(e.message, "error"),
  });
  const pick = useMutation({
    mutationFn: (index: number) => carouselApi.create(batch.id, index),
    onSuccess: ({ id }) => navigate(`/carousel/${id}`),
    onError: (e) => toast(e.message, "error"),
  });
  const retry = useMutation({ mutationFn: () => api.retry(batch.jobId!), onError: (e) => toast(e.message, "error") });
  const r = batch.request;
  const live = LIVE.has(batch.status);

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold">
            Danh sách #{batch.id} {batch.parentId && <span className="font-normal text-fg-muted">(lên lại từ #{batch.parentId})</span>}
          </h3>
          <p className="mt-0.5 text-xs text-fg-muted">
            {when(batch.createdAt).at}
            {r.direction && ` · "${r.direction.slice(0, 120)}${r.direction.length > 120 ? "…" : ""}"`}
            {r.formats.length > 0 && ` · ${r.formats.map((f) => IDEA_FORMATS[f]).join(", ")}`}
            {r.categories.length > 0 && ` · ${r.categories.join(", ")}`}
            {r.bands.length > 0 && ` · ${r.bands.join(", ")}`}
          </p>
          {batch.feedback && <p className="mt-1 text-xs text-fg-2">Góp ý: {batch.feedback}</p>}
        </div>
        {live && (
          <Badge tone="brand" pulse>
            {batch.status === "queued" ? "Đang chờ" : "Claude đang viết"}
          </Badge>
        )}
      </div>
      {(batch.status === "failed" || batch.status === "interrupted") && (
        <div className="mt-3 flex items-start gap-2">
          <div className="flex-1">
            <Callout kind="error" title="Lên ý tưởng lỗi">
              {batch.error}
            </Callout>
          </div>
          {batch.jobId && (
            <button className="btn h-9" onClick={() => retry.mutate()}>
              <RotateCw size={14} />
              Chạy lại
            </button>
          )}
        </div>
      )}
      {live && !batch.ideas && (
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-36 rounded-card" />
          ))}
        </div>
      )}
      {batch.ideas && (
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {batch.ideas.map((idea, i) => (
            <article key={i} className="flex min-w-0 flex-col rounded-xl border border-line bg-surface-2/40 p-4">
              <div className="flex items-center gap-2">
                <Badge tone="violet">{IDEA_FORMATS[idea.format]}</Badge>
                <span className="text-[11px] text-fg-muted">
                  {idea.itemIds.length} sản phẩm · ~{idea.slides} ảnh
                </span>
              </div>
              <h4 className="mt-2 text-[14px] leading-snug font-bold">{idea.title}</h4>
              <p className="mt-1 text-xs text-fg-2">{idea.angle}</p>
              <p className="mt-2 flex gap-1.5 text-xs text-emerald-700 dark:text-emerald-300">
                <UserPlus size={13} className="mt-0.5 shrink-0" />
                {idea.followReason}
              </p>
              <ul className="mt-2 space-y-0.5 text-[11px] text-fg-muted">
                {idea.itemIds.map((id) => (
                  <li key={id} className="truncate">
                    · {items.get(id)?.name ?? id}
                  </li>
                ))}
              </ul>
              <button className="btn mt-auto h-8 self-start" style={{ marginTop: 12 }} disabled={pick.isPending} onClick={() => pick.mutate(i)}>
                Chọn ý tưởng này
                <ArrowRight size={14} />
              </button>
            </article>
          ))}
        </div>
      )}
      {latest && batch.ideas && (
        <div className="mt-4 rounded-xl border border-dashed border-line p-3">
          <span className="label">Không có ý nào ưng? Góp ý rồi lên danh sách khác (không lặp lại ý cũ)</span>
          <div className="flex gap-2">
            <input className="input" placeholder="Ví dụ: ít so sánh hơn, thêm kiểu mẹo dùng, nhắm dân văn phòng" value={feedback} onChange={(e) => setFeedback(e.target.value)} />
            <button className="btn shrink-0" disabled={busy || more.isPending} onClick={() => more.mutate()}>
              <RefreshCw size={14} />
              Lên danh sách khác
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function CarouselIdeas() {
  const market = useQuery({ queryKey: ["market"], queryFn: carouselApi.market });
  const batches = useQuery({ queryKey: ["ideas"], queryFn: carouselApi.ideas });
  const items = useMemo(() => new Map((market.data?.items ?? []).map((i) => [i.itemId, i])), [market.data]);
  const error = market.error ?? batches.error;
  if (error) return <ErrorState error={error} onRetry={() => (void market.refetch(), void batches.refetch())} />;
  if (!market.data || !batches.data) return <div className="skeleton h-80 rounded-card" />;
  if (!market.data.items.length)
    return (
      <EmptyState
        icon={Lightbulb}
        title="Chưa có dữ liệu để lên ý tưởng"
        action={
          <Link to="/carousel/data" className="btn btn-primary">
            Nạp dữ liệu
          </Link>
        }
      >
        Kết nối tab Google Sheet danh sách sản phẩm ở tab Dữ liệu.
      </EmptyState>
    );
  const busy = batches.data.some((b) => LIVE.has(b.status));
  return (
    <div className="space-y-5">
      <IdeaForm items={market.data.items} busy={busy} />
      {batches.data.map((b, i) => (
        <Batch key={b.id} batch={b} items={items} latest={i === 0} busy={busy} />
      ))}
    </div>
  );
}
