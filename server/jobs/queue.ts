import { and, asc, eq, gte, inArray } from "drizzle-orm";
import { EventEmitter } from "node:events";
import type { JobStatus } from "../../shared/contract.ts";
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
    db.insert(jobs).values({ productId, runId, lane, step, status: "queued", payload: payload ?? {} }).run();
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
  patch(job.id, { status: "running", startedAt: Date.now(), error: null, progress: null, log: "" });
  changed(true);

  let log = "";
  const ctx: JobContext = {
    job,
    signal: controller.signal,
    log(line) {
      log = `${log}${line}\n`.slice(-LOG_LIMIT);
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
    patch(job.id, { status: "done", progress: 100, finishedAt: Date.now() });
  } catch (err) {
    const cancelled = controller.signal.aborted;
    patch(job.id, {
      status: cancelled ? "cancelled" : "failed",
      error: err instanceof Error ? err.message : String(err),
      finishedAt: Date.now(),
    });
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

export function startQueue(run: Handler) {
  handler = run;
  db.update(jobs).set({ status: "interrupted", error: "App bị tắt khi bước này đang chạy" }).where(eq(jobs.status, "running")).run();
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
