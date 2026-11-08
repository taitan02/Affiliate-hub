import { useQuery } from "@tanstack/react-query";
import { Timer } from "lucide-react";
import { STEP_LABELS, type Job } from "@shared/contract";
import { api } from "../api";
import { clock, useNow } from "./ui";

export const ANALYSIS = { label: "Phân tích", steps: ["inspect", "transcribe", "analyze", "samples"] };
export const PRODUCTION = { label: "Sản xuất", steps: ["enhance", "brighten", "write-json", "matte", "voice", "music", "check"] };
const PHASES = [
  ANALYSIS,
  PRODUCTION,
  { label: "Sửa theo yêu cầu", steps: ["revise"] },
  { label: "Render", steps: ["render"] },
];
// Flag a step this many times slower than its usual time, once there are enough runs to know "usual".
const SLOW = 1.5;
const MIN_SAMPLES = 3;

// Queued steps behind a failed one are not moving, so they do not keep the clock going.
export const isLive = (jobs: Job[]) =>
  jobs.some((j) => j.status === "running") || (jobs.some((j) => j.status === "queued") && !jobs.some((j) => j.status === "failed" || j.status === "interrupted"));

/** Wall time from the first job queued to the last one finished, or to now while any is still going. */
export function span(jobs: Job[], now: number) {
  const starts = jobs.map((j) => j.createdAt ?? j.startedAt).filter((t) => t !== null);
  if (starts.length === 0) return null;
  const end = isLive(jobs) ? now : Math.max(...jobs.map((j) => j.finishedAt ?? 0));
  return end - Math.min(...starts);
}

// Every attempt counts, failed ones included: that is the machine time the step really cost.
function busy(job: Job, now: number) {
  const past = job.attempts.length > 0 ? job.attempts.reduce((sum, a) => sum + (a.finishedAt ? a.finishedAt - a.startedAt : 0), 0) : job.startedAt && job.finishedAt ? job.finishedAt - job.startedAt : 0;
  return past + (job.status === "running" && job.startedAt ? now - job.startedAt : 0);
}

/** Where the time of one run went: per phase, per step against its usual time, and how long it waited on you. */
export function Timing({ jobs }: { jobs: Job[] }) {
  const { data: stats } = useQuery({ queryKey: ["step-stats"], queryFn: api.stepStats });
  const now = useNow(isLive(jobs));
  const sorted = [...jobs].sort((a, b) => a.id - b.id);
  const usual = new Map((stats ?? []).map((s) => [s.step, s]));

  const phases = PHASES.map((phase) => {
    const list = sorted.filter((j) => phase.steps.includes(j.step));
    const failures = list.reduce((sum, j) => sum + j.attempts.filter((a) => a.status === "failed" || a.status === "interrupted").length, 0);
    return { label: phase.label, list, failures, ms: list.reduce((sum, j) => sum + busy(j, now), 0) };
  }).filter((p) => p.list.length > 0);

  const analysed = sorted.filter((j) => ANALYSIS.steps.includes(j.step) && j.finishedAt).at(-1)?.finishedAt;
  const produced = sorted.find((j) => PRODUCTION.steps.includes(j.step))?.createdAt;
  const choosing = analysed && produced && produced > analysed ? produced - analysed : null;
  const total = span(sorted, now);

  return (
    <section className="card p-6">
      <h2 className="mb-4 flex items-center gap-2 text-base font-bold">
        <Timer size={18} className="text-violet-500" /> Thời gian xử lý
        {total !== null && <span className="ml-auto text-xs font-normal text-fg-muted">Từ lúc tạo: <b className="font-mono text-fg tabular-nums">{clock(total / 1000)}</b></span>}
      </h2>

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {phases.map((p) => (
          <div key={p.label} className="rounded-[10px] bg-surface-2 px-3.5 py-3">
            <p className="text-xs text-fg-muted">{p.label}</p>
            <p className="font-mono text-lg font-bold tabular-nums">{clock(p.ms / 1000)}</p>
            <p className={`text-[11px] ${p.failures ? "text-rose-600 dark:text-rose-400" : "text-fg-muted"}`}>
              {p.list.length} bước{p.failures > 0 && ` · ${p.failures} lần lỗi`}
            </p>
          </div>
        ))}
        {choosing !== null && (
          <div className="rounded-[10px] bg-surface-2 px-3.5 py-3" title="Từ lúc phân tích xong tới lúc bấm sản xuất">
            <p className="text-xs text-fg-muted">Chờ bạn chọn option</p>
            <p className="font-mono text-lg font-bold text-fg-2 tabular-nums">{clock(choosing / 1000)}</p>
          </div>
        )}
      </div>

      <div className="hidden grid-cols-[minmax(0,1fr)_80px_96px_76px] gap-3 border-b border-line pb-2 text-[11px] font-semibold tracking-wide text-fg-muted uppercase sm:grid">
        <span>Bước</span>
        <span className="text-right">Lần này</span>
        <span className="text-right" title="Trung vị 20 lần chạy xong gần nhất">Thường mất</span>
        <span className="text-right" title="Số lần lỗi hoặc bị ngắt của bước này qua mọi lần chạy">Lỗi (tổng)</span>
      </div>
      <ul className="divide-y divide-line-subtle">
        {sorted.map((job) => {
          const stat = usual.get(job.step);
          const ms = job.startedAt ? (job.finishedAt ?? (job.status === "running" ? now : null)) : null;
          const took = ms !== null && job.startedAt ? ms - job.startedAt : null;
          const slow = took !== null && stat?.typicalMs && stat.done >= MIN_SAMPLES && took > stat.typicalMs * SLOW;
          return (
            <li key={job.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-2 text-[13px] sm:grid-cols-[minmax(0,1fr)_80px_96px_76px]">
              <span className="min-w-0 truncate">{STEP_LABELS[job.step] ?? job.step}</span>
              <span className={`text-right font-mono tabular-nums ${slow ? "font-semibold text-amber-600 dark:text-amber-400" : ""}`} title={slow ? "Chậm hơn hẳn thường lệ" : undefined}>
                {took !== null ? clock(took / 1000) : "–"}
              </span>
              <span className="hidden text-right font-mono text-fg-muted tabular-nums sm:block">{stat?.typicalMs ? clock(stat.typicalMs / 1000) : "–"}</span>
              <span className={`hidden text-right tabular-nums sm:block ${stat?.failures ? "text-rose-600 dark:text-rose-400" : "text-fg-muted"}`}>{stat?.failures ?? 0}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
