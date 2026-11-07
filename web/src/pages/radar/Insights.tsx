import { MessageCircleQuestion, TrendingUp } from "lucide-react";
import { MIN_LEAD_SCORE } from "@shared/contract";
import { EmptyState } from "../../components/ui";
import { useRadar } from "./Layout";

export function RadarInsights() {
  const { trends, topics } = useRadar();
  const topViews = Math.max(1, ...trends.map((t) => t.views));
  const topCount = Math.max(1, ...topics.map((t) => t.count));

  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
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
