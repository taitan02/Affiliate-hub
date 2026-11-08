import { and, asc, eq, gte, inArray } from "drizzle-orm";
import { EventEmitter } from "node:events";
import type { JobAttempt, JobStatus } from "../../shared/contract.ts";
import { db, schema } from "../db/index.ts";

export const events = new EventEmitter();
const { jobs } = schema;
type JobRow = typeof jobs.$inferSelect;
export type JobContext = {
  job: JobRow;
  signal: AbortSignal;
  log: (line: string) => void;
  progress: (percent: number | null, detail?: string) => void;
};
type Handler = (ctx: JobContext) => Promise<void>;

const LOG_LIMIT = 20_000;
const running = new Map<number, AbortController>();
const busyLanes = new Set<string>();
let handler: Handler | undefined;
let lastEmit = 0;

function changed(force = false) {
  const now = Date.now();
  if (!force && now - lastEmit < 500) return;
  lastEmit = now;
  events.emit("change");
}

const patch = (id: number, values: Partial<JobRow>) => db.update(jobs).set(values).where(eq(jobs.id, id)).run();

function finish(job: JobRow, startedAt: number, status: JobStatus, error: string | null, finishedAt: number | null, extra: Partial<JobRow> = {}) {
  const attempt: JobAttempt = { startedAt, finishedAt, status, error };
  patch(job.id, { ...extra, status, error, finishedAt, attempts: [...job.attempts, attempt] });
}

const elapsed = (since: number) => {
  const s = Math.floor((Date.now() - since) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function enqueue(
  productId: string,
  runId: number | null,
  lane: "ai" | "cpu",
  steps: { step: string; payload?: Record<string, string> }[],
) {
  // New work on a product replaces whatever stopped it, otherwise a failed step would hold it back forever.
  db.update(jobs)
    .set({ status: "cancelled" })
    .where(and(eq(jobs.productId, productId), inArray(jobs.status, ["failed", "interrupted"] satisfies JobStatus[])))
    .run();
  for (const { step, payload } of steps) {
    db.insert(jobs).values({ productId, runId, lane, step, status: "queued", payload: payload ?? {}, createdAt: Date.now() }).run();
  }
  changed(true);
  tick();
}

// A step waits for everything queued before it on the same product, so a failure holds the rest back.
function nextFor(lane: string): JobRow | undefined {
  const open = db
    .select()
    .from(jobs)
    .where(inArray(jobs.status, ["queued", "failed", "interrupted", "running"] satisfies JobStatus[]))
    .orderBy(asc(jobs.id))
    .all();
  const blocked = new Set<string>();
  for (const job of open) {
    if (job.status === "queued" && job.lane === lane && !blocked.has(job.productId)) return job;
    blocked.add(job.productId);
  }
  return undefined;
}

async function execute(job: JobRow) {
  const controller = new AbortController();
  running.set(job.id, controller);
  busyLanes.add(job.lane);
  const startedAt = Date.now();
  patch(job.id, { status: "running", startedAt, finishedAt: null, error: null, progress: null, log: "" });
  changed(true);

  let log = "";
  const ctx: JobContext = {
    job,
    signal: controller.signal,
    log(line) {
      log = `${log}[${elapsed(startedAt)}] ${line}\n`.slice(-LOG_LIMIT);
      patch(job.id, { log });
      changed();
    },
    progress(progress, detail) {
      patch(job.id, { progress, detail: detail ?? null });
      changed();
    },
  };

  try {
    if (!handler) throw new Error("Queue started without a handler");
    await handler(ctx);
    finish(job, startedAt, "done", null, Date.now(), { progress: 100 });
  } catch (err) {
    const cancelled = controller.signal.aborted;
    finish(job, startedAt, cancelled ? "cancelled" : "failed", err instanceof Error ? err.message : String(err), Date.now());
    if (cancelled) {
      db.update(jobs)
        .set({ status: "cancelled" })
        .where(and(eq(jobs.productId, job.productId), eq(jobs.status, "queued")))
        .run();
    }
  }
  running.delete(job.id);
  busyLanes.delete(job.lane);
  changed(true);
  tick();
}

export function tick() {
  for (const lane of ["ai", "cpu"]) {
    if (busyLanes.has(lane)) continue;
    const job = nextFor(lane);
    if (job) void execute(job);
  }
}

// finishedAt is only known when the app shuts down cleanly; after a crash the end time stays unknown.
function interruptRunning(finishedAt: number | null) {
  for (const job of db.select().from(jobs).where(eq(jobs.status, "running")).all()) {
    finish(job, job.startedAt ?? Date.now(), "interrupted", "App bị tắt khi bước này đang chạy", finishedAt);
  }
}

export function startQueue(run: Handler) {
  handler = run;
  interruptRunning(null);
  // exec.ts turns SIGINT/SIGTERM into process.exit, so this also covers Ctrl+C and tsx watch restarts.
  process.on("exit", () => interruptRunning(Date.now()));
  tick();
}

export function retry(jobId: number) {
  const job = db.select().from(jobs).where(eq(jobs.id, jobId)).get();
  if (!job) return;
  // A cancel also cancels the steps behind it, so retrying brings them back.
  db.update(jobs)
    .set({ status: "queued", error: null })
    .where(and(eq(jobs.productId, job.productId), gte(jobs.id, jobId), inArray(jobs.status, ["cancelled", "failed", "interrupted"] satisfies JobStatus[])))
    .run();
  changed(true);
  tick();
}

export function cancel(jobId: number) {
  const controller = running.get(jobId);
  if (controller) return controller.abort();
  patch(jobId, { status: "cancelled" });
  changed(true);
  tick();
}

/** Stops everything still open for a product, or for one of its runs: queued steps are cancelled, a running one aborted. */
export function stopAll(productId: string, runId?: number) {
  const open = db
    .select()
    .from(jobs)
    .where(and(runId === undefined ? eq(jobs.productId, productId) : eq(jobs.runId, runId), inArray(jobs.status, ["queued", "running"] satisfies JobStatus[])))
    .all();
  for (const job of open) {
    const controller = running.get(job.id);
    if (controller) controller.abort();
    else patch(job.id, { status: "cancelled" });
  }
  changed(true);
}
