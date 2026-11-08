import { desc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { PLATFORMS, selectionSchema, SOURCE_IDS, settingsSchema, type CsvMapping, type Job, type StepStat, type Track } from "../shared/contract.ts";
import { config } from "./config.ts";
import { db, schema } from "./db/index.ts";
import { run } from "./exec.ts";
import { cancel, enqueue, events, retry } from "./jobs/queue.ts";
import { startAnalysis, startProduction } from "./jobs/steps.ts";
import { importOrders, linksOverview, makeTag, parseCsv, postsWithStats, savedMapping, suggestMapping } from "./links.ts";
import { openLogin, logout } from "./accounts.ts";
import { radarOverview, scanDetail, setDailyLimit, setSourceEnabled, setWebDomains, startScan } from "./radar.ts";
import { listProducts, productDir, scanInput, slugify } from "./studio.ts";

const { jobs, keywords, leads, posts, products, runs, tracks } = schema;
const CSV_LIMIT = 30 * 1024 * 1024;

const toJob = (job: typeof jobs.$inferSelect): Job => ({
  id: job.id,
  productId: job.productId,
  runId: job.runId,
  step: job.step,
  status: job.status,
  progress: job.progress,
  detail: job.detail,
  log: job.log,
  error: job.error,
  createdAt: job.createdAt,
  startedAt: job.startedAt,
  finishedAt: job.finishedAt,
  attempts: job.attempts,
});
const STUDIO_URL = "http://localhost:3000";
const STAT_SAMPLE = 20;

function stepStats(): StepStat[] {
  const rows = db
    .select({ step: jobs.step, status: jobs.status, startedAt: jobs.startedAt, finishedAt: jobs.finishedAt, attempts: jobs.attempts })
    .from(jobs)
    .orderBy(desc(jobs.id))
    .all();
  const byStep = new Map<string, typeof rows>();
  for (const row of rows) byStep.set(row.step, [...(byStep.get(row.step) ?? []), row]);
  return [...byStep].map(([step, list]) => {
    const took = list.flatMap((j) => (j.status === "done" && j.startedAt && j.finishedAt ? [j.finishedAt - j.startedAt] : []));
    // Median, so one stuck run does not skew what "usual" means.
    const recent = took.slice(0, STAT_SAMPLE).sort((a, b) => a - b);
    // Jobs from before attempts were recorded only show their final status.
    const failures = list.reduce(
      (sum, j) => sum + (j.attempts.length > 0 ? j.attempts.filter((a) => a.status === "failed" || a.status === "interrupted").length : Number(j.status === "failed" || j.status === "interrupted")),
      0,
    );
    return { step, done: took.length, typicalMs: recent[Math.floor(recent.length / 2)] ?? null, maxMs: took.length ? Math.max(...took) : null, failures };
  });
}

function portOpen(port: number) {
  return new Promise<boolean>((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => resolve(false));
  });
}

function listTracks(): Track[] {
  const saved = new Map(db.select().from(tracks).all().map((t) => [t.file, t]));
  const library = fs
    .readdirSync(config.musicDir)
    .filter((f) => /\.(mp3|wav|m4a)$/i.test(f))
    .map((f): Track => {
      const file = path.join(config.musicDir, f);
      return { file, title: saved.get(file)?.title ?? path.parse(f).name, source: "library", sourceUrl: saved.get(file)?.sourceUrl ?? null };
    });
  const seen = new Set(library.map((t) => path.parse(t.file).name));
  const fromProducts: Track[] = [];
  for (const id of fs.readdirSync(config.productsDir)) {
    const dir = path.join(config.productsDir, id, "public", "music");
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter((n) => /\.(mp3|wav)$/i.test(n))) {
      const name = path.parse(f).name;
      if (seen.has(name)) continue;
      seen.add(name);
      fromProducts.push({ file: path.join(dir, f), title: name, source: "product", sourceUrl: null });
    }
  }
  return [...library, ...fromProducts];
}

export function registerRoutes(app: FastifyInstance) {
  app.addHook("onResponse", (req, _reply, done) => {
    if (req.method !== "GET") events.emit("change");
    done();
  });

  app.get("/api/products", () => listProducts());

  app.get("/api/stats/steps", () => stepStats());

  app.get<{ Params: { id: string } }>("/api/products/:id", (req, reply) => {
    const card = listProducts().find((p) => p.id === req.params.id);
    if (!card) return reply.code(404).send({ error: "Không thấy sản phẩm" });
    const latest = db.select().from(runs).where(eq(runs.productId, card.id)).orderBy(desc(runs.id)).get();
    const history = db.select().from(jobs).where(eq(jobs.productId, card.id)).orderBy(desc(jobs.id)).limit(40).all();
    return { ...card, run: latest ?? null, jobs: history.map(toJob), posts: postsWithStats(card.id) };
  });

  app.post<{ Params: { id: string }; Body: { file: string; variantId: string; request: string } }>(
    "/api/products/:id/revise",
    (req) => {
      const { id } = req.params;
      const { file, variantId, request } = req.body;
      const latest = db.select().from(runs).where(eq(runs.productId, id)).orderBy(desc(runs.id)).get();
      enqueue(id, latest?.id ?? null, "ai", [{ step: "revise", payload: { file, variantId, request } }]);
      enqueue(id, latest?.id ?? null, "cpu", [{ step: "voice", payload: { file } }, { step: "check", payload: { file } }]);
      return { ok: true };
    },
  );

  app.post<{ Params: { id: string }; Body: { file: string } }>("/api/products/:id/render", (req) => {
    const { id } = req.params;
    const latest = db.select().from(runs).where(eq(runs.productId, id)).orderBy(desc(runs.id)).get();
    if (latest) db.update(runs).set({ stage: "rendering" }).where(eq(runs.id, latest.id)).run();
    enqueue(id, latest?.id ?? null, "cpu", [{ step: "render", payload: { file: req.body.file } }]);
    return { ok: true };
  });

  app.patch<{ Params: { id: string }; Body: { shopeeUrl: string } }>("/api/products/:id", (req) => {
    const shopeeUrl = req.body.shopeeUrl.trim() || null;
    db.insert(products).values({ id: req.params.id, shopeeUrl }).onConflictDoUpdate({ target: products.id, set: { shopeeUrl } }).run();
    return { ok: true };
  });

  app.post<{ Params: { id: string }; Body: { variantId: string; platform: string } }>(
    "/api/products/:id/posts",
    (req, reply) => {
      const { variantId, platform } = req.body;
      if (!PLATFORMS.some((p) => p.key === platform)) return reply.code(400).send({ error: "Nền tảng không hợp lệ" });
      const tag = makeTag(variantId, platform);
      return db.insert(posts).values({ productId: req.params.id, variantId, platform, tag, createdAt: Date.now() }).returning().get();
    },
  );

  app.patch<{ Params: { id: string }; Body: { affiliateLink?: string; postUrl?: string; posted?: boolean } }>(
    "/api/posts/:id",
    (req) => {
      const { affiliateLink, postUrl, posted } = req.body;
      db.update(posts)
        .set({
          ...(affiliateLink === undefined ? {} : { affiliateLink: affiliateLink.trim() || null }),
          ...(postUrl === undefined ? {} : { postUrl: postUrl.trim() || null }),
          ...(posted === undefined ? {} : { postedAt: posted ? Date.now() : null }),
        })
        .where(eq(posts.id, Number(req.params.id)))
        .run();
      return { ok: true };
    },
  );

  app.delete<{ Params: { id: string } }>("/api/posts/:id", (req) => {
    db.delete(posts).where(eq(posts.id, Number(req.params.id))).run();
    return { ok: true };
  });

  app.get("/api/links", () => linksOverview());

  app.post<{ Body: { csv: string } }>("/api/orders/preview", { bodyLimit: CSV_LIMIT }, (req, reply) => {
    try {
      const rows = parseCsv(req.body.csv);
      const headers = Object.keys(rows[0] ?? {});
      if (headers.length === 0) return reply.code(400).send({ error: "File không có dữ liệu" });
      return { headers, count: rows.length, sample: rows.slice(0, 3), mapping: savedMapping() ?? suggestMapping(headers) };
    } catch (err) {
      return reply.code(400).send({ error: `Không đọc được file CSV: ${err instanceof Error ? err.message : err}` });
    }
  });

  app.post<{ Body: { csv: string; mapping: CsvMapping } }>("/api/orders/import", { bodyLimit: CSV_LIMIT }, (req, reply) => {
    try {
      return importOrders(req.body.csv, req.body.mapping);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get("/api/radar", () => radarOverview());

  app.post<{ Body: { keyword: string } }>("/api/radar/keywords", (req) => {
    const keyword = req.body.keyword.trim();
    if (keyword) db.insert(keywords).values({ keyword }).onConflictDoNothing().run();
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>("/api/radar/keywords/:id", (req) => {
    db.delete(keywords).where(eq(keywords.id, Number(req.params.id))).run();
    return { ok: true };
  });

  app.post("/api/radar/scan", (_req, reply) => {
    try {
      return { id: startScan() };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get<{ Params: { id: string } }>("/api/radar/scans/:id", (req, reply) => {
    return scanDetail(Number(req.params.id)) ?? reply.code(404).send({ error: "Không có lần quét này" });
  });

  app.patch<{ Params: { id: string }; Body: { status?: "replied" | "dismissed"; draft?: string } }>(
    "/api/leads/:id",
    (req) => {
      const { status, draft } = req.body;
      db.update(leads)
        .set({
          ...(status ? { status, repliedAt: status === "replied" ? Date.now() : null } : {}),
          ...(draft === undefined ? {} : { draft }),
        })
        .where(eq(leads.id, Number(req.params.id)))
        .run();
      return { ok: true };
    },
  );

  app.patch<{ Body: { dailyLimit?: number; webDomains?: string[] } }>("/api/radar/settings", (req) => {
    const { dailyLimit, webDomains } = req.body;
    if (dailyLimit !== undefined) setDailyLimit(dailyLimit);
    if (webDomains) setWebDomains(webDomains);
    return { ok: true };
  });

  app.patch<{ Params: { id: string }; Body: { enabled: boolean } }>("/api/radar/sources/:id", (req, reply) => {
    const id = SOURCE_IDS.find((s) => s === req.params.id);
    if (!id) return reply.code(404).send({ error: "Không có nguồn này" });
    setSourceEnabled(id, req.body.enabled);
    return { ok: true };
  });

  app.post<{ Params: { id: string; action: string } }>("/api/accounts/:id/:action", async (req, reply) => {
    const id = req.params.id === "facebook" || req.params.id === "threads" ? req.params.id : null;
    if (!id) return reply.code(404).send({ error: "Không có tài khoản này" });
    try {
      if (req.params.action === "login") await openLogin(id);
      else if (req.params.action === "logout") await logout(id);
      else return reply.code(404).send({ error: "Không có thao tác này" });
    } catch (err) {
      return reply.code(409).send({ error: err instanceof Error ? err.message : String(err) });
    }
    return { ok: true };
  });

  app.post<{ Body: { inputDir: string } }>("/api/inputs/scan", async (req, reply) => {
    const { inputDir } = req.body;
    if (!fs.existsSync(inputDir)) return reply.code(400).send({ error: "Không thấy thư mục này" });
    const inputs = await scanInput(inputDir);
    const suggestedId = slugify(path.basename(inputDir));
    return { inputs, suggestedId };
  });

  app.post("/api/runs", (req, reply) => {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message });
    const settings = parsed.data;
    if (fs.existsSync(productDir(settings.id))) return reply.code(409).send({ error: `Đã có sản phẩm ${settings.id}. Đặt id khác.` });
    fs.mkdirSync(productDir(settings.id), { recursive: true });
    db.insert(products)
      .values({ id: settings.id, shopeeUrl: settings.shopeeUrl ?? null })
      .onConflictDoUpdate({ target: products.id, set: { shopeeUrl: settings.shopeeUrl ?? null } })
      .run();
    const row = db
      .insert(runs)
      .values({ productId: settings.id, stage: "analyzing", settings, createdAt: Date.now() })
      .returning()
      .get();
    startAnalysis(settings.id, row.id);
    return row;
  });

  app.get<{ Params: { id: string } }>("/api/runs/:id", (req, reply) => {
    const row = db.select().from(runs).where(eq(runs.id, Number(req.params.id))).get();
    if (!row) return reply.code(404).send({ error: "Không thấy lần chạy này" });
    const list = db.select().from(jobs).where(eq(jobs.runId, row.id)).orderBy(jobs.id).all();
    return { ...row, jobs: list.map(toJob) };
  });

  app.post<{ Params: { id: string } }>("/api/runs/:id/submit", (req, reply) => {
    const parsed = selectionSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message });
    const id = Number(req.params.id);
    const row = db.select().from(runs).where(eq(runs.id, id)).get();
    if (!row) return reply.code(404).send({ error: "Không thấy lần chạy này" });
    const selection = parsed.data;
    if (selection.audio === "music" && !selection.trackFile) return reply.code(400).send({ error: "Chọn một bài nhạc" });
    if (selection.audio === "voice" && !selection.voice) return reply.code(400).send({ error: "Chọn một giọng đọc" });
    db.update(runs).set({ selection, stage: "producing" }).where(eq(runs.id, id)).run();
    startProduction(row.productId, id, selection);
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>("/api/jobs/:id/retry", (req) => (retry(Number(req.params.id)), { ok: true }));
  app.post<{ Params: { id: string } }>("/api/jobs/:id/cancel", (req) => (cancel(Number(req.params.id)), { ok: true }));

  app.get("/api/tracks", () => listTracks());

  app.post("/api/tracks", async (req, reply) => {
    const part = await req.file();
    if (!part) return reply.code(400).send({ error: "Chưa có file" });
    const file = path.join(config.musicDir, path.basename(part.filename));
    await pipeline(part.file, fs.createWriteStream(file));
    const field = part.fields.sourceUrl;
    const sourceUrl = field && "value" in field ? String(field.value) : null;
    const title = path.parse(file).name;
    db.insert(tracks).values({ file, title, sourceUrl }).onConflictDoUpdate({ target: tracks.file, set: { title, sourceUrl } }).run();
    return { ok: true };
  });

  app.post("/api/system/pick-folder", async () => {
    try {
      const out = await run("osascript", ["-e", 'POSIX path of (choose folder with prompt "Chọn thư mục input")']);
      return { path: out.trim().replace(/\/$/, "") };
    } catch {
      return { path: null };
    }
  });

  app.get("/api/system/studio", async () => ({ running: await portOpen(3000), url: STUDIO_URL }));
  app.post("/api/system/studio", async () => {
    if (!(await portOpen(3000))) {
      void run("npm", ["run", "dev", "--", "--no-open", "--port=3000"], { cwd: config.studioDir }).catch(() => {});
    }
    return { ok: true, url: STUDIO_URL };
  });

  const roots = [config.productsDir, config.dataDir, config.musicDir];
  app.get<{ Querystring: { p: string } }>("/api/media", (req, reply) => {
    const file = path.resolve(req.query.p);
    const root = roots.find((r) => file.startsWith(r + path.sep));
    if (!root || !fs.existsSync(file)) return reply.code(404).send({ error: "Không thấy file" });
    return reply.sendFile(path.relative(root, file), root);
  });

  app.get("/api/events", (req, reply) => {
    reply.raw.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    // Node holds the headers until the first write; without this the browser's EventSource never reports open.
    reply.raw.write(": connected\n\n");
    const send = () => reply.raw.write("data: change\n\n");
    events.on("change", send);
    req.raw.on("close", () => events.off("change", send));
    reply.hijack();
  });

}
