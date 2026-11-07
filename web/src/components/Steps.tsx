import { useMutation } from "@tanstack/react-query";
import { Check, CircleCheck, CircleDashed, CircleMinus, CircleX, Copy, LoaderCircle, RotateCw, Square, TriangleAlert, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { STEP_LABELS, type Job } from "@shared/contract";
import { api } from "../api";
import { clock } from "./ui";

const MARK: Record<Job["status"], { icon: LucideIcon; tone: string }> = {
  queued: { icon: CircleDashed, tone: "text-fg-muted" },
  running: { icon: LoaderCircle, tone: "animate-spin text-brand-500" },
  done: { icon: CircleCheck, tone: "text-emerald-500" },
  failed: { icon: CircleX, tone: "text-rose-500" },
  interrupted: { icon: TriangleAlert, tone: "text-amber-500" },
  cancelled: { icon: CircleMinus, tone: "text-fg-muted" },
};

// keepLog shows the finished jobs' logs too, for looking back at a run that is over.
export function Steps({ jobs, keepLog }: { jobs: Job[]; keepLog?: boolean }) {
  const retry = useMutation({ mutationFn: api.retry });
  const cancel = useMutation({ mutationFn: api.cancel });
  const [copied, setCopied] = useState(false);
  const live = jobs.find((j) => j.status === "running") ?? jobs.find((j) => j.status === "failed" || j.status === "interrupted");
  const full = live?.log ?? (keepLog ? jobs.map((j) => j.log.trim()).filter(Boolean).join("\n") : "");
  const log = full.slice(-3000);

  return (
    <div>
      <ul className="space-y-1">
        {jobs.map((job) => {
          const { icon: Icon, tone } = MARK[job.status];
          const running = job.status === "running";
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
                  {job.startedAt && job.finishedAt && <span className="font-mono tabular-nums">{clock((job.finishedAt - job.startedAt) / 1000)}</span>}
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
              {running && (
                <div className="mt-2 ml-7.5 h-1.5 overflow-hidden rounded-full bg-brand-100 dark:bg-brand-500/20">
                  {job.progress === null ? (
                    <div className="h-full w-2/5 animate-indeterminate rounded-full bg-linear-to-r from-brand-500 to-violet-500" />
                  ) : (
                    <div className="h-full rounded-full bg-linear-to-r from-brand-500 to-violet-500 transition-[width] duration-500 ease-out" style={{ width: `${job.progress}%` }} />
                  )}
                </div>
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
