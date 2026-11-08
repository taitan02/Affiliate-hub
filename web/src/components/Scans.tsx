import { MIN_LEAD_SCORE, SOURCE_LABELS, type JobStatus, type ScanSummary } from "@shared/contract";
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
