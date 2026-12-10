import { desc, eq, isNotNull } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { askAnswerSchema, buyersCreateSchema, discoverRequestSchema, shopeeItemId, PLATFORMS, selectionSchema, SOURCE_IDS, settingsSchema, shopeePageSchema, trackPageSchema, variantRequestSchema, VOICE_PROVIDERS, type CsvMapping, type PendingAsk, type StepStat, type VozPost } from "../shared/contract.ts";
import { config, runDir } from "./config.ts";
import { db, schema } from "./db/index.ts";
import { run } from "./exec.ts";
import { allowRules, setAllowRules } from "./claude.ts";
import { buyersDetail, createBuyers, listBuyers, relatedVideos } from "./buyers.ts";
import { answer, cancel, enqueue, events, retry, stopAll, toJob } from "./jobs/queue.ts";
import { createRun, startAnalysis, startProduction, startReanalysis, startVariant } from "./jobs/steps.ts";
import { importOrders, linksOverview, makeTag, parseCsv, postsWithStats, savedMapping, suggestMapping } from "./links.ts";
import { openLogin, logout } from "./accounts.ts";
import { authUrl, disconnect, driveActivity, driveFileId, driveStatus, driveStream, finishAuth, productUploads, resolveFolder, setParent } from "./drive.ts";
import { downloadItems, makeVideo, saveSheetSettings, setSkipped, sheetOverview, startSheetScan } from "./sheet.ts";
import { saveShopee } from "./shopee.ts";
import { previewDriveInput } from "./driveinput.ts";
import { backupNow, backupStatus } from "./backup.ts";
import { carouselAssetRoots } from "./carousel.ts";
import { registerCarouselRoutes } from "./carousel-routes.ts";
import { registerBuyersRoutes } from "./buyers-routes.ts";
import { addVozPosts, radarOverview, scanDetail, setDailyLimit, setSourceEnabled, setWebDomains, startScan, suggestKeywords, updateLead } from "./radar.ts";
import { discoverMusic, listTracks, setDiscoveredMp3, suggestMusic } from "./music.ts";
import { listProducts, OPEN_STAGES, productDir, scanInput, slugify, variantFile, variantIdOf, variantsUsed } from "./studio.ts";
import { sampleText, synthesizeSample, voiceCatalog } from "./voices.ts";

const { buyers, buyersVersions, jobs, keywords, leads, posts, products, runs, tracks } = schema;
const CSV_LIMIT = 30 * 1024 * 1024;

// tailscale serve proxies from 127.0.0.1 too, so the Host header is what tells a visitor from the iMac itself.
const isLocal = (host: string | undefined) => /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host ?? "");

// STUDIO_PUBLIC_URL lets other machines on the tailnet open the studio this server starts on port 3000.
const STUDIO_URL = process.env.STUDIO_PUBLIC_URL || "http://localhost:3000";

const runForVariant = (productId: string, variantId: string) =>
  db.select().from(runs).where(eq(runs.productId, productId)).orderBy(desc(runs.id)).all().find((r) => variantIdOf(r) === variantId);

// Numbers never come back after a variant is dropped, so a Sub_id made for it cannot point at a different video later.
function nextVariantNumber(productId: string) {
  const id = new RegExp(`^${productId}-v(\\d+)$`);
  const ids = [
    ...db.select({ v: runs.variantId }).from(runs).where(eq(runs.productId, productId)).all().map((r) => r.v),
    ...db.select({ v: posts.variantId }).from(posts).where(eq(posts.productId, productId)).all().map((p) => p.v),
  ];
  const files = fs.existsSync(productDir(productId)) ? fs.readdirSync(productDir(productId)) : [];
  const numbers = [
    ...ids.flatMap((v) => (v && id.exec(v) ? [Number(id.exec(v)![1])] : [])),
    ...files.flatMap((f) => {
      const m = /^product-v(\d+)\.json$/.exec(f);
      return m ? [Number(m[1])] : [];
    }),
  ];
  return Math.max(1, ...numbers) + 1;
}

// The studio folder goes to the macOS Trash rather than being deleted, so a wrong click can still be undone there.
async function removeProduct(id: string) {
  stopAll(id);
  if (fs.existsSync(productDir(id))) await run("trash", [productDir(id)]);
  for (const r of db.select({ id: runs.id }).from(runs).where(eq(runs.productId, id)).all()) fs.rmSync(runDir(r.id), { recursive: true, force: true });
  db.delete(jobs).where(eq(jobs.productId, id)).run();
  db.delete(runs).where(eq(runs.productId, id)).run();
  db.delete(posts).where(eq(posts.productId, id)).run();
  db.delete(products).where(eq(products.id, id)).run();
  db.delete(buyers).where(eq(buyers.productId, id)).run();
  db.delete(buyersVersions).where(eq(buyersVersions.productId, id)).run();
  db.update(leads).set({ productId: null }).where(eq(leads.productId, id)).run();
}
const STAT_SAMPLE = 20;

function stepStats(): StepStat[] {
  const rows = db
    .select({ step: jobs.step, status: jobs.status, startedAt: jobs.startedAt, finishedAt: jobs.finishedAt, waitedMs: jobs.waitedMs, attempts: jobs.attempts })
    .from(jobs)
    .orderBy(desc(jobs.id))
    .all();
  const byStep = new Map<string, typeof rows>();
  for (const row of rows) byStep.set(row.step, [...(byStep.get(row.step) ?? []), row]);
  return [...byStep].map(([step, list]) => {
    const took = list.flatMap((j) => (j.status === "done" && j.startedAt && j.finishedAt ? [j.finishedAt - j.startedAt - j.waitedMs] : []));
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

export function registerRoutes(app: FastifyInstance) {
  app.addHook("onResponse", (req, _reply, done) => {
    if (req.method !== "GET") events.emit("change");
    done();
  });

  registerCarouselRoutes(app);
  registerBuyersRoutes(app);

  app.get("/api/products", () => listProducts());

  app.get("/api/stats/steps", () => stepStats());

  app.get<{ Params: { id: string } }>("/api/products/:id", (req, reply) => {
    const card = listProducts().find((p) => p.id === req.params.id);
    if (!card) return reply.code(404).send({ error: "Không thấy sản phẩm" });
    const latest = db.select().from(runs).where(eq(runs.productId, card.id)).orderBy(desc(runs.id)).get();
    const history = db.select().from(jobs).where(eq(jobs.productId, card.id)).orderBy(desc(jobs.id)).limit(40).all();
    return {
      ...card,
      run: latest ?? null,
      used: variantsUsed(card.id, 0),
      jobs: history.map(toJob),
      posts: postsWithStats(card.id),
      uploads: productUploads(card.id),
      related: card.kind === "footage" ? relatedVideos(shopeeItemId(card.shopeeUrl), "footage") : [],
    };
  });

  for (const kind of ["buyers", "versus"] as const) {
    app.get(`/api/${kind}`, () => listBuyers(kind));
    app.get<{ Params: { id: string } }>(`/api/${kind}/:id`, (req, reply) => buyersDetail(req.params.id, kind) ?? reply.code(404).send({ error: "Không thấy video này" }));
  }

  app.post("/api/buyers", (req, reply) => {
    const parsed = buyersCreateSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message });
    return createBuyers(parsed.data.name, parsed.data.links);
  });

  app.post<{ Params: { id: string }; Body: { file: string; variantId: string; request: string } }>(
    "/api/products/:id/revise",
    (req) => {
      const { id } = req.params;
      const { file, variantId, request } = req.body;
      // Studio-made variants have no run; check would otherwise move another variant's run to review.
      const runId = runForVariant(id, variantId)?.id ?? null;
      enqueue(id, runId, "ai", [{ step: "revise", payload: { file, variantId, request } }]);
      enqueue(id, runId, "cpu", [{ step: "voice", payload: { file } }, { step: "check", payload: { file } }]);
      return { ok: true };
    },
  );

  app.post<{ Params: { id: string }; Body: { file: string; variantId?: string } }>("/api/products/:id/render", (req) => {
    const { id } = req.params;
    const { file } = req.body;
    const variantId = req.body.variantId ?? (JSON.parse(fs.readFileSync(file, "utf-8")) as { id: string }).id;
    const owner = runForVariant(id, variantId);
    if (owner) db.update(runs).set({ stage: "rendering" }).where(eq(runs.id, owner.id)).run();
    enqueue(id, owner?.id ?? null, "cpu", [{ step: "render", payload: { file } }]);
    return { ok: true };
  });

  app.patch<{ Params: { id: string }; Body: { shopeeUrl?: string; name?: string } }>("/api/products/:id", (req) => {
    const set: { shopeeUrl?: string | null; name?: string | null } = {};
    if (req.body.shopeeUrl !== undefined) set.shopeeUrl = req.body.shopeeUrl.trim() || null;
    if (req.body.name !== undefined) set.name = req.body.name.trim() || null;
    db.insert(products).values({ id: req.params.id, ...set }).onConflictDoUpdate({ target: products.id, set }).run();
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

  app.patch<{ Params: { id: string }; Body: Parameters<typeof updateLead>[1] }>("/api/leads/:id", (req, reply) => {
    try {
      updateLead(Number(req.params.id), req.body);
    } catch (err) {
      return reply.code(404).send({ error: err instanceof Error ? err.message : String(err) });
    }
    return { ok: true };
  });

  app.post<{ Params: { id: string }; Body: { posts: VozPost[]; error: string | null } }>("/api/radar/scans/:id/voz", (req, reply) => {
    try {
      return { added: addVozPosts(Number(req.params.id), req.body.posts, req.body.error) };
    } catch (err) {
      return reply.code(404).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/radar/keywords/suggest", async (_req, reply) => {
    try {
      return { ideas: await suggestKeywords() };
    } catch (err) {
      return reply.code(500).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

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

  const itemIds = z.object({ itemIds: z.array(z.string()).min(1) });

  app.get("/api/sheet", () => sheetOverview());
  app.put("/api/sheet/settings", async (req, reply) => {
    try {
      return await saveSheetSettings(req.body);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof z.ZodError ? err.issues[0]?.message : err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/sheet/scan", (_req, reply) => {
    try {
      return { id: startSheetScan(false) };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/sheet/download", (req, reply) => {
    try {
      return { queued: downloadItems(itemIds.parse(req.body).itemIds) };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post<{ Params: { itemId: string } }>("/api/sheet/items/:itemId/run", (req, reply) => {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message });
    try {
      return makeVideo(req.params.itemId, parsed.data);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.patch<{ Params: { itemId: string } }>("/api/sheet/items/:itemId", (req) => {
    setSkipped(req.params.itemId, z.object({ skipped: z.boolean() }).parse(req.body).skipped);
    return { ok: true };
  });

  app.get("/api/drive", () => driveStatus());

  app.get("/api/drive/activity", () => driveActivity());

  app.get("/api/backup", () => backupStatus());
  app.post("/api/backup", (_req, reply) => backupNow().catch((err: unknown) => reply.code(409).send({ error: err instanceof Error ? err.message : String(err) })));

  app.post("/api/drive/connect", (_req, reply) => {
    try {
      return { url: authUrl() };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Google redirects the browser here, so the answer is a page, not JSON.
  app.get<{ Querystring: { code?: string; state?: string; error?: string } }>("/api/drive/callback", async (req, reply) => {
    let message = "Đã kết nối Google Drive. Đóng tab này và quay lại TECH AFF.";
    try {
      if (!req.query.code || !req.query.state) throw new Error(req.query.error === "access_denied" ? "Bạn đã từ chối quyền truy cập." : "Thiếu mã xác thực từ Google.");
      await finishAuth(req.query.code, req.query.state);
    } catch (err) {
      message = `Không kết nối được: ${err instanceof Error ? err.message : String(err)}`;
    }
    const safe = message.replace(/[<>&]/g, (c) => `&#${c.charCodeAt(0)};`);
    return reply.type("text/html; charset=utf-8").send(`<!doctype html><meta charset="utf-8"><title>Google Drive</title><p style="font:16px system-ui;margin:48px">${safe}</p>`);
  });

  app.delete("/api/drive", async () => {
    await disconnect();
    return { ok: true };
  });

  // Checks a pasted folder link; `save` makes it the default parent.
  app.post<{ Body: { link: string; save?: boolean } }>("/api/drive/folder", async (req, reply) => {
    try {
      if (req.body.save) return await setParent(req.body.link);
      const { id, name, url } = await resolveFolder(req.body.link);
      return { id, name, url };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post<{ Params: { id: string }; Body: { parentId: string; folderName: string; itemId: string } }>("/api/products/:id/drive", (req, reply) => {
    const folderName = req.body.folderName.trim();
    const itemId = req.body.itemId.trim();
    if (!driveStatus().connected) return reply.code(409).send({ error: "Chưa kết nối Google Drive (Cài đặt)" });
    if (!/^\d+$/.test(itemId)) return reply.code(400).send({ error: "ID sản phẩm Shopee chỉ gồm chữ số" });
    if (!folderName.includes(itemId)) return reply.code(400).send({ error: "Tên thư mục phải chứa ID sản phẩm Shopee" });
    const card = listProducts().find((p) => p.id === req.params.id);
    if (!card?.variants.some((v) => v.video)) return reply.code(409).send({ error: "Chưa có video nào render xong" });
    const latest = db.select().from(runs).where(eq(runs.productId, card.id)).orderBy(desc(runs.id)).get();
    enqueue(card.id, latest?.id ?? null, "net", [{ step: "drive", payload: { parentId: req.body.parentId, folderName, itemId } }]);
    return { ok: true };
  });

  app.post<{ Params: { id: string }; Body: { archived: boolean } }>("/api/products/:id/archive", (req) => {
    const { id } = req.params;
    if (req.body.archived) stopAll(id);
    const archivedAt = req.body.archived ? Date.now() : null;
    db.insert(products).values({ id, archivedAt }).onConflictDoUpdate({ target: products.id, set: { archivedAt } }).run();
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>("/api/products/:id", async (req, reply) => {
    const { id } = req.params;
    if (postsWithStats(id).some((p) => p.orders + p.cancelled > 0)) {
      return reply.code(409).send({ error: "Sản phẩm đã có đơn hàng. Lưu trữ thay vì xoá để giữ lịch sử hoa hồng." });
    }
    await removeProduct(id);
    return { ok: true };
  });

  app.post<{ Body: { inputDir: string } }>("/api/inputs/scan", async (req, reply) => {
    const { inputDir } = req.body;
    if (!fs.existsSync(inputDir)) return reply.code(400).send({ error: "Không thấy thư mục này" });
    const inputs = await scanInput(inputDir);
    const suggestedId = slugify(path.basename(inputDir));
    return { inputs, suggestedId };
  });

  app.post("/api/inputs/shopee", async (req, reply) => {
    const parsed = z.object({ inputDir: z.string().min(1), page: shopeePageSchema }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message });
    try {
      return await saveShopee(parsed.data.inputDir, parsed.data.page);
    } catch (err) {
      return reply.code(502).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/runs", (req, reply) => {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message });
    const settings = parsed.data;
    if (fs.existsSync(productDir(settings.id))) return reply.code(409).send({ error: `Đã có sản phẩm ${settings.id}. Đặt id khác.` });
    const row = createRun(settings);
    // Queued first on the product, so inspect waits until the footage is on this machine.
    if (settings.driveFolder) enqueue(settings.id, row.id, "net", [{ step: "drive-input", payload: { folderId: settings.driveFolder, dir: settings.inputDir } }]);
    startAnalysis(settings.id, row.id);
    return row;
  });

  app.post<{ Body: { link: string } }>("/api/inputs/drive", async (req, reply) => {
    try {
      return await previewDriveInput(String(req.body?.link ?? ""));
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post<{ Params: { id: string } }>("/api/products/:id/variants", (req, reply) => {
    const parsed = variantRequestSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message });
    const { mode, note, count } = parsed.data;
    const all = db.select().from(runs).where(eq(runs.productId, req.params.id)).orderBy(desc(runs.id)).all();
    const source = all.find((r) => r.inputs) ?? all[0];
    if (!source) return reply.code(409).send({ error: "Sản phẩm này làm trong studio trước khi có app, app không biết footage gốc ở đâu. Tạo video mới từ thư mục footage." });
    if (!fs.existsSync(source.settings.inputDir)) return reply.code(409).send({ error: `Không còn thư mục footage ${source.settings.inputDir}` });
    const first = nextVariantNumber(source.productId);
    // Queued one after another on the same product, so each later run sees the hooks offered to the one before.
    return Array.from({ length: count }, (_, i) => startVariant(source, `${source.productId}-v${first + i}`, mode, note));
  });

  app.get<{ Params: { id: string } }>("/api/runs/:id", (req, reply) => {
    const row = db.select().from(runs).where(eq(runs.id, Number(req.params.id))).get();
    if (!row) return reply.code(404).send({ error: "Không thấy lần chạy này" });
    const list = db.select().from(jobs).where(eq(jobs.runId, row.id)).orderBy(jobs.id).all();
    return { ...row, jobs: list.map(toJob), used: variantsUsed(row.productId, row.id) };
  });

  // The first run of a product owns its whole folder, so dropping it drops the product too.
  app.delete<{ Params: { id: string } }>("/api/runs/:id", async (req, reply) => {
    const row = db.select().from(runs).where(eq(runs.id, Number(req.params.id))).get();
    if (!row) return reply.code(404).send({ error: "Không thấy lần chạy này" });
    if (!OPEN_STAGES.includes(row.stage)) return reply.code(400).send({ error: "Phiên đã tới bước duyệt, không bỏ được nữa" });
    const others = db.select({ id: runs.id }).from(runs).where(eq(runs.productId, row.productId)).all().filter((r) => r.id !== row.id);
    if (others.length === 0) {
      await removeProduct(row.productId);
      return { removed: "product" };
    }
    stopAll(row.productId, row.id);
    // A later variant may already have its JSON and voice written; the first variant's files are the product's own.
    const variantId = variantIdOf(row);
    if (variantId !== row.productId) {
      const pub = path.join(productDir(row.productId), "public");
      const files = [variantFile(row.productId, variantId), ...["audio", "music", "sfx"].map((k) => path.join(pub, k, variantId))].filter((f) => fs.existsSync(f));
      if (files.length) await run("trash", files);
    }
    db.delete(jobs).where(eq(jobs.runId, row.id)).run();
    db.delete(runs).where(eq(runs.id, row.id)).run();
    fs.rmSync(runDir(row.id), { recursive: true, force: true });
    return { removed: "run" };
  });

  app.post<{ Params: { id: string } }>("/api/runs/:id/music", async (req, reply) => {
    const row = db.select().from(runs).where(eq(runs.id, Number(req.params.id))).get();
    if (!row?.analysis) return reply.code(404).send({ error: "Lần chạy này chưa có kết quả phân tích" });
    return suggestMusic(row.id);
  });

  app.post<{ Params: { id: string } }>("/api/runs/:id/music/discover", async (req, reply) => {
    const parsed = discoverRequestSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message });
    try {
      return await discoverMusic(Number(req.params.id), parsed.data.results);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post<{ Params: { id: string } }>("/api/runs/:id/music/mp3", (req, reply) => {
    const parsed = z.array(trackPageSchema).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message });
    try {
      return setDiscoveredMp3(Number(req.params.id), parsed.data);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get("/api/voices", () => voiceCatalog());

  app.post<{ Params: { id: string } }>("/api/runs/:id/voices", async (req, reply) => {
    const parsed = z.object({ provider: z.enum(VOICE_PROVIDERS), name: z.string() }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message });
    const voice = voiceCatalog().find((v) => v.provider === parsed.data.provider && v.name === parsed.data.name);
    if (!voice) return reply.code(400).send({ error: "Không có giọng này" });
    const id = Number(req.params.id);
    const row = db.select().from(runs).where(eq(runs.id, id)).get();
    if (!row?.analysis) return reply.code(404).send({ error: "Lần chạy này chưa có kết quả phân tích" });
    try {
      const sample = await synthesizeSample(id, voice, sampleText(row));
      // Re-read: another voice may have been added while this one was synthesizing.
      const voices = db.select().from(runs).where(eq(runs.id, id)).get()!.voices.filter((v) => v.provider !== voice.provider || v.name !== voice.name);
      db.update(runs).set({ voices: [...voices, { ...voice, sample }] }).where(eq(runs.id, id)).run();
      return { ...voice, sample };
    } catch (err) {
      return reply.code(500).send({ error: `Không sinh được ${voice.label}: ${err instanceof Error ? err.message.slice(0, 300) : err}` });
    }
  });

  app.post<{ Params: { id: string } }>("/api/runs/:id/reanalyze", (req, reply) => {
    const parsed = z.object({ feedback: z.string().trim().min(1, "Nhập điều cần phân tích lại").max(2000) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message });
    const row = db.select().from(runs).where(eq(runs.id, Number(req.params.id))).get();
    if (!row) return reply.code(404).send({ error: "Không thấy lần chạy này" });
    if (row.stage !== "choosing") return reply.code(400).send({ error: "Chỉ phân tích lại được khi đang chọn cấu hình" });
    startReanalysis(row, parsed.data.feedback);
    return { ok: true };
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

  app.post<{ Params: { id: string } }>("/api/jobs/:id/answer", (req, reply) => {
    const parsed = askAnswerSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Câu trả lời không hợp lệ" });
    if (!answer(Number(req.params.id), parsed.data)) return reply.code(409).send({ error: "Yêu cầu này không còn chờ trả lời" });
    return { ok: true };
  });

  app.get("/api/asks", (): PendingAsk[] =>
    db
      .select({ jobId: jobs.id, productId: jobs.productId, step: jobs.step, ask: jobs.ask })
      .from(jobs)
      .where(isNotNull(jobs.ask))
      .all()
      .flatMap((j) => (j.ask ? [{ ...j, ask: j.ask }] : [])),
  );

  app.get("/api/claude/rules", () => allowRules());
  app.put<{ Body: unknown }>("/api/claude/rules", (req, reply) => {
    const parsed = z.array(z.string().min(1)).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Danh sách luật không hợp lệ" });
    setAllowRules(parsed.data);
    return allowRules();
  });

  app.get("/api/tracks", () => listTracks());

  app.post("/api/tracks", async (req, reply) => {
    const part = await req.file();
    if (!part) return reply.code(400).send({ error: "Chưa có file" });
    const file = path.join(config.musicDir, path.basename(part.filename));
    await pipeline(part.file, fs.createWriteStream(file));
    const field = part.fields.sourceUrl;
    const sourceUrl = field && "value" in field ? String(field.value) : null;
    // Only tracks found through the extension carry the flag; a manual upload stays unknown.
    const flag = part.fields.contentId;
    const contentId = flag && "value" in flag ? flag.value === "true" : null;
    const title = path.parse(file).name;
    db.insert(tracks).values({ file, title, sourceUrl, contentId }).onConflictDoUpdate({ target: tracks.file, set: { title, sourceUrl, contentId } }).run();
    return { file };
  });

  app.post("/api/system/pick-folder", async (req, reply) => {
    // The macOS dialog opens on this machine's screen, where nobody on another machine can answer it.
    if (!isLocal(req.headers.host)) return reply.code(400).send({ error: "Hộp thoại chọn thư mục chỉ mở trên iMac. Từ máy khác, dán link thư mục Google Drive." });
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

  // output/ holds the versus renders, which the app plays in place rather than copying.
  const roots = [config.productsDir, config.dataDir, config.musicDir, path.join(config.root, "output"), ...carouselAssetRoots];
  app.get<{ Querystring: { p: string } }>("/api/media", (req, reply) => {
    const file = path.resolve(req.query.p);
    const root = roots.find((r) => file.startsWith(r + path.sep));
    if (!root || !fs.existsSync(file)) return reply.code(404).send({ error: "Không thấy file" });
    return reply.sendFile(path.relative(root, file), root);
  });

  // cdn.pixabay.com ignores Range and always returns the whole file, so <audio> can't seek against it directly.
  // Cache the preview once, then serve it with @fastify/static which honours Range like library tracks.
  app.get<{ Querystring: { u: string } }>("/api/audio", async (req, reply) => {
    let url: URL;
    try {
      url = new URL(req.query.u);
    } catch {
      return reply.code(400).send({ error: "URL không hợp lệ" });
    }
    if (url.protocol !== "https:" || url.hostname !== "cdn.pixabay.com") return reply.code(403).send({ error: "Chỉ nhận nhạc từ Pixabay" });
    const dir = path.join(config.dataDir, "cache", "audio");
    const file = path.join(dir, `${crypto.createHash("sha1").update(url.href).digest("hex")}.mp3`);
    if (!fs.existsSync(file)) {
      const upstream = await fetch(url);
      if (!upstream.ok || !upstream.body) return reply.code(502).send({ error: `Pixabay trả ${upstream.status}` });
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${file}.part`;
      await pipeline(Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]), fs.createWriteStream(tmp));
      fs.renameSync(tmp, file);
    }
    return reply.sendFile(path.relative(config.dataDir, file), config.dataDir);
  });

  // Serves a product's video/cover from Google Drive (which honours Range), so the UI keeps showing them after the local files are deleted.
  app.get<{ Querystring: { productId: string; name: string } }>("/api/drive/media", async (req, reply) => {
    const { productId, name } = req.query;
    const fileId = productId && name ? driveFileId(productId, name) : null;
    if (!fileId) return reply.code(404).send({ error: "Không thấy file trên Drive" });
    const upstream = await driveStream(fileId, req.headers.range);
    reply.code(upstream.status);
    for (const h of ["content-type", "content-length", "content-range", "accept-ranges"]) {
      const v = upstream.headers.get(h);
      if (v) reply.header(h, v);
    }
    if (!upstream.headers.get("accept-ranges")) reply.header("accept-ranges", "bytes");
    return reply.send(upstream.body ? Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]) : null);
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
