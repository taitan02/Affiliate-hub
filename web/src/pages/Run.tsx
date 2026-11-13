import { useQuery } from "@tanstack/react-query";
import { Navigate, useParams } from "react-router";
import { STEP_LABELS, variantLabel } from "@shared/contract";
import { api } from "../api";
import { ProgressStrip, Steps } from "../components/Steps";
import { ANALYSIS, isLive, PRODUCTION, span } from "../components/Timing";
import { AbandonRun } from "../components/Lifecycle";
import { Callout, clock, ErrorState, PageHeader, useNow } from "../components/ui";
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
      <PageHeader
        crumb={data.productId}
        title={`${data.stage === "analyzing" ? "Đang phân tích footage" : "Đang sản xuất video"}${data.variantId && data.variantId !== data.productId ? ` · ${variantLabel(data.productId, data.variantId)}` : ""}`}
        description={`${data.settings.name}. Có thể rời trang này, tiến trình vẫn chạy và tự cập nhật.`}
        actions={<AbandonRun run={data} />}
      />

      <ProgressStrip
        title={current ? (STEP_LABELS[current.step] ?? current.step) : stuck ? "Có bước cần xử lý" : "Đang chờ tới lượt"}
        sub={
          <>
            {done}/{data.jobs.length} bước xong
            {elapsed !== null && <> · {phase.label}: <b className="font-mono text-fg tabular-nums">{clock(elapsed / 1000)}</b></>}
          </>
        }
        percent={percent}
        active={!!current}
        stuck={stuck}
      />

      <section className="card p-6">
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
