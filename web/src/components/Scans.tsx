import { useMutation } from "@tanstack/react-query";
import { ChevronRight, LoaderCircle, Square } from "lucide-react";
import { Link } from "react-router";
import { MIN_LEAD_SCORE, SOURCE_LABELS, STEP_LABELS, type Job, type JobStatus, type ScanSummary } from "@shared/contract";
import { api } from "../api";
import { SourceLogo } from "./Sources";
import { clock, type Tone } from "./ui";

export const SCAN_STATUS: Record<JobStatus, { label: string; tone: Tone }> = {
  queued: { label: "Đang chờ", tone: "slate" },
  running: { label: "Đang quét", tone: "brand" },
  done: { label: "Xong", tone: "emerald" },
  failed: { label: "Lỗi", tone: "rose" },
  interrupted: { label: "Bị ngắt", tone: "amber" },
  cancelled: { label: "Đã huỷ", tone: "slate" },
};

export const scoreTone = (score: number | null): Tone =>
  score === null ? "slate" : score >= 80 ? "emerald" : score >= MIN_LEAD_SCORE ? "blue" : score >= 40 ? "amber" : "slate";

export const isLive = (status: JobStatus) => status === "running" || status === "queued";

const relative = new Intl.RelativeTimeFormat("vi", { numeric: "auto" });

export function when(time: number) {
  const minutes = Math.round((Date.now() - time) / 60_000);
  const ago =
    minutes < 1 ? "vừa xong" : minutes < 60 ? relative.format(-minutes, "minute") : minutes < 1440 ? relative.format(-Math.round(minutes / 60), "hour") : relative.format(-Math.round(minutes / 1440), "day");
  const d = new Date(time);
  const two = (n: number) => String(n).padStart(2, "0");
  const at = `${two(d.getHours())}:${two(d.getMinutes())}, ${two(d.getDate())}/${two(d.getMonth() + 1)}`;
  return { at, ago };
}

/** Elapsed time so far for a scan still going, so pass a ticking `now` (useNow) to keep it live. */
export const duration = (scan: ScanSummary, now: number) =>
  scan.finishedAt ? clock((scan.finishedAt - scan.createdAt) / 1000) : isLive(scan.status) ? clock((now - scan.createdAt) / 1000) : null;

export function SourceCounts({ scan }: { scan: ScanSummary }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {scan.sources.map(({ source, found, error }) => {
        return (
          <span
            key={source}
            title={error ? `${SOURCE_LABELS[source]} lỗi: ${error}` : `${SOURCE_LABELS[source]}: ${found} mục mới`}
            className={`inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] font-semibold tabular-nums ${
              error ? "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200" : found > 0 ? "bg-cyan-50 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-200" : "bg-surface-2 text-fg-muted"
            }`}
          >
            <SourceLogo source={source} size={13} />
            {error ? "lỗi" : found}
          </span>
        );
      })}
    </span>
  );
}

/** Sticky bar for a scan still going; `linked` adds a jump to its detail page. */
export function LiveScan({ scan, jobs, linked = true }: { scan: ScanSummary; jobs: Job[]; linked?: boolean }) {
  const cancel = useMutation({ mutationFn: api.cancel });
  const job = jobs.find((j) => j.status === "running") ?? jobs.find((j) => j.status === "queued");
  const progress = job?.status === "running" ? job.progress : null;

  return (
    <div className="card sticky top-20 z-10 flex animate-fade-in items-center gap-4 border-brand-200 px-5 py-3.5 shadow-card-hover dark:border-brand-500/30">
      <LoaderCircle size={18} className="shrink-0 animate-spin text-brand-500" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px]">
          <span className="font-semibold">Đang quét lần #{scan.id}</span>
          {job && <span className="text-fg-muted"> · {STEP_LABELS[job.step] ?? job.step}{job.detail && `: ${job.detail}`}</span>}
        </p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-brand-100 dark:bg-brand-500/20">
          {progress === null ? (
            <div className="h-full w-2/5 animate-indeterminate rounded-full bg-linear-to-r from-brand-500 to-violet-500" />
          ) : (
            <div className="h-full rounded-full bg-linear-to-r from-brand-500 to-violet-500 transition-[width] duration-500 ease-out" style={{ width: `${progress}%` }} />
          )}
        </div>
      </div>
      {progress !== null && <span className="font-mono text-xs text-fg-muted tabular-nums">{Math.round(progress)}%</span>}
      {linked && (
        <Link to={`/radar/scans/${scan.id}`} className="btn h-8 px-2.5 text-xs">
          Chi tiết <ChevronRight size={13} />
        </Link>
      )}
      {job?.status === "running" && (
        <button className="btn h-8 px-2.5 text-xs" onClick={() => cancel.mutate(job.id)} disabled={cancel.isPending}>
          <Square size={11} fill="currentColor" /> Huỷ
        </button>
      )}
    </div>
  );
}
