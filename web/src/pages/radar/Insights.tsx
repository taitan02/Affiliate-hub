import { CircleDollarSign, MessageCircleQuestion, PackageSearch, TrendingUp } from "lucide-react";
import { useState } from "react";
import { INTENT_LABELS, MIN_LEAD_SCORE, SOURCE_LABELS, type LeadIntent, type RadarOverview, type SourceId } from "@shared/contract";
import { vnd } from "../../components/Posts";
import { SourceLogo } from "../../components/Sources";
import { EmptyState, Segmented } from "../../components/ui";
import { useRadar } from "./Layout";

type Dimension = keyof RadarOverview["stats"];

const DIMENSIONS: Record<Dimension, { label: string; name: (key: string) => string }> = {
  source: { label: "Nguồn", name: (key) => SOURCE_LABELS[key as SourceId] },
  intent: { label: "Nhu cầu", name: (key) => INTENT_LABELS[key as LeadIntent] },
  keyword: { label: "Từ khoá", name: (key) => key },
};

function Performance() {
  const { stats } = useRadar();
  const [by, setBy] = useState<Dimension>("source");
  const dimension = DIMENSIONS[by];
  const rows = stats[by];
  const tracked = rows.reduce((sum, r) => sum + r.tracked, 0);

  return (
    <section className="card overflow-hidden xl:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3 p-6 pb-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold">
            <CircleDollarSign size={18} className="text-emerald-500" /> Cái gì ra đơn
          </h2>
          <p className="mt-0.5 text-xs text-fg-muted">
            Đơn chỉ tính được cho câu trả lời gửi kèm link riêng của mục đó, sau khi nhập CSV ở trang Link. Hiện có {tracked} câu trả lời như vậy.
          </p>
        </div>
        <Segmented label="Gom theo" value={by} onChange={setBy} items={(Object.keys(DIMENSIONS) as Dimension[]).map((key) => ({ key, label: DIMENSIONS[key].label }))} />
      </div>
      {rows.length === 0 ? (
        <div className="px-6 pb-6">
          <EmptyState icon={CircleDollarSign} title="Chưa có dữ liệu">
            {by === "source" ? "Quét để có số liệu theo nguồn." : by === "intent" ? "Các mục chấm sau bản này mới có loại nhu cầu." : "Các mục tìm được sau bản này mới ghi lại từ khoá."}
          </EmptyState>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-surface-2 text-left text-xs text-fg-muted">
              <tr>
                <th className="py-2.5 pr-3 pl-6 font-semibold">{dimension.label}</th>
                <th className="pr-3 text-right font-semibold">Tìm thấy</th>
                <th className="pr-3 text-right font-semibold">Từ {MIN_LEAD_SCORE} điểm</th>
                <th className="pr-3 text-right font-semibold">Đã trả lời</th>
                <th className="pr-3 text-right font-semibold">Có link riêng</th>
                <th className="pr-3 text-right font-semibold">Đơn</th>
                <th className="pr-6 text-right font-semibold">Hoa hồng</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {rows.map((r) => (
                <tr key={r.key} className="h-12 transition-colors hover:bg-surface-2">
                  <td className="max-w-72 truncate pr-3 pl-6 font-medium">
                    <span className="flex items-center gap-2">
                      {by === "source" && <SourceLogo source={r.key as SourceId} size={14} />}
                      {dimension.name(r.key)}
                    </span>
                  </td>
                  <td className="pr-3 text-right tabular-nums">{r.found}</td>
                  <td className="pr-3 text-right tabular-nums">{r.qualified}</td>
                  <td className="pr-3 text-right tabular-nums">{r.replied}</td>
                  <td className="pr-3 text-right text-fg-muted tabular-nums">{r.tracked}</td>
                  <td className="pr-3 text-right tabular-nums">{r.orders}</td>
                  <td className="pr-6 text-right font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">{vnd(r.commission)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Gaps() {
  const { gaps } = useRadar();
  return (
    <section className="card p-6 xl:col-span-2">
      <h2 className="flex items-center gap-2 text-base font-bold">
        <PackageSearch size={18} className="text-amber-500" /> Nhu cầu chưa có sản phẩm
      </h2>
      <p className="mt-0.5 mb-4 text-xs text-fg-muted">
        Người thật đang cần nhưng chưa video nào của kênh đáp ứng. Món được hỏi nhiều là ứng viên cho video tiếp theo.
      </p>
      {gaps.length === 0 ? (
        <EmptyState icon={PackageSearch} title="Chưa thấy khoảng trống">Mục từ {MIN_LEAD_SCORE} điểm mà không khớp sản phẩm nào sẽ gom ở đây.</EmptyState>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {gaps.map((g) => (
            <li key={g.topic} className="rounded-xl border border-line p-4">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{g.topic}</span>
                {g.sources.map((s) => <SourceLogo key={s} source={s} size={14} />)}
                <span className="shrink-0 text-xs font-semibold text-amber-600 tabular-nums dark:text-amber-300">{g.count} lần</span>
              </div>
              <ul className="mt-2 space-y-1.5">
                {g.samples.map((text) => (
                  <li key={text} className="line-clamp-2 border-l-2 border-line pl-2.5 text-xs leading-5 text-fg-2">{text}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function RadarInsights() {
  const { trends, topics } = useRadar();
  const topViews = Math.max(1, ...trends.map((t) => t.views));
  const topCount = Math.max(1, ...topics.map((t) => t.count));

  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
      <Performance />
      <Gaps />

      <section className="card p-6">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <TrendingUp size={18} className="text-cyan-500" /> Xu hướng từ khoá
        </h2>
        <p className="mt-0.5 mb-4 text-xs text-fg-muted">Video YouTube 90 ngày gần nhất theo từng từ khoá, xếp theo tổng lượt xem.</p>
        {trends.length === 0 ? (
          <EmptyState icon={TrendingUp} title="Chưa có dữ liệu">Bật nguồn YouTube rồi quét để thấy từ khoá nào đang có nhiều người xem.</EmptyState>
        ) : (
          <ul className="space-y-3.5">
            {trends.map((t) => (
              <li key={t.keyword}>
                <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="truncate font-medium">{t.keyword}</span>
                  <span className="shrink-0 text-xs text-fg-muted tabular-nums">
                    <b className="text-fg">{t.views.toLocaleString("vi-VN")}</b> view · {t.recent} video tuần này
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full bg-linear-to-r from-cyan-400 to-cyan-500" style={{ width: `${(t.views / topViews) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-6">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <MessageCircleQuestion size={18} className="text-pink-500" /> Câu hỏi lặp lại
        </h2>
        <p className="mt-0.5 mb-4 text-xs text-fg-muted">Chủ đề của các mục từ {MIN_LEAD_SCORE} điểm. Câu hỏi lặp nhiều là ý tưởng tốt để làm video.</p>
        {topics.length === 0 ? (
          <EmptyState icon={MessageCircleQuestion} title="Chưa có câu hỏi nào">Khi có mục đạt điểm, chủ đề Claude ghi lại sẽ gom ở đây.</EmptyState>
        ) : (
          <ul className="space-y-3.5">
            {topics.map((t) => (
              <li key={t.topic}>
                <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="truncate">{t.topic}</span>
                  <span className="shrink-0 text-xs font-semibold text-pink-600 tabular-nums dark:text-pink-300">{t.count} lần</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full bg-linear-to-r from-pink-400 to-pink-500" style={{ width: `${(t.count / topCount) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
