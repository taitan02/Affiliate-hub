import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Sparkles } from "lucide-react";
import { Link, Navigate, useParams } from "react-router";
import { STEP_LABELS } from "@shared/contract";
import { api } from "../api";
import { Steps } from "../components/Steps";
import { ANALYSIS, isLive, PRODUCTION, span } from "../components/Timing";
import { Callout, clock, ErrorState, useNow } from "../components/ui";
import { Options } from "./Options";

export function RunPage() {
  const { id = "" } = useParams();
  const { data, error, refetch } = useQuery({ queryKey: ["run", id], queryFn: () => api.run(id) });
  const now = useNow(data ? isLive(data.jobs) : false);
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) {
    return (
      <div className="space-y-4">
        <div className="skeleton h-9 w-72" />
        <div className="skeleton h-72 rounded-card" />
      </div>
    );
  }
  if (data.stage === "review" || data.stage === "done" || data.stage === "rendering") {
    return <Navigate to={`/products/${data.productId}`} replace />;
  }
  if (data.stage === "choosing") return <Options run={data} />;

  const done = data.jobs.filter((j) => j.status === "done").length;
  const current = data.jobs.find((j) => j.status === "running");
  const stuck = data.jobs.some((j) => j.status === "failed" || j.status === "interrupted");
  const percent = data.jobs.length ? Math.round((done / data.jobs.length) * 100) : 0;
  const phase = data.stage === "analyzing" ? ANALYSIS : PRODUCTION;
  const elapsed = span(data.jobs.filter((j) => phase.steps.includes(j.step)), now);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <nav className="mb-2 flex items-center gap-1 text-xs text-fg-muted">
          <Link to="/" className="hover:text-fg">Video</Link>
          <ChevronRight size={13} />
          <span className="font-mono">{data.productId}</span>
        </nav>
        <h1 className="text-[26px] leading-[34px] font-bold">{data.stage === "analyzing" ? "Đang phân tích footage" : "Đang sản xuất video"}</h1>
        <p className="mt-1 text-[13px] text-fg-2">
          {data.settings.name}. Có thể rời trang này, tiến trình vẫn chạy và tự cập nhật.
        </p>
      </div>

      <section className="card p-6">
        <div className="mb-4 flex items-center gap-4">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-brand-500 to-violet-600 text-white shadow-brand">
            <Sparkles size={20} className={current ? "animate-pulse-soft" : ""} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{current ? (STEP_LABELS[current.step] ?? current.step) : stuck ? "Có bước cần xử lý" : "Đang chờ tới lượt"}</p>
            <p className="text-xs text-fg-muted">
              {done}/{data.jobs.length} bước xong
              {elapsed !== null && <> · {phase.label}: <b className="font-mono text-fg tabular-nums">{clock(elapsed / 1000)}</b></>}
            </p>
          </div>
          <span className="font-mono text-2xl font-bold text-brand-600 tabular-nums dark:text-brand-300">{percent}%</span>
        </div>
        <div className="mb-5 h-2 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full rounded-full bg-linear-to-r from-brand-500 via-violet-500 to-fuchsia-500 transition-[width] duration-700 ease-out" style={{ width: `${percent}%` }} />
        </div>
        {stuck && (
          <div className="mb-4">
            <Callout kind="error" title="Pipeline đang dừng">Xem lỗi ở bước bên dưới, sửa nguyên nhân rồi bấm Chạy lại.</Callout>
          </div>
        )}
        <Steps jobs={data.jobs} />
      </section>
    </div>
  );
}
