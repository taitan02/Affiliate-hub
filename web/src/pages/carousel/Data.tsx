import { useMutation, useQuery } from "@tanstack/react-query";
import { ExternalLink, FileSpreadsheet, LoaderCircle, RotateCw, Save, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { CRITERIA, type Weights } from "@shared/carousel";
import { Badge, Callout, EmptyState, ErrorState, toast } from "../../components/ui";
import { when } from "../../components/Scans";
import { carouselApi } from "./api";

const PAGE = 100;

function WeightsEditor({ weights }: { weights: Weights }) {
  const [draft, setDraft] = useState(weights);
  const save = useMutation({ mutationFn: () => carouselApi.setWeights(draft), onSuccess: () => toast("Đã lưu trọng số."), onError: (e) => toast(e.message, "error") });
  const total = Object.values(draft).reduce((a, b) => a + b, 0);
  return (
    <section className="card p-5">
      <h2 className="text-sm font-bold">Trọng số điểm Tech Tiện</h2>
      <p className="mt-0.5 text-xs text-fg-muted">Điểm tổng = trung bình có trọng số các tiêu chí (thang 10). Tiêu chí thiếu dữ liệu tự bị bỏ ra.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-5">
        {CRITERIA.map((c) => (
          <label key={c.key} className="block">
            <span className="label">{c.label}</span>
            <input
              type="number"
              min={0}
              max={100}
              className="input tabular-nums"
              value={draft[c.key]}
              onChange={(e) => setDraft({ ...draft, [c.key]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
            />
          </label>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between">
        <span className={`text-xs ${total === 100 ? "text-fg-muted" : "text-amber-600"}`}>Tổng {total}% {total !== 100 && "(không bắt buộc bằng 100, app tự chia tỉ lệ)"}</span>
        <button className="btn h-8" disabled={save.isPending} onClick={() => save.mutate()}>
          <Save size={14} />
          Lưu trọng số
        </button>
      </div>
    </section>
  );
}

export function CarouselData() {
  const { data, error, refetch } = useQuery({ queryKey: ["market"], queryFn: carouselApi.market });
  const [url, setUrl] = useState("");
  const [q, setQ] = useState("");
  const [l3, setL3] = useState("");
  const [shown, setShown] = useState(PAGE);
  const source = useMutation({
    mutationFn: () => carouselApi.setSource(url),
    onSuccess: (load) => (setUrl(""), toast(`Đã nạp ${load.rows} sản phẩm.`)),
    onError: (e) => toast(e.message, "error"),
  });
  const reload = useMutation({
    mutationFn: carouselApi.reload,
    onSuccess: (l) => toast(`Nạp lại xong: ${l.rows} dòng, thêm ${l.added}, đổi ${l.changed}, bớt ${l.removed}.`),
    onError: (e) => toast(e.message, "error"),
  });

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const i of data?.items ?? []) counts.set(i.l3 || "Khác", (counts.get(i.l3 || "Khác") ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [data]);
  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data?.items ?? []).filter((i) => (!l3 || (i.l3 || "Khác") === l3) && (!needle || i.name.toLowerCase().includes(needle) || i.shop.toLowerCase().includes(needle)));
  }, [data, q, l3]);

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <div className="skeleton h-80 rounded-card" />;
  const last = data.loads[0];

  return (
    <div className="space-y-5">
      <section className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-bold">Nguồn dữ liệu tham khảo</h2>
            {data.source ? (
              <p className="mt-1 flex items-center gap-1.5 text-[13px] text-fg-2">
                <FileSpreadsheet size={15} className="text-emerald-600" />
                {data.source.title} · tab <b>{data.source.tab}</b>
                <a href={data.source.url} target="_blank" rel="noreferrer" className="text-fg-muted hover:text-fg" aria-label="Mở sheet">
                  <ExternalLink size={13} />
                </a>
              </p>
            ) : (
              <p className="mt-1 text-[13px] text-fg-muted">Chưa có. Dán link tab Google Sheet bên dưới (link có gid=…).</p>
            )}
            {last && (
              <p className="mt-1 text-xs text-fg-muted">
                Nạp gần nhất {when(last.createdAt).ago}
                {last.error ? <span className="text-rose-600"> · lỗi: {last.error}</span> : ` · ${last.rows} dòng, thêm ${last.added}, đổi ${last.changed}, bớt ${last.removed}`}
              </p>
            )}
          </div>
          {data.source && (
            <button className="btn btn-primary" disabled={reload.isPending} onClick={() => reload.mutate()}>
              {reload.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <RotateCw size={15} />}
              Nạp lại
            </button>
          )}
        </div>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            source.mutate();
          }}
        >
          <input className="input" placeholder="https://docs.google.com/spreadsheets/d/…/edit?gid=…" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button className="btn shrink-0" disabled={!url.trim() || source.isPending}>
            {source.isPending && <LoaderCircle size={14} className="animate-spin" />}
            {data.source ? "Đổi nguồn" : "Kết nối"}
          </button>
        </form>
        <div className="mt-3">
          <Callout kind="info">Dữ liệu này chỉ để tham khảo khi lên ý tưởng. Nội dung bài không bao giờ nhắc nguồn, số liệu hay tên nền tảng; giá trên slide luôn là khoảng giá.</Callout>
        </div>
      </section>

      <WeightsEditor key={JSON.stringify(data.weights)} weights={data.weights} />

      {data.items.length === 0 ? (
        <EmptyState icon={FileSpreadsheet} title="Chưa có sản phẩm">
          Kết nối tab Google Sheet để app đọc danh sách sản phẩm.
        </EmptyState>
      ) : (
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-4">
            <label className="relative min-w-60 flex-1">
              <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-fg-muted" />
              <input className="input pl-9" placeholder="Tìm tên sản phẩm, shop" value={q} onChange={(e) => (setQ(e.target.value), setShown(PAGE))} />
            </label>
            <select className="input w-auto" value={l3} onChange={(e) => (setL3(e.target.value), setShown(PAGE))}>
              <option value="">Tất cả danh mục ({data.items.length})</option>
              {categories.map(([c, n]) => (
                <option key={c} value={c}>
                  {c} ({n})
                </option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-2 text-left text-xs text-fg-muted">
                <tr>
                  <th className="px-4 py-2 font-semibold">#</th>
                  <th className="px-4 py-2 font-semibold">Sản phẩm</th>
                  <th className="px-4 py-2 font-semibold">Danh mục</th>
                  <th className="px-4 py-2 font-semibold">Khoảng giá (sheet)</th>
                  <th className="px-4 py-2 font-semibold">Shop</th>
                </tr>
              </thead>
              <tbody>
                {items.slice(0, shown).map((i) => (
                  <tr key={i.itemId} className="border-t border-line">
                    <td className="px-4 py-2 text-fg-muted tabular-nums">{i.rank}</td>
                    <td className="max-w-md px-4 py-2">
                      <a href={i.url} target="_blank" rel="noreferrer" className="line-clamp-2 hover:underline">
                        {i.name}
                      </a>
                    </td>
                    <td className="px-4 py-2 text-xs text-fg-2">{i.l3}</td>
                    <td className="px-4 py-2">{i.band ? <Badge tone="slate">{i.band}</Badge> : <span className="text-fg-muted">–</span>}</td>
                    <td className="px-4 py-2 text-xs text-fg-2">{i.shop}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {items.length > shown && (
            <div className="border-t border-line p-3 text-center">
              <button className="btn h-8" onClick={() => setShown(shown + PAGE)}>
                Xem thêm ({items.length - shown})
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
