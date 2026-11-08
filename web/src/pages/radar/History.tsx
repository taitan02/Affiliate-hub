import { ChevronRight, History } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { MIN_LEAD_SCORE } from "@shared/contract";
import { duration, isLive, SCAN_STATUS, SourceCounts, when } from "../../components/Scans";
import { Badge, EmptyState, useNow } from "../../components/ui";
import { useRadar } from "./Layout";

const PAGE = 10;
const COLUMNS = "lg:grid-cols-[160px_minmax(0,1fr)_150px_110px_16px]";

export function RadarHistory() {
  const { scans } = useRadar();
  const [all, setAll] = useState(false);
  const shown = all ? scans : scans.slice(0, PAGE);
  const now = useNow(shown.some((s) => isLive(s.status)));

  if (scans.length === 0) {
    return <EmptyState icon={History} title="Chưa quét lần nào">Mỗi lần bấm Quét ngay sẽ được lưu ở đây cùng từ khoá, nguồn và kết quả.</EmptyState>;
  }

  return (
    <section className="card overflow-hidden">
      <div className={`hidden gap-4 border-b border-line bg-surface-2 px-5 py-2.5 text-[11px] font-semibold tracking-wide text-fg-muted uppercase lg:grid ${COLUMNS}`}>
        <span>Thời gian</span>
        <span>Từ khoá và nguồn</span>
        <span className="text-right">Kết quả</span>
        <span>Trạng thái</span>
        <span />
      </div>
      <ul className="divide-y divide-line-subtle">
        {shown.map((scan) => {
          const { at, ago } = when(scan.createdAt);
          const status = SCAN_STATUS[scan.status];
          const took = duration(scan, now);
          return (
            <li key={scan.id}>
              <Link
                to={`/radar/scans/${scan.id}`}
                className={`group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3.5 transition-colors hover:bg-surface-2 ${COLUMNS}`}
              >
                <div>
                  <p className="text-[13px] font-semibold tabular-nums">{at}</p>
                  <p className="text-xs text-fg-muted">
                    {ago}
                    {took && ` · ${took}`}
                  </p>
                </div>
                <div className="col-span-2 row-start-2 min-w-0 space-y-1.5 lg:col-span-1 lg:row-start-auto">
                  <p className="truncate text-[13px] text-fg-2" title={scan.keywords.join(", ")}>
                    {scan.keywords.length > 0 ? scan.keywords.join(" · ") : <span className="text-fg-muted italic">Không ghi lại từ khoá</span>}
                  </p>
                  <SourceCounts scan={scan} />
                </div>
                <p className="hidden text-right text-xs text-fg-muted tabular-nums lg:block" title={`Mục mới / mục từ ${MIN_LEAD_SCORE} điểm`}>
                  <b className="text-[13px] text-fg">{scan.found}</b> mới
                  <span className="mx-1.5">·</span>
                  <b className={`text-[13px] ${scan.qualified > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-fg"}`}>{scan.qualified}</b> đạt
                </p>
                <span className="justify-self-end lg:justify-self-start">
                  <Badge tone={status.tone} pulse={isLive(scan.status)}>{status.label}</Badge>
                </span>
                <ChevronRight size={16} className="hidden text-fg-muted transition-transform group-hover:translate-x-0.5 lg:block" />
              </Link>
            </li>
          );
        })}
      </ul>
      {scans.length > PAGE && (
        <button className="w-full cursor-pointer border-t border-line py-3 text-[13px] font-medium text-fg-2 transition-colors hover:bg-surface-2 hover:text-fg" onClick={() => setAll(!all)}>
          {all ? "Thu gọn" : `Xem thêm ${scans.length - PAGE} lần quét`}
        </button>
      )}
    </section>
  );
}
