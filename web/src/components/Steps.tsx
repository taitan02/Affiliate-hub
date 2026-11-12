import { useMutation } from "@tanstack/react-query";
import { Check, CircleCheck, ShieldQuestion, CircleDashed, CircleMinus, CircleX, Copy, LoaderCircle, RotateCw, Sparkles, Square, TriangleAlert, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { STEP_LABELS, workedMs, type Job, type JobStatus } from "@shared/contract";
import { AskCard } from "./Asks";
import { api } from "../api";
import { clock, useNow } from "./ui";

const MARK: Record<Job["status"], { icon: LucideIcon; tone: string }> = {
  queued: { icon: CircleDashed, tone: "text-fg-muted" },
  running: { icon: LoaderCircle, tone: "animate-spin text-brand-500" },
  done: { icon: CircleCheck, tone: "text-emerald-500" },
  failed: { icon: CircleX, tone: "text-rose-500" },
  interrupted: { icon: TriangleAlert, tone: "text-amber-500" },
  cancelled: { icon: CircleMinus, tone: "text-fg-muted" },
};

const ATTEMPT_LABEL: Record<JobStatus, string> = {
  queued: "chờ",
  running: "đang chạy",
  done: "xong",
  failed: "lỗi",
  interrupted: "bị ngắt",
  cancelled: "huỷ",
};
// Shorter waits are just the hand-off from the previous step.
const MIN_WAIT = 5000;

/**
 * Time a job sat ready but unstarted, e.g. behind another product's work on the same lane.
 * A job becomes ready when it is queued and the step before it (same product, lower id) is done.
 */
function waits(jobs: Job[], now: number) {
  const sorted = [...jobs].sort((a, b) => a.id - b.id);
  const result = new Map<number, { ms: number; live: boolean }>();
  sorted.forEach((job, i) => {
    const prev = sorted[i - 1];
    const after = prev?.productId === job.productId ? prev : undefined;
    if (job.createdAt === null || (after && after.status !== "done")) return;
    const ready = Math.max(job.createdAt, after?.finishedAt ?? 0);
    const start = job.attempts[0]?.startedAt ?? job.startedAt;
    if (start !== null) result.set(job.id, { ms: start - ready, live: false });
    else if (job.status === "queued") result.set(job.id, { ms: now - ready, live: true });
  });
  return result;
}

// keepLog shows the finished jobs' logs too, for looking back at a run that is over.
export function Steps({ jobs, keepLog }: { jobs: Job[]; keepLog?: boolean }) {
  const retry = useMutation({ mutationFn: api.retry });
  const cancel = useMutation({ mutationFn: api.cancel });
  const [copied, setCopied] = useState(false);
  const live = jobs.find((j) => j.status === "running") ?? jobs.find((j) => j.status === "failed" || j.status === "interrupted");
  const full = live?.log ?? (keepLog ? jobs.map((j) => j.log.trim()).filter(Boolean).join("\n") : "");
  const log = full.slice(-3000);
  const now = useNow(jobs.some((j) => j.status === "running" || j.status === "queued"));
  const waited = waits(jobs, now);

  return (
    <div>
      <ul className="space-y-1">
        {jobs.map((job) => {
          const { icon: Icon, tone } = job.ask ? { icon: ShieldQuestion, tone: "text-amber-500" } : MARK[job.status];
          const running = job.status === "running";
          const wait = waited.get(job.id);
          const earlier = job.attempts.filter((a) => a.startedAt !== job.startedAt);
          return (
            <li key={job.id} className={`rounded-[10px] px-3 py-2.5 transition-colors duration-300 ${running ? "bg-brand-50 dark:bg-brand-500/10" : ""}`}>
              <div className="flex items-center gap-3">
                <Icon size={17} className={`shrink-0 ${tone}`} />
                <span className={`min-w-0 flex-1 text-[13px] ${running ? "font-semibold" : job.status === "queued" ? "text-fg-muted" : ""}`}>
                  {STEP_LABELS[job.step] ?? job.step}
                  {running && job.detail && <span className="ml-2 font-normal text-fg-muted">{job.detail}</span>}
                </span>
                <span className="flex shrink-0 items-center gap-2 text-xs text-fg-muted">
                  {running && job.progress !== null && <span className="font-mono tabular-nums">{Math.round(job.progress)}%</span>}
                  {wait && wait.ms >= MIN_WAIT && (
                    <span className="tabular-nums" title="Thời gian sẵn sàng nhưng phải chờ tới lượt (bước khác đang chạy cùng lane)">
                      chờ {clock(wait.ms / 1000)}
                    </span>
                  )}
                  {job.startedAt && (running || job.finishedAt) && (
                    <span
                      className={`font-mono tabular-nums ${running ? "font-semibold text-brand-600 dark:text-brand-300" : ""}`}
                      title={job.waitedMs || job.ask ? "Không tính thời gian chờ bạn duyệt quyền" : undefined}
                    >
                      {clock((workedMs(job, now) ?? 0) / 1000)}
                    </span>
                  )}
                  {job.status === "interrupted" && job.startedAt && !job.finishedAt && (
                    <span title="App tắt đột ngột nên không biết bước này đã chạy bao lâu">không rõ</span>
                  )}
                  {running && (
                    <button className="btn h-7 px-2.5 text-xs" onClick={() => cancel.mutate(job.id)} disabled={cancel.isPending}>
                      <Square size={11} fill="currentColor" />
                      Huỷ
                    </button>
                  )}
                  {(job.status === "failed" || job.status === "interrupted" || job.status === "cancelled") && (
                    <button className="btn h-7 px-2.5 text-xs" onClick={() => retry.mutate(job.id)} disabled={retry.isPending}>
                      <RotateCw size={12} />
                      Chạy lại
                    </button>
                  )}
                </span>
              </div>
              {job.ask && (
                <div className="mt-2 ml-7.5">
                  <AskCard jobId={job.id} ask={job.ask} />
                </div>
              )}
              {running && !job.ask && (
                <div className="mt-2 ml-7.5 h-1.5 overflow-hidden rounded-full bg-brand-100 dark:bg-brand-500/20">
                  {job.progress === null ? (
                    <div className="h-full w-2/5 animate-indeterminate rounded-full bg-linear-to-r from-brand-500 to-violet-500" />
                  ) : (
                    <div className="h-full rounded-full bg-linear-to-r from-brand-500 to-violet-500 transition-[width] duration-500 ease-out" style={{ width: `${job.progress}%` }} />
                  )}
                </div>
              )}
              {earlier.length > 0 && (
                <p className="mt-1 ml-7.5 text-xs text-fg-muted">
                  Lần {earlier.length + 1}. Trước đó:{" "}
                  {earlier.map((a, i) => (
                    <span key={a.startedAt} title={a.error ?? undefined} className={a.status === "failed" ? "text-rose-600 dark:text-rose-400" : a.status === "interrupted" ? "text-amber-600 dark:text-amber-400" : undefined}>
                      {i > 0 && " · "}
                      {ATTEMPT_LABEL[a.status]} {a.finishedAt ? clock((a.finishedAt - a.startedAt - (a.waitedMs ?? 0)) / 1000) : "(không rõ bao lâu)"}
                    </span>
                  ))}
                </p>
              )}
              {job.error && job.status !== "cancelled" && (
                <p className="mt-1.5 ml-7.5 text-xs break-words whitespace-pre-wrap text-rose-600 dark:text-rose-400">{job.error.slice(0, 1200)}</p>
              )}
            </li>
          );
        })}
      </ul>
      {log && (
        <div className="relative mt-3 overflow-hidden rounded-[10px] bg-slate-900 dark:bg-black/40">
          <button
            className="absolute top-2 right-2 flex h-7 cursor-pointer items-center gap-1.5 rounded-md bg-white/10 px-2 text-[11px] text-slate-200 transition hover:bg-white/20"
            onClick={() => {
              void navigator.clipboard.writeText(full);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            {copied ? "Đã copy" : "Copy log"}
          </button>
          <pre className="max-h-60 overflow-auto p-3 pr-24 font-mono text-xs leading-5 whitespace-pre-wrap text-slate-300">
            {log.split("\n").map((line, i) => (
              <span key={i} className={/error|lỗi|failed/i.test(line) ? "text-rose-400" : undefined}>
                {line}
                {"\n"}
              </span>
            ))}
          </pre>
        </div>
      )}
    </div>
  );
}

/** Work-in-progress summary that stays under the header while the page scrolls. `percent` null means unknown. */
export function ProgressStrip({ title, sub, percent, active, stuck }: { title: ReactNode; sub: ReactNode; percent: number | null; active: boolean; stuck: boolean }) {
  return (
    <section className="card sticky top-20 z-10 px-5 py-4 shadow-card-hover">
      <div className="flex items-center gap-4">
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl text-white ${stuck ? "bg-rose-500" : "bg-linear-to-br from-brand-500 to-violet-600 shadow-brand"}`}>
          {stuck ? <TriangleAlert size={19} /> : <Sparkles size={19} className={active ? "animate-pulse-soft" : ""} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{title}</p>
          <p className="truncate text-xs text-fg-muted">{sub}</p>
        </div>
        {percent !== null && <span className="font-mono text-2xl font-bold text-brand-600 tabular-nums dark:text-brand-300">{percent}%</span>}
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2">
        {stuck ? (
          <div className="h-full rounded-full bg-rose-500" style={{ width: `${percent ?? 100}%` }} />
        ) : percent === null ? (
          <div className="h-full w-2/5 animate-indeterminate rounded-full bg-linear-to-r from-brand-500 to-violet-500" />
        ) : (
          <div className="h-full rounded-full bg-linear-to-r from-brand-500 via-violet-500 to-fuchsia-500 transition-[width] duration-700 ease-out" style={{ width: `${percent}%` }} />
        )}
      </div>
    </section>
  );
}
