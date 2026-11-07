import { useMutation } from "@tanstack/react-query";
import { STEP_LABELS, type Job } from "@shared/contract";
import { api } from "../api";

const clock = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const MARK: Record<Job["status"], string> = {
  queued: "○",
  running: "●",
  done: "✓",
  failed: "✕",
  interrupted: "✕",
  cancelled: "–",
};
const TONE: Record<Job["status"], string> = {
  queued: "text-stone-400",
  running: "text-blue-600",
  done: "text-green-600",
  failed: "text-red-600",
  interrupted: "text-amber-600",
  cancelled: "text-stone-400",
};

export function Steps({ jobs }: { jobs: Job[] }) {
  const retry = useMutation({ mutationFn: api.retry });
  const cancel = useMutation({ mutationFn: api.cancel });
  const live = jobs.find((j) => j.status === "running") ?? jobs.find((j) => j.status === "failed" || j.status === "interrupted");

  return (
    <div>
      <ul className="divide-y divide-stone-200 text-sm dark:divide-stone-800">
        {jobs.map((job) => (
          <li key={job.id} className="py-2">
            <div className="flex items-center justify-between gap-3">
              <span><span className={`mr-2 ${TONE[job.status]}`}>{MARK[job.status]}</span>{STEP_LABELS[job.step] ?? job.step}</span>
              <span className="flex items-center gap-2 text-xs text-stone-500">
                {job.status === "running" && job.detail}
                {job.startedAt && job.finishedAt && clock(job.finishedAt - job.startedAt)}
                {job.status === "running" && (
                  <button className="btn py-0.5 text-xs" onClick={() => cancel.mutate(job.id)}>Huỷ</button>
                )}
                {(job.status === "failed" || job.status === "interrupted" || job.status === "cancelled") && (
                  <button className="btn py-0.5 text-xs" onClick={() => retry.mutate(job.id)}>Chạy lại</button>
                )}
              </span>
            </div>
            {job.status === "running" && job.progress !== null && (
              <div className="mt-1.5 h-1 overflow-hidden rounded bg-stone-200 dark:bg-stone-800">
                <div className="h-full bg-blue-500" style={{ width: `${job.progress}%` }} />
              </div>
            )}
            {job.error && job.status !== "cancelled" && (
              <p className="mt-1 whitespace-pre-wrap break-words text-xs text-red-600">{job.error.slice(0, 1200)}</p>
            )}
          </li>
        ))}
      </ul>
      {live?.log && (
        <pre className="mt-3 max-h-48 overflow-auto rounded-lg bg-stone-100 p-2 text-[11px] whitespace-pre-wrap dark:bg-stone-950">
          {live.log.slice(-3000)}
        </pre>
      )}
    </div>
  );
}
