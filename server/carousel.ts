import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  bandSpan,
  checkAll,
  CRITERIA,
  hooksAnswerSchema,
  hookSchema,
  IDEA_FORMATS,
  ideaRequestSchema,
  ideasAnswerSchema,
  pageInfoSchema,
  researchSchema,
  RULES_PROMPT,
  scoreAnswerSchema,
  slideSchema,
  specSchema,
  specTexts,
  totalScore,
  type CarouselCard,
  type CarouselDetail,
  type CriterionKey,
  type Hook,
  type IdeaBatch,
  type IdeaRequest,
  type MarketItem,
  type PageInfo,
  type Profile,
  type Slide,
  type Spec,
} from "../shared/carousel.ts";
import { SHOPEE_IMAGE, type JobStatus } from "../shared/contract.ts";
import { askClaude } from "./claude.ts";
import { config } from "./config.ts";
import { db, schema } from "./db/index.ts";
import { enqueue, events, stopAll, toJob, type JobContext } from "./jobs/queue.ts";
import { addManualItem, marketItemsById, marketItemsList, marketWeights } from "./market.ts";

const { carousels, carouselVersions, ideaBatches, jobs, productProfiles } = schema;
const IDEAS_ID = "ideas";
const MAX_ITEMS_IN_PROMPT = 500;
const MAX_FIXES = 2;
const HOOK_COUNT = 8;
const MAX_IMAGES = 6;
const WEB_IMAGES = 8;
export const carouselJobId = (id: number) => `carousel:${id}`;
const root = path.join(config.dataDir, "carousel");
const productAssets = (itemId: string) => path.join(root, "products", itemId);
const exportDir = (id: number) => path.join(root, "exports", String(id));

const template = (file: string) => fs.readFileSync(path.join(config.root, "prompts", file), "utf-8");
const fill = (text: string, values: Record<string, string>) => text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");
const jsonSchemaOf = (s: z.ZodType) => {
  const json: Record<string, unknown> = { ...z.toJSONSchema(s) };
  delete json.$schema;
  return json;
};

/**
 * Asks for structured output, then holds the answer to the content rules: anything that breaks them goes back to Claude
 * with the offending words named, a couple of times at most. What is still wrong after that is shown to the user in red.
 */
async function askChecked<T>(ctx: JobContext, prompt: string, schema: z.ZodType<T>, texts: (answer: T) => { where: string; text: string }[], tools: string[] = []) {
  const jsonSchema = jsonSchemaOf(schema);
  let answer = schema.parse((await askClaude({ prompt, tools, allowed: tools, jsonSchema, signal: ctx.signal, onLine: ctx.log })).structured);
  for (let fix = 1; fix <= MAX_FIXES; fix++) {
    const problems = checkAll(texts(answer));
    if (!problems.length) break;
    ctx.log(`Lần sửa ${fix}: ${problems.length} chỗ phạm quy tắc (${problems.map((p) => p.term).join(", ")})`);
    const list = problems.map((p) => `- ${p.where}: "${p.term}" (${p.why})`).join("\n");
    const again = `${prompt}\n\n## Bản trước vi phạm quy tắc nội dung\n\`\`\`json\n${JSON.stringify(answer)}\n\`\`\`\nCác chỗ phạm:\n${list}\n\nTrả lại TOÀN BỘ kết quả theo đúng schema, giữ nguyên nội dung khác, chỉ viết lại những chỗ phạm cho đúng quy tắc.`;
    answer = schema.parse((await askClaude({ prompt: again, tools: [], jsonSchema, signal: ctx.signal, onLine: ctx.log })).structured);
  }
  return answer;
}

// ───────────────────────── Ideas ─────────────────────────

function batchStatus(batchIds: number[]) {
  if (!batchIds.length) return new Map<number, { status: JobStatus; error: string | null; jobId: number }>();
  const rows = db
    .select()
    .from(jobs)
    .where(and(eq(jobs.productId, IDEAS_ID), inArray(sql`json_extract(${jobs.payload}, '$.batchId')`, batchIds.map(String))))
    .orderBy(desc(jobs.id))
    .all();
  const out = new Map<number, { status: JobStatus; error: string | null; jobId: number }>();
  for (const job of rows) {
    const id = Number(job.payload.batchId);
    if (!out.has(id)) out.set(id, { status: job.status, error: job.error, jobId: job.id });
  }
  return out;
}

export function listIdeaBatches(): IdeaBatch[] {
  const rows = db.select().from(ideaBatches).orderBy(desc(ideaBatches.id)).limit(30).all();
  const status = batchStatus(rows.map((r) => r.id));
  return rows.map((r) => {
    const s = status.get(r.id);
    return { id: r.id, parentId: r.parentId, request: r.request, feedback: r.feedback, ideas: r.ideas, status: s?.status ?? "done", error: s?.error ?? null, jobId: s?.jobId ?? null, createdAt: r.createdAt };
  });
}

export function startIdeas(input: unknown, parentId: number | null = null, feedback: string | null = null) {
  const request = ideaRequestSchema.parse(input);
  if (!marketItemsList().length) throw new Error("Chưa có dữ liệu sản phẩm. Nạp sheet ở tab Dữ liệu trước.");
  const batch = db.insert(ideaBatches).values({ parentId, request, feedback: feedback?.trim() || null, createdAt: Date.now() }).returning().get();
  enqueue(IDEAS_ID, null, "ai", [{ step: "carousel-ideas", payload: { batchId: String(batch.id) } }]);
  return batch;
}

export function startMoreIdeas(batchId: number, feedback: string) {
  const parent = db.select().from(ideaBatches).where(eq(ideaBatches.id, batchId)).get();
  if (!parent) throw new Error("Không thấy danh sách ý tưởng");
  return startIdeas(parent.request, batchId, feedback);
}

function filterItems(request: IdeaRequest) {
  return marketItemsList().filter(
    (item) => (!request.categories.length || request.categories.includes(item.l3)) && (!request.bands.length || (item.band !== null && request.bands.includes(item.band))),
  );
}

async function runIdeas(ctx: JobContext) {
  const batchId = Number(ctx.job.payload.batchId);
  const batch = db.select().from(ideaBatches).where(eq(ideaBatches.id, batchId)).get();
  if (!batch) throw new Error("Danh sách ý tưởng đã bị xoá");
  const items = filterItems(batch.request);
  if (!items.length) throw new Error("Không có sản phẩm nào khớp bộ lọc. Bỏ bớt danh mục hoặc khoảng giá rồi thử lại.");
  const shown = items.slice(0, MAX_ITEMS_IN_PROMPT);
  ctx.log(`${items.length} sản phẩm khớp bộ lọc, gửi ${shown.length} sản phẩm cho Claude`);

  // Every list in the chain, so "Lên danh sách khác" never offers the same idea twice.
  const avoid: string[] = [];
  for (let id = batch.parentId; id; ) {
    const parent = db.select().from(ideaBatches).where(eq(ideaBatches.id, id)).get();
    if (!parent) break;
    avoid.push(...(parent.ideas ?? []).map((i) => i.title));
    id = parent.parentId;
  }
  const r = batch.request;
  const prompt = fill(template("carousel-ideas.md"), {
    rules: RULES_PROMPT,
    items: shown.map((i) => `${i.rank} | ${i.itemId} | ${i.l3 || "-"} | ${i.band ?? "chưa rõ giá"} | ${i.name.slice(0, 110)}`).join("\n"),
    direction: r.direction || "(không có, tự chọn hướng hay nhất để kéo follow)",
    formats: r.formats.length ? r.formats.map((f) => IDEA_FORMATS[f]).join(", ") : "tự chọn, đa dạng",
    count: String(r.count),
    feedback: batch.feedback ? `- Góp ý cho danh sách trước (làm theo): ${batch.feedback}` : "",
    avoid: avoid.length ? `\nĐã đề xuất trước đây, KHÔNG lặp lại hoặc na ná:\n${avoid.map((t) => `- ${t}`).join("\n")}` : "",
  });
  const known = new Set(items.map((i) => i.itemId));
  const answer = await askChecked(ctx, prompt, ideasAnswerSchema, (a) => a.ideas.flatMap((idea, i) => [idea.title, idea.angle, idea.followReason].map((text) => ({ where: `Ý tưởng ${i + 1}`, text }))));
  const ideas = answer.ideas.map((idea) => ({ ...idea, itemIds: [...new Set(idea.itemIds.filter((id) => known.has(id)))] })).filter((idea) => idea.itemIds.length > 0);
  if (!ideas.length) throw new Error("Claude không trả về ý tưởng nào dùng được sản phẩm trong danh sách");
  db.update(ideaBatches).set({ ideas }).where(eq(ideaBatches.id, batchId)).run();
  ctx.log(`${ideas.length} ý tưởng`);
}

// ───────────────────────── Carousels ─────────────────────────

export function createCarousel(batchId: number, index: number) {
  const batch = db.select().from(ideaBatches).where(eq(ideaBatches.id, batchId)).get();
  const idea = batch?.ideas?.[index];
  if (!idea) throw new Error("Không thấy ý tưởng này");
  return db.insert(carousels).values({ batchId, idea, itemIds: idea.itemIds, stage: "profiles", createdAt: Date.now() }).returning().get();
}

const toCard = (r: typeof carousels.$inferSelect): CarouselCard => ({
  id: r.id,
  title: r.idea.title,
  format: r.idea.format,
  stage: r.stage,
  itemCount: r.itemIds.length,
  exportedAt: r.exportedAt,
  createdAt: r.createdAt,
});

export const listCarousels = () => db.select().from(carousels).orderBy(desc(carousels.id)).all().map(toCard);

const getCarousel = (id: number) => {
  const row = db.select().from(carousels).where(eq(carousels.id, id)).get();
  if (!row) throw new Error("Không thấy carousel này");
  return row;
};

function toProfile(itemId: string, row?: typeof productProfiles.$inferSelect): Profile {
  return {
    itemId,
    page: row?.page ?? null,
    pageAt: row?.pageAt ?? null,
    band: row?.page ? bandSpan(row.page.priceMin, row.page.priceMax) : null,
    images: row?.images ?? [],
    research: row?.research ?? null,
    researchAt: row?.researchAt ?? null,
    score: row?.score ?? null,
    scoreAt: row?.scoreAt ?? null,
    overrides: row?.overrides ?? {},
  };
}

function profiles(itemIds: string[]) {
  const rows = itemIds.length ? db.select().from(productProfiles).where(inArray(productProfiles.itemId, itemIds)).all() : [];
  const byId = new Map(rows.map((r) => [r.itemId, r]));
  return itemIds.map((id) => toProfile(id, byId.get(id)));
}

export function carouselDetail(id: number): CarouselDetail & { jobs: (ReturnType<typeof toJob> & { payload: Record<string, string> })[] } {
  const row = getCarousel(id);
  const out = exportDir(id);
  return {
    ...toCard(row),
    idea: row.idea,
    itemIds: row.itemIds,
    items: marketItemsById(row.itemIds),
    profiles: profiles(row.itemIds),
    hooks: row.hooks,
    hook: row.hook,
    spec: row.spec,
    ignored: row.ignored,
    versions: db
      .select({ id: carouselVersions.id, n: carouselVersions.n, feedback: carouselVersions.feedback, createdAt: carouselVersions.createdAt })
      .from(carouselVersions)
      .where(eq(carouselVersions.carouselId, id))
      .orderBy(desc(carouselVersions.n))
      .all(),
    weights: marketWeights(),
    exportDir: fs.existsSync(out) ? out : null,
    exportFiles: fs.existsSync(out) ? fs.readdirSync(out).sort() : [],
    jobs: db.select().from(jobs).where(eq(jobs.productId, carouselJobId(id))).orderBy(desc(jobs.id)).limit(40).all().map((j) => ({ ...toJob(j), payload: j.payload })),
  };
}

export function deleteCarousel(id: number) {
  stopAll(carouselJobId(id));
  db.delete(jobs).where(eq(jobs.productId, carouselJobId(id))).run();
  db.delete(carouselVersions).where(eq(carouselVersions.carouselId, id)).run();
  db.delete(carousels).where(eq(carousels.id, id)).run();
  fs.rmSync(exportDir(id), { recursive: true, force: true });
}

const setCarousel = (id: number, values: Partial<typeof carousels.$inferInsert>) => db.update(carousels).set(values).where(eq(carousels.id, id)).run();

// ───────────────────────── Product profiles ─────────────────────────

const SHOPEE_SITE_NAME = /^shopee việt nam\b/i;

/** The page as the extension read it. Photos come from the images step, which also looks beyond this page. */
export function savePage(carouselId: number, itemId: string, input: unknown) {
  const page = pageInfoSchema.parse(input);
  const row = getCarousel(carouselId);
  if (!row.itemIds.includes(itemId)) throw new Error("Sản phẩm không thuộc carousel này");
  // The site's own title instead of a product name means the page was a login wall or a block page.
  if (SHOPEE_SITE_NAME.test(page.name)) throw new Error("Trang sản phẩm chưa tải được (bị chặn hoặc cần đăng nhập). Mở link, xử lý rồi đọc lại.");
  const pageAt = Date.now();
  db.insert(productProfiles)
    .values({ itemId, page, pageAt })
    .onConflictDoUpdate({ target: productProfiles.itemId, set: { page, pageAt } })
    .run();
  enqueue(carouselJobId(carouselId), null, "ai", [
    { step: "carousel-images", payload: { itemId } },
    { step: "carousel-research", payload: { itemId } },
    { step: "carousel-score", payload: { itemId } },
  ]);
  return { ok: true };
}

export function startImages(carouselId: number, itemId: string) {
  const row = getCarousel(carouselId);
  if (!row.itemIds.includes(itemId)) throw new Error("Sản phẩm không thuộc carousel này");
  enqueue(carouselJobId(carouselId), null, "ai", [{ step: "carousel-images", payload: { itemId } }]);
}

// ───────────────────────── Swapping a product ─────────────────────────

const SWAP_SUGGESTIONS = 3;
const MAX_SWAP_CANDIDATES = 400;
const swapAnswerSchema = z.object({ suggestions: z.array(z.object({ itemId: z.string(), reason: z.string() })) });
export type SwapSuggestion = { item: MarketItem; reason: string };

/** Puts another product in this one's place: same position in the list, in the slides and the cover. */
export function replaceItem(carouselId: number, oldItemId: string, input: { itemId?: string; text?: string }) {
  const row = getCarousel(carouselId);
  const at = row.itemIds.indexOf(oldItemId);
  if (at < 0) throw new Error("Sản phẩm không thuộc carousel này");
  const next = input.itemId ? marketItemsById([input.itemId])[0] : input.text ? addManualItem(input.text) : undefined;
  if (!next) throw new Error("Không thấy sản phẩm thay thế");
  if (row.itemIds.includes(next.itemId)) throw new Error("Sản phẩm này đã có trong carousel");
  const itemIds = row.itemIds.map((id) => (id === oldItemId ? next.itemId : id));
  const swap = (id: string) => (id === oldItemId ? next.itemId : id);
  // The ids move with the swap so photos and scores follow; the written text still talks about the old product.
  const spec: Spec | null = row.spec
    ? {
        ...row.spec,
        slides: row.spec.slides.map((sl) =>
          sl.kind === "cover" ? { ...sl, itemIds: sl.itemIds.map(swap) } : sl.kind === "summary" ? { ...sl, rows: sl.rows.map((r) => ({ ...r, itemId: swap(r.itemId) })) } : "itemId" in sl ? { ...sl, itemId: swap(sl.itemId) } : sl,
        ),
      }
    : null;
  setCarousel(carouselId, { itemIds, spec, stage: "profiles" });
  const profile = profileRow(next.itemId);
  const steps = [
    ...(profile?.images.length ? [] : [{ step: "carousel-images", payload: { itemId: next.itemId } }]),
    ...(profile?.score ? [] : [{ step: "carousel-research", payload: { itemId: next.itemId } }, { step: "carousel-score", payload: { itemId: next.itemId } }]),
  ];
  if (steps.length) enqueue(carouselJobId(carouselId), null, "ai", steps);
  events.emit("change");
  return { item: next, rewrite: row.hooks.length > 0 || !!row.spec };
}

/** A few products from the reference list that could take this one's place, for the user to choose from. */
export async function suggestSwap(carouselId: number, itemId: string, feedback: string): Promise<SwapSuggestion[]> {
  const row = getCarousel(carouselId);
  if (!row.itemIds.includes(itemId)) throw new Error("Sản phẩm không thuộc carousel này");
  const current = marketItemsById(row.itemIds);
  const target = current.find((i) => i.itemId === itemId);
  const all = marketItemsList().filter((i) => !row.itemIds.includes(i.itemId));
  // Same category first, so a charger is replaced by a charger, then the rest if that leaves too few.
  const same = target?.l3 ? all.filter((i) => i.l3 === target.l3) : [];
  const pool = (same.length >= 20 ? same : all).slice(0, MAX_SWAP_CANDIDATES);
  const nameOf = (id: string) => profileRow(id)?.score?.shortName || marketItemsById([id])[0]?.name || id;
  const prompt = fill(template("carousel-swap.md"), {
    title: row.idea.title,
    format: IDEA_FORMATS[row.idea.format],
    angle: row.idea.angle,
    current: current.map((i) => `- ${nameOf(i.itemId)} (${i.l3 || "?"}, ${i.band ?? "?"})`).join("\n"),
    replace: target ? `${nameOf(itemId)} (${target.l3 || "?"}, ${target.band ?? "?"})` : itemId,
    feedback: feedback.trim() || "(không có)",
    count: String(SWAP_SUGGESTIONS),
    items: pool.map((i) => `${i.itemId} | ${i.name.slice(0, 120)} | ${i.l3} | ${i.band ?? "?"}`).join("\n"),
  });
  const answer = swapAnswerSchema.parse((await askClaude({ prompt, tools: [], jsonSchema: jsonSchemaOf(swapAnswerSchema) })).structured);
  const byId = new Map(pool.map((i) => [i.itemId, i]));
  return answer.suggestions.flatMap((sg) => (byId.has(sg.itemId) ? [{ item: byId.get(sg.itemId)!, reason: sg.reason }] : [])).slice(0, SWAP_SUGGESTIONS);
}

export function startResearch(carouselId: number, itemId: string) {
  getCarousel(carouselId);
  enqueue(carouselJobId(carouselId), null, "ai", [
    // Without a page read the photos come from the web search alone.
    ...(profileRow(itemId)?.images.length ? [] : [{ step: "carousel-images", payload: { itemId } }]),
    { step: "carousel-research", payload: { itemId } },
    { step: "carousel-score", payload: { itemId } },
  ]);
}

export function startScore(carouselId: number, itemId: string, feedback: string) {
  getCarousel(carouselId);
  enqueue(carouselJobId(carouselId), null, "ai", [{ step: "carousel-score", payload: { itemId, feedback } }]);
}

export function setOverrides(itemId: string, input: unknown) {
  const keys = CRITERIA.map((c) => c.key) as [CriterionKey, ...CriterionKey[]];
  const overrides = z.partialRecord(z.enum(keys), z.number().min(0).max(10)).parse(input);
  const updated = db.update(productProfiles).set({ overrides }).where(eq(productProfiles.itemId, itemId)).returning().get();
  if (!updated) throw new Error("Sản phẩm chưa có hồ sơ");
  events.emit("change");
}

const profileRow = (itemId: string) => db.select().from(productProfiles).where(eq(productProfiles.itemId, itemId)).get();
const itemOf = (itemId: string): MarketItem | undefined => marketItemsById([itemId])[0];

const payloadItem = (ctx: JobContext) => {
  const itemId = ctx.job.payload.itemId;
  if (!itemId) throw new Error("Thiếu itemId");
  return itemId;
};

async function runResearch(ctx: JobContext) {
  const itemId = payloadItem(ctx);
  const row = profileRow(itemId);
  const item = itemOf(itemId);
  const name = row?.page?.name || item?.name;
  if (!name) throw new Error("Chưa có thông tin sản phẩm. Bấm Đọc trang trước.");
  ctx.log(`Tìm hiểu: ${name}`);
  const prompt = fill(template("carousel-research.md"), {
    name,
    category: [item?.l2, item?.l3].filter(Boolean).join(" / ") || "Phụ kiện điện tử",
    description: (row?.page?.description ?? "").slice(0, 3000),
  });
  const tools = ["WebSearch", "WebFetch"];
  const answer = await askClaude({ prompt, tools, allowed: tools, jsonSchema: jsonSchemaOf(researchSchema), signal: ctx.signal, onLine: ctx.log });
  const research = researchSchema.parse(answer.structured);
  db.insert(productProfiles)
    .values({ itemId, research, researchAt: Date.now() })
    .onConflictDoUpdate({ target: productProfiles.itemId, set: { research, researchAt: Date.now() } })
    .run();
  ctx.log(`${research.sources.length} nguồn`);
}

// ───────────────────────── Product photos ─────────────────────────

const CUTOUT_SRC = path.join(config.root, "tools", "cutout.swift");
const CUTOUT_BIN = path.join(config.dataDir, "bin", "cutout");
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const MIN_BYTES = 8_000;
const MAX_BYTES = 15_000_000;

const run = (cmd: string, args: string[], timeout: number) =>
  new Promise<string>((resolve, reject) => execFile(cmd, args, { timeout, maxBuffer: 1 << 20 }, (err, stdout, stderr) => (err && !stdout ? reject(new Error(stderr || err.message)) : resolve(stdout))));

/** Built from source on first use and after it changes; macOS Vision does the cutting, so nothing is downloaded. */
async function cutoutBin() {
  const stale = !fs.existsSync(CUTOUT_BIN) || fs.statSync(CUTOUT_BIN).mtimeMs < fs.statSync(CUTOUT_SRC).mtimeMs;
  if (stale) {
    fs.mkdirSync(path.dirname(CUTOUT_BIN), { recursive: true });
    await run("swiftc", ["-O", CUTOUT_SRC, "-o", CUTOUT_BIN], 300_000);
  }
  return CUTOUT_BIN;
}

type Cutout = { ok: boolean; error?: string; coverage?: number; instances?: number; width?: number; height?: number };

export async function cutout(input: string, out: string, preview: string): Promise<Cutout> {
  try {
    return JSON.parse(await run(await cutoutBin(), [input, out, preview], 60_000)) as Cutout;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function fetchImage(url: string, file: string) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "image/avif,image/webp,image/png,image/jpeg,*/*" }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = res.headers.get("content-type") ?? "";
  if (!type.startsWith("image/") || type.includes("svg")) throw new Error(`không phải ảnh (${type || "?"})`);
  const data = Buffer.from(await res.arrayBuffer());
  if (data.length < MIN_BYTES || data.length > MAX_BYTES) throw new Error(`kích thước lạ (${data.length} byte)`);
  fs.writeFileSync(file, data);
}

const webImagesSchema = z.object({ images: z.array(z.object({ url: z.string(), page: z.string(), note: z.string() })) });
const pickSchema = z.object({ keep: z.array(z.object({ n: z.number().int(), why: z.string() })) });

/**
 * Collects photos from the shop page and from anywhere on the web, cuts each one out, and lets Claude look at the
 * cutouts and keep only clean shots of this exact product. Ad banners, shop avatars and logos fall out here.
 */
async function runImages(ctx: JobContext) {
  const itemId = payloadItem(ctx);
  const row = profileRow(itemId);
  const item = itemOf(itemId);
  const name = row?.page?.name || item?.name;
  if (!name) throw new Error("Chưa có tên sản phẩm");
  const dir = productAssets(itemId);
  const work = path.join(dir, "work");
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });

  const shop = (row?.page?.images ?? []).filter((u) => SHOPEE_IMAGE.test(u)).map((u) => ({ url: `${u}@resize_w1000_nl.webp`, from: "trang bán" }));
  ctx.log(`Tìm ảnh trên mạng: ${name}`);
  const tools = ["WebSearch", "WebFetch"];
  const prompt = fill(template("carousel-images.md"), { name, brand: row?.research?.brand ?? "", count: String(WEB_IMAGES) });
  let web: { url: string; from: string }[] = [];
  try {
    const answer = webImagesSchema.parse((await askClaude({ prompt, tools, allowed: tools, jsonSchema: jsonSchemaOf(webImagesSchema), signal: ctx.signal, onLine: ctx.log })).structured);
    web = answer.images.filter((i) => /^https?:\/\//.test(i.url)).map((i) => ({ url: i.url, from: i.page }));
  } catch (err) {
    if (ctx.signal.aborted) throw err;
    ctx.log(`Tìm trên mạng lỗi, dùng ảnh trang bán: ${err instanceof Error ? err.message : String(err)}`);
  }
  const candidates = [...new Map([...web, ...shop].map((c) => [c.url, c])).values()];
  ctx.log(`${web.length} ảnh trên mạng, ${shop.length} ảnh trang bán`);

  const cut: { cut: string; preview: string; from: string }[] = [];
  for (const [i, c] of candidates.entries()) {
    if (ctx.signal.aborted) throw new Error("Đã dừng");
    const n = String(i + 1).padStart(2, "0");
    const raw = path.join(work, `${n}.src`);
    try {
      await fetchImage(c.url, raw);
    } catch (err) {
      ctx.log(`Bỏ ảnh ${n}: ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }
    const out = path.join(work, `${n}.png`);
    const preview = path.join(work, `${n}.jpg`);
    const r = await cutout(raw, out, preview);
    // Next to nothing left, or many separate things, means a banner or a collage rather than a product shot.
    if (!r.ok || (r.coverage ?? 0) < 0.03 || (r.instances ?? 0) > 3 || Math.min(r.width ?? 0, r.height ?? 0) < 200) {
      ctx.log(`Bỏ ảnh ${n}: ${r.ok ? "tách nền không ra sản phẩm" : r.error}`);
      continue;
    }
    cut.push({ cut: out, preview, from: c.from });
  }
  // No usable photo is an answer, not a failure: a failed job would hold back every later step of this carousel.
  // The old photos go too, so a banner never stands in for the product; the card asks for a link instead.
  const none = (why: string) => {
    for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
    db.insert(productProfiles).values({ itemId, images: [] }).onConflictDoUpdate({ target: productProfiles.itemId, set: { images: [] } }).run();
    ctx.log(`${why} Dán link ảnh sản phẩm ở thẻ sản phẩm.`);
  };
  if (!cut.length) return none("Không tách được ảnh nào.");

  ctx.log(`Claude xem ${cut.length} ảnh đã tách nền`);
  const files = cut.map((c, i) => `${i + 1}. ${c.preview}`).join("\n");
  const answer = await askClaude({
    prompt: fill(template("carousel-image-pick.md"), { name, files }),
    tools: ["Read"],
    allowed: ["Read"],
    addDirs: [work],
    jsonSchema: jsonSchemaOf(pickSchema),
    signal: ctx.signal,
    onLine: ctx.log,
  });
  const keep = pickSchema
    .parse(answer.structured)
    .keep.filter((k) => k.n >= 1 && k.n <= cut.length)
    .slice(0, MAX_IMAGES);
  for (const k of keep) ctx.log(`Giữ ảnh ${k.n}: ${k.why}`);
  if (!keep.length) return none("Không ảnh nào đạt sau khi tách nền.");

  // Fresh names each run, so the browser and the export never show a cached older photo.
  const stamp = Date.now().toString(36);
  for (const f of fs.readdirSync(dir)) if (f !== "work") fs.rmSync(path.join(dir, f), { recursive: true, force: true });
  const images = keep.map((k, i) => {
    const file = path.join(dir, `${stamp}-${String(i + 1).padStart(2, "0")}.png`);
    fs.copyFileSync(cut[k.n - 1]!.cut, file);
    return file;
  });
  fs.rmSync(work, { recursive: true, force: true });
  db.insert(productProfiles).values({ itemId, images }).onConflictDoUpdate({ target: productProfiles.itemId, set: { images } }).run();
  ctx.log(`${images.length} ảnh sản phẩm đã tách nền`);
}

/** A photo the user found themselves: cut out the same way and added at the end. */
export async function addImageUrl(itemId: string, url: string) {
  if (!/^https?:\/\//.test(url)) throw new Error("Link ảnh phải bắt đầu bằng http");
  const dir = productAssets(itemId);
  fs.mkdirSync(dir, { recursive: true });
  const base = path.join(dir, `${Date.now().toString(36)}-tay`);
  try {
    await fetchImage(url, `${base}.src`);
    const r = await cutout(`${base}.src`, `${base}.png`, `${base}.jpg`);
    if (!r.ok) throw new Error(`Tách nền lỗi: ${r.error}`);
  } finally {
    fs.rmSync(`${base}.src`, { force: true });
    fs.rmSync(`${base}.jpg`, { force: true });
  }
  const images = [...(profileRow(itemId)?.images ?? []), `${base}.png`];
  db.insert(productProfiles).values({ itemId, images }).onConflictDoUpdate({ target: productProfiles.itemId, set: { images } }).run();
  events.emit("change");
  return { images: images.length };
}

/** Reorder or drop photos; only files the profile already has are accepted. */
export function setImages(itemId: string, input: unknown) {
  const next = z.array(z.string()).parse(input);
  const current = profileRow(itemId)?.images ?? [];
  if (next.some((f) => !current.includes(f))) throw new Error("Ảnh không thuộc sản phẩm này");
  for (const f of current) if (!next.includes(f)) fs.rmSync(f, { force: true });
  db.update(productProfiles).set({ images: next }).where(eq(productProfiles.itemId, itemId)).run();
  events.emit("change");
}

function scoringData(itemId: string, page: PageInfo | null) {
  const row = profileRow(itemId);
  const item = itemOf(itemId);
  const reviews = (page?.reviews ?? []).slice(0, 40).map((r) => `${r.stars}★ ${r.text.replace(/\s+/g, " ").slice(0, 300)}`);
  return {
    name: page?.name || item?.name,
    category: item?.l3,
    priceBand: page ? bandSpan(page.priceMin, page.priceMax) : (item?.band ?? null),
    pageRating: page?.ratingScore ?? null,
    pageRatingCount: page?.ratingCount ?? null,
    pageSold: page?.sold ?? null,
    description: page?.description.slice(0, 2500) ?? "",
    reviews,
    research: row?.research ?? null,
  };
}

async function runScore(ctx: JobContext) {
  const itemId = payloadItem(ctx);
  const feedback = ctx.job.payload.feedback ?? "";
  const row = profileRow(itemId);
  const data = scoringData(itemId, row?.page ?? null);
  if (!data.name) throw new Error("Chưa có thông tin sản phẩm. Bấm Đọc trang trước.");
  ctx.log(`Chấm điểm: ${data.name}`);
  const prompt = fill(template("carousel-score.md"), {
    rules: RULES_PROMPT,
    data: JSON.stringify(data, null, 1),
    band: data.priceBand ?? "chưa rõ",
    feedback: feedback.trim()
      ? `\n## Góp ý của người dùng cho lần chấm trước (làm theo)\nLần chấm trước:\n\`\`\`json\n${JSON.stringify(row?.score ?? null)}\n\`\`\`\nGóp ý: ${feedback.trim()}`
      : "",
  });
  const score = await askChecked(ctx, prompt, scoreAnswerSchema, (a) => [a.shortName, a.verdict, ...a.highlights, ...a.pros, ...a.cons].map((text) => ({ where: "Hồ sơ", text })));
  db.insert(productProfiles)
    .values({ itemId, score, scoreAt: Date.now() })
    .onConflictDoUpdate({ target: productProfiles.itemId, set: { score, scoreAt: Date.now() } })
    .run();
}

/** What hooks and slides are written from: bands and Tech Tiện scores only, never the page's own numbers. */
function productsBrief(itemIds: string[]) {
  const weights = marketWeights();
  return profiles(itemIds).map((p) => {
    const item = itemOf(p.itemId);
    return {
      itemId: p.itemId,
      name: p.score?.shortName || p.page?.name || item?.name,
      priceBand: p.band ?? item?.band ?? null,
      techTienScore: totalScore(p.score, p.overrides, weights),
      criteria: CRITERIA.map((c) => ({ label: c.label, score: p.overrides[c.key] ?? p.score?.criteria.find((x) => x.key === c.key)?.score ?? null })),
      highlights: p.score?.highlights ?? [],
      pros: p.score?.pros ?? [],
      cons: p.score?.cons ?? [],
      verdict: p.score?.verdict ?? "",
      brand: p.research?.brand ?? "",
      brandNote: p.research?.brandNote ?? "",
      specs: p.research?.specs ?? [],
      issues: p.research?.issues ?? [],
    };
  });
}

// ───────────────────────── Hooks ─────────────────────────

export function startHooks(id: number, input: { feedback?: string; index?: number }) {
  const row = getCarousel(id);
  if (input.index !== undefined && !row.hooks[input.index]) throw new Error("Không thấy hook này");
  enqueue(carouselJobId(id), null, "ai", [
    { step: "carousel-hooks", payload: { feedback: input.feedback?.trim() ?? "", ...(input.index !== undefined ? { index: String(input.index) } : {}) } },
  ]);
  if (row.stage === "profiles") setCarousel(id, { stage: "hooks" });
}

export function saveHooks(id: number, input: unknown) {
  const body = z.object({ hooks: z.array(hookSchema.extend({ pinned: z.boolean().optional() })), hook: z.number().int().nullable() }).parse(input);
  if (body.hook !== null && !body.hooks[body.hook]) throw new Error("Hook đã chọn không tồn tại");
  setCarousel(id, { hooks: body.hooks, hook: body.hook });
}

async function runHooks(ctx: JobContext) {
  const id = Number(ctx.job.productId.split(":")[1]);
  const row = getCarousel(id);
  const index = ctx.job.payload.index === undefined ? null : Number(ctx.job.payload.index);
  const feedback = ctx.job.payload.feedback ?? "";
  const keep = index === null ? row.hooks.filter((h) => h.pinned) : [];
  const count = index === null ? Math.max(1, HOOK_COUNT - keep.length) : 1;
  const existing =
    index !== null
      ? `\n## Hook cần viết lại\n\`\`\`json\n${JSON.stringify(row.hooks[index])}\n\`\`\`\nViết 1 hook thay thế theo góp ý.`
      : row.hooks.length
        ? `\n## Hook đã có (${keep.length ? "giữ các hook ghim, viết hook mới khác hẳn" : "viết bộ mới khác các hook này"})\n${row.hooks.map((h) => `- ${h.title}${h.pinned ? " (ghim)" : ""}`).join("\n")}`
        : "";
  const prompt = fill(template("carousel-hooks.md"), {
    rules: RULES_PROMPT,
    idea: JSON.stringify(row.idea, null, 1),
    products: JSON.stringify(productsBrief(row.itemIds), null, 1),
    existing,
    feedback: feedback ? `\n## Góp ý của người dùng (làm theo)\n${feedback}` : "",
    count: String(count),
  });
  const answer = await askChecked(ctx, prompt, hooksAnswerSchema, (a) => a.hooks.flatMap((h, i) => [h.title, h.subtitle].map((text) => ({ where: `Hook ${i + 1}`, text }))));
  const fresh: Hook[] = answer.hooks.slice(0, count);
  if (!fresh[0]) throw new Error("Claude không trả về hook nào");
  const latest = getCarousel(id);
  if (index !== null) {
    const hooks = [...latest.hooks];
    hooks[index] = { ...fresh[0], pinned: hooks[index]?.pinned ?? false };
    setCarousel(id, { hooks, stage: latest.stage === "profiles" ? "hooks" : latest.stage });
  } else {
    const pinned = latest.hooks.filter((h) => h.pinned);
    const chosen = latest.hook !== null ? latest.hooks[latest.hook] : undefined;
    const hooks = [...pinned, ...fresh];
    const hook = chosen?.pinned ? hooks.indexOf(chosen) : null;
    setCarousel(id, { hooks, hook: hook === -1 ? null : hook, stage: latest.stage === "profiles" ? "hooks" : latest.stage });
  }
}

// ───────────────────────── Slides ─────────────────────────

function cleanSlides(slides: Slide[], itemIds: string[], previous?: Slide[]) {
  const known = new Set(itemIds);
  return slides
    .map((s): Slide | null => {
      if (s.kind === "cover") return { ...s, itemIds: s.itemIds.filter((i) => known.has(i)) };
      if (s.kind === "summary") return { ...s, rows: s.rows.filter((r) => known.has(r.itemId)) };
      if ((s.kind === "product" || s.kind === "proscons" || s.kind === "score") && !known.has(s.itemId)) return null;
      return s;
    })
    .filter((s): s is Slide => s !== null)
    .map((s, i) => {
      // Keep the photo the user picked when Claude rewrites the same kind of slide in place.
      const before = previous?.[i];
      return before && before.kind === s.kind && before.image !== undefined ? { ...s, image: before.image } : s;
    });
}

function addVersion(id: number, spec: Spec, feedback: string | null) {
  const last = db.select({ n: carouselVersions.n }).from(carouselVersions).where(eq(carouselVersions.carouselId, id)).orderBy(desc(carouselVersions.n)).get();
  db.insert(carouselVersions)
    .values({ carouselId: id, n: (last?.n ?? 0) + 1, spec, feedback, createdAt: Date.now() })
    .run();
}

export function startSlides(id: number) {
  const row = getCarousel(id);
  if (row.hook === null || !row.hooks[row.hook]) throw new Error("Chọn một hook trước");
  enqueue(carouselJobId(id), null, "ai", [{ step: "carousel-slides" }]);
}

export function startRevise(id: number, input: unknown) {
  const body = z.object({ feedback: z.string().trim().min(1, "Nhập góp ý"), slide: z.number().int().min(0).optional() }).parse(input);
  const row = getCarousel(id);
  if (!row.spec) throw new Error("Chưa có nội dung để sửa");
  if (body.slide !== undefined && !row.spec.slides[body.slide]) throw new Error("Không thấy slide này");
  enqueue(carouselJobId(id), null, "ai", [{ step: "carousel-revise", payload: { feedback: body.feedback, ...(body.slide !== undefined ? { slide: String(body.slide) } : {}) } }]);
}

export function saveSpec(id: number, input: unknown) {
  const body = z
    .object({ spec: specSchema.extend({ slides: z.array(slideSchema.and(z.object({ image: z.number().int().min(0).optional() }))) }), ignored: z.array(z.string()).optional() })
    .parse(input);
  const row = getCarousel(id);
  setCarousel(id, { spec: { ...body.spec, slides: cleanSlides(body.spec.slides as Slide[], row.itemIds) }, ...(body.ignored ? { ignored: body.ignored } : {}) });
}

export function restoreVersion(id: number, versionId: number) {
  const version = db.select().from(carouselVersions).where(and(eq(carouselVersions.id, versionId), eq(carouselVersions.carouselId, id))).get();
  if (!version) throw new Error("Không thấy phiên bản này");
  setCarousel(id, { spec: version.spec });
  addVersion(id, version.spec, `Khôi phục bản ${version.n}`);
}

async function runSlides(ctx: JobContext) {
  const id = Number(ctx.job.productId.split(":")[1]);
  const row = getCarousel(id);
  const hook = row.hook !== null ? row.hooks[row.hook] : undefined;
  if (!hook) throw new Error("Chưa chọn hook");
  const prompt = fill(template("carousel-slides.md"), {
    rules: RULES_PROMPT,
    idea: JSON.stringify(row.idea, null, 1),
    hook: JSON.stringify({ title: hook.title, subtitle: hook.subtitle }),
    products: JSON.stringify(productsBrief(row.itemIds), null, 1),
    slides: String(row.idea.slides),
  });
  const answer = (await askChecked(ctx, prompt, specSchema, (a) => specTexts(a as Spec))) as Spec;
  const spec: Spec = { ...answer, slides: cleanSlides(answer.slides, row.itemIds) };
  setCarousel(id, { spec, stage: "slides" });
  addVersion(id, spec, "Bản đầu");
}

async function runRevise(ctx: JobContext) {
  const id = Number(ctx.job.productId.split(":")[1]);
  const row = getCarousel(id);
  if (!row.spec) throw new Error("Chưa có nội dung");
  const feedback = ctx.job.payload.feedback ?? "";
  const slide = ctx.job.payload.slide === undefined ? null : Number(ctx.job.payload.slide);
  const base = {
    rules: RULES_PROMPT,
    products: JSON.stringify(productsBrief(row.itemIds), null, 1),
    spec: JSON.stringify(row.spec, null, 1),
    feedback,
  };
  if (slide !== null) {
    const one = z.object({ slide: slideSchema });
    const prompt = fill(template("carousel-revise.md"), {
      ...base,
      target: `Chỉ sửa **slide ${slide + 1}** (kind "${row.spec.slides[slide]?.kind}"). Có thể đổi kind nếu góp ý yêu cầu.`,
      output: "Trả về `slide`: slide đã sửa, đúng schema.",
    });
    const answer = await askChecked(ctx, prompt, one, (a) => specTexts({ slides: [a.slide], caption: "", hashtags: [], pinned: "" }));
    const latest = getCarousel(id).spec ?? row.spec;
    const slides = [...latest.slides];
    slides[slide] = answer.slide;
    const spec: Spec = { ...latest, slides: cleanSlides(slides, row.itemIds, latest.slides) };
    setCarousel(id, { spec });
    addVersion(id, spec, `Slide ${slide + 1}: ${feedback}`);
    return;
  }
  const prompt = fill(template("carousel-revise.md"), { ...base, target: "Góp ý cho **cả bài** (slide, caption, hashtag, bình luận ghim).", output: "Trả về toàn bộ bài đã sửa, đúng schema." });
  const answer = (await askChecked(ctx, prompt, specSchema, (a) => specTexts(a as Spec))) as Spec;
  const latest = getCarousel(id).spec ?? row.spec;
  const spec: Spec = { ...answer, slides: cleanSlides(answer.slides, row.itemIds, latest.slides) };
  setCarousel(id, { spec });
  addVersion(id, spec, feedback);
}

// ───────────────────────── Export ─────────────────────────

export function textViolations(id: number) {
  const row = getCarousel(id);
  return row.spec ? checkAll(specTexts(row.spec), row.ignored) : [];
}

export function saveExport(id: number, files: { name: string; data: Buffer }[]) {
  const row = getCarousel(id);
  if (!row.spec) throw new Error("Chưa có nội dung");
  const problems = textViolations(id);
  if (problems.length) throw new Error(`Còn ${problems.length} chỗ phạm quy tắc nội dung, sửa xong mới xuất được`);
  if (!files.length) throw new Error("Không nhận được ảnh nào");
  const dir = exportDir(id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files) {
    if (!/^\d{2}\.png$/.test(f.name)) throw new Error(`Tên file không hợp lệ: ${f.name}`);
    fs.writeFileSync(path.join(dir, f.name), f.data);
  }
  const spec = row.spec;
  fs.writeFileSync(path.join(dir, "caption.txt"), `${spec.caption}\n\n${spec.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ")}\n`);
  fs.writeFileSync(path.join(dir, "binh-luan-ghim.txt"), `${spec.pinned}\n`);
  // For the user's own use (bio, link pages); never printed on a slide.
  const items = marketItemsById(row.itemIds);
  fs.writeFileSync(path.join(dir, "links.txt"), items.map((i) => `${i.name}\n${i.affUrl || i.url}\n`).join("\n"));
  const zip = path.join(dir, `carousel-${id}.zip`);
  execFileSync("zip", ["-q", "-j", zip, ...fs.readdirSync(dir).filter((f) => !f.endsWith(".zip")).map((f) => path.join(dir, f))]);
  setCarousel(id, { exportedAt: Date.now(), stage: "export" });
  return { dir, zip };
}

export const CAROUSEL_STEPS: Record<string, (ctx: JobContext) => Promise<void>> = {
  "carousel-ideas": runIdeas,
  "carousel-images": runImages,
  "carousel-research": runResearch,
  "carousel-score": runScore,
  "carousel-hooks": runHooks,
  "carousel-slides": runSlides,
  "carousel-revise": runRevise,
};

export const carouselAssetRoots = [root];
