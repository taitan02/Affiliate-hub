import { desc, eq } from "drizzle-orm";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  captionSchema,
  cleanReview,
  emptyPipeline,
  GROUPS,
  groupOf,
  hasContent,
  starMismatch,
  starSum,
  listingSchema,
  mediaPickSchema,
  phraseKey,
  qcAnswerSchema,
  researchSchema,
  soundChoiceSchema,
  STICKERS,
  voiceChoiceSchema,
  type Asset,
  type CleanListing,
  type Group,
  type Preflight,
  type SampleRow,
  type SampleStats,
  type StoredResearch,
  type ThemeFacts,
  type BuyersRound,
  type BuyersWork,
  type EditableSpec,
  type Listing,
  type Pipeline,
  type PhraseVoice,
  type QcAnswer,
  type VoiceChoice,
} from "../shared/buyers.ts";
import { parseSpec } from "../shared/buyersSpec.ts";
import { BUYERS_STEPS, type BuyersStep } from "../shared/contract.ts";
import { cutout, fetchImage } from "./carousel.ts";
import { askClaude } from "./claude.ts";
import { config } from "./config.ts";
import { db, schema } from "./db/index.ts";
import { driveStatus, driveUpload } from "./drive.ts";
import { run } from "./exec.ts";
import { enqueue, toJob, type JobContext } from "./jobs/queue.ts";
import { listTracks } from "./music.ts";
import { preflight } from "./buyers-preflight.ts";
import { renderStoryboard } from "./buyers-storyboard.ts";
import { productDir, relFromStudio, studioScript } from "./studio.ts";

const { buyers, buyersVersions, jobs, products } = schema;

const WHISPER_MODEL = "mlx-community/whisper-large-v3-turbo";
const DEFAULT_VOICE: VoiceChoice = { provider: "kokoro", name: "hung_thinh" };
const MAX_SPEC_FIXES = 2;
const MAX_REVIEWS_IN_PROMPT = 450;
/** Longer reviews are cut in the prompt and listed as CẦN XÁC MINH, so a quote never comes from a cut text unflagged. */
const MAX_REVIEW_CHARS = 3000;
/** Spoken length the guidelines ask for. */
const VOICE_RANGE: [number, number] = [60, 75];
/** Seconds of silence a scene's voice ends on before the next scene starts. */
const SCENE_END_PAUSE = 0.12;
const SHEET_CELLS = 12;

// ───────────── files ─────────────

const dir = (id: string) => productDir(id);
const pub = (id: string, rel = "") => path.join(dir(id), "public", rel);
const work = (id: string, rel = "") => path.join(dir(id), "work", rel);
const specFile = (id: string) => path.join(dir(id), "buyers.json");
const roundDir = (id: string, n: number) => path.join(config.dataDir, "buyers", id, `v${n}`);

function readJson<T>(file: string): T | null {
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf-8")) as T) : null;
}
function writeJson(file: string, value: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

export const loadPipeline = (id: string): Pipeline => ({ ...emptyPipeline(), ...readJson<Partial<Pipeline>>(path.join(dir(id), "pipeline.json")) });
function updatePipeline(id: string, change: (p: Pipeline) => void) {
  const p = loadPipeline(id);
  change(p);
  writeJson(path.join(dir(id), "pipeline.json"), p);
  return p;
}
/** Listings with their reviews cleaned (shop replies split off, date and variant parsed); the file itself is left as read. */
const loadListings = (id: string): CleanListing[] =>
  (readJson<Listing[]>(path.join(dir(id), "sources.json")) ?? []).map((l) => ({ ...l, reviews: l.reviews.map(cleanReview) }));
const loadResearch = (id: string) => readJson<StoredResearch>(path.join(dir(id), "research.json"));

/** Keeps the version a step is about to replace under work/history/, so redoing a step never loses the last one. */
function keepCopy(id: string, file: string) {
  const from = path.join(dir(id), file);
  if (!fs.existsSync(from)) return;
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  const ext = path.extname(file);
  fs.mkdirSync(work(id, "history"), { recursive: true });
  fs.copyFileSync(from, work(id, `history/${path.basename(file, ext)}-${stamp}${ext}`));
}

/** What was collected and read, per star level and per group, and the media behind it. */
export function sampleStats(id: string): SampleStats {
  const listings = loadListings(id);
  const pipeline = loadPipeline(id);
  const read = pipeline.researchRead ? new Set(pipeline.researchRead.ids) : null;
  const reviews = listings.flatMap((l) => l.reviews);
  const row = (stars: number[]): SampleRow => {
    const rs = reviews.filter((r) => stars.includes(r.stars));
    return {
      listed: listings.reduce((sum, l) => sum + stars.reduce((a, n) => a + l.stars[5 - n]!, 0), 0),
      collected: rs.length,
      withText: rs.filter(hasContent).length,
      read: read ? rs.filter((r) => read.has(r.id)).length : null,
    };
  };
  const assets = pipeline.assets;
  return {
    perStar: [5, 4, 3, 2, 1].map((star) => ({ star, ...row([star]) })),
    groups: { low: row([...GROUPS.low.stars]), high: row([...GROUPS.high.stars]) },
    total: row([1, 2, 3, 4, 5]),
    media: {
      reviewsWithImages: reviews.filter((r) => r.images.length).length,
      reviewsWithVideos: reviews.filter((r) => r.videos.length).length,
      images: reviews.reduce((n, r) => n + r.images.length, 0),
      videos: reviews.reduce((n, r) => n + r.videos.length, 0),
      picked: pipeline.picks.length,
      downloaded: { img: assets.filter((a) => a.kind === "img" && a.reviewId).length, clip: assets.filter((a) => a.kind === "clip" && a.reviewId).length },
    },
    readAt: pipeline.researchRead?.at ?? null,
  };
}

/** buyers.json as raw JSON: edited in place so fields this file does not know about survive. */
type RawPhrase = { say: string; show?: string; pause?: number; tempo?: number; start?: number; end?: number };
type RawScene = { id: string; kind: string; sfx?: unknown[]; voiceFile?: string; voiceSec?: number; phrases: RawPhrase[]; data: Record<string, unknown> };
export type RawSpec = { id: string; music?: string; voiceName?: string; voiceProvider?: string; shops?: unknown; scenes: RawScene[]; [k: string]: unknown };
function loadSpec(id: string) {
  const spec = readJson<RawSpec>(specFile(id));
  if (!spec) throw new Error("Chưa có kịch bản (buyers.json)");
  return spec;
}
const saveRaw = (id: string, spec: RawSpec) => writeJson(specFile(id), spec);

function row(id: string) {
  const r = db.select().from(buyers).where(eq(buyers.productId, id)).get();
  if (!r || r.kind !== "buyers") throw new Error("Không thấy video này");
  return r;
}
/** Moves the video forward to `stage`; going back (a revision from Bản) leaves it where it is. */
function advance(id: string, stage: BuyersStep) {
  const order = BUYERS_STEPS.map((s) => s.key as BuyersStep);
  if (order.indexOf(stage) > order.indexOf(row(id).stage)) db.update(buyers).set({ stage }).where(eq(buyers.productId, id)).run();
}
/** Redoing research or the script puts the video back at that step, so later steps show as to-do again. */
const moveTo = (id: string, stage: BuyersStep) => db.update(buyers).set({ stage }).where(eq(buyers.productId, id)).run();
const productName = (id: string) => db.select().from(products).where(eq(products.id, id)).get()?.name ?? id;

const prompt_ = (file: string) => fs.readFileSync(path.join(config.root, "prompts", file), "utf-8");
// Every buyers prompt carries the series' editorial rules (prompts/buyers-rules.md) where it says {{rules}}.
const template = (file: string) => prompt_(file).replace("{{rules}}", () => prompt_("buyers-rules.md"));
const fill = (text: string, values: Record<string, string>) => text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");
const jsonSchemaOf = (s: z.ZodType) => {
  const json: Record<string, unknown> = { ...z.toJSONSchema(s) };
  delete json.$schema;
  return json;
};

// ───────────── what the page reads ─────────────

export function buyersWork(id: string): BuyersWork {
  row(id);
  const versions = db.select().from(buyersVersions).where(eq(buyersVersions.productId, id)).orderBy(desc(buyersVersions.n)).all();
  return {
    listings: loadListings(id),
    research: loadResearch(id),
    sample: sampleStats(id),
    pipeline: loadPipeline(id),
    spec: readJson<EditableSpec>(specFile(id)),
    scriptNotes: fs.existsSync(path.join(dir(id), "script-notes.md")) ? fs.readFileSync(path.join(dir(id), "script-notes.md"), "utf-8") : null,
    jobs: db.select().from(jobs).where(eq(jobs.productId, id)).orderBy(desc(jobs.id)).limit(40).all().map((j) => ({ ...toJob(j), payload: j.payload })),
    rounds: versions.map((v): BuyersRound => {
      const out = roundDir(id, v.n);
      const has = (f: string) => fs.existsSync(path.join(out, f));
      return {
        n: v.n,
        draft: has("draft.mp4") ? path.join(out, "draft.mp4") : null,
        sheets: fs.existsSync(out) ? fs.readdirSync(out).filter((f) => /^sheet-\d+\.jpg$/.test(f)).sort().map((f) => path.join(out, f)) : [],
        storyboard: has("storyboard.jpg") ? path.join(out, "storyboard.jpg") : null,
        storyboardNotes: has("storyboard.md") ? fs.readFileSync(path.join(out, "storyboard.md"), "utf-8") : null,
        qc: readJson<QcAnswer>(path.join(out, "qc.json")),
        loudness: has("loudness.txt") ? fs.readFileSync(path.join(out, "loudness.txt"), "utf-8").trim() : null,
        video: v.video && fs.existsSync(v.video) ? v.video : null,
        feedback: v.feedback,
      };
    }),
  };
}

// ───────────── J2: sources ─────────────

export function saveListing(id: string, input: unknown) {
  row(id);
  const listing: Listing = { ...listingSchema.parse(input), readAt: Date.now() };
  const all = loadListings(id).filter((l) => l.url !== listing.url);
  keepCopy(id, "sources.json");
  writeJson(path.join(dir(id), "sources.json"), [...all, listing]);
  // The link as typed (often http://) is replaced by the address the page settled on.
  const r = row(id);
  const same = (l: string) => l.replace(/^http:/, "https:").split("?")[0] === listing.url;
  db.update(buyers).set({ links: [...r.links.filter((l) => !same(l)), listing.url] }).where(eq(buyers.productId, id)).run();
  return { reviews: listing.reviews.length };
}

export function removeListing(id: string, url: string) {
  writeJson(path.join(dir(id), "sources.json"), loadListings(id).filter((l) => l.url !== url));
  const r = row(id);
  const norm = (l: string) => l.replace(/^http:/, "https:").split("?")[0];
  db.update(buyers).set({ links: r.links.filter((l) => norm(l) !== norm(url)) }).where(eq(buyers.productId, id)).run();
}

export function setPicks(id: string, input: unknown) {
  const picks = z.array(mediaPickSchema).parse(input);
  updatePipeline(id, (p) => void (p.picks = picks));
}

/** Downloads the picked media, then has Claude read the reviews: the two do not depend on each other. */
export function startSources(id: string) {
  if (!loadListings(id).some((l) => l.reviews.length)) throw new Error("Chưa đọc được review nào: bấm Đọc review ở từng link trước");
  updatePipeline(id, (p) => void (p.researchFeedback = null));
  enqueue(id, null, "net", [{ step: "buyers-media" }]);
  enqueue(id, null, "ai", [{ step: "buyers-research" }]);
}

/** Re-downloads media and shop photos only (no new research), e.g. after the media step learned something new. */
export function startMedia(id: string) {
  enqueue(id, null, "net", [{ step: "buyers-media" }]);
}

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const short = (url: string) => crypto.createHash("sha1").update(url).digest("hex").slice(0, 8);

async function probe(file: string, signal: AbortSignal) {
  const out = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", file], { signal });
  const json = JSON.parse(out) as { streams?: { width: number; height: number }[]; format?: { duration?: string } };
  const s = json.streams?.[0];
  return { size: s ? ([s.width, s.height] as [number, number]) : null, duration: json.format?.duration ? Number(json.format.duration) : null };
}

async function buyersMedia(ctx: JobContext) {
  const id = ctx.job.productId;
  const { picks } = loadPipeline(id);
  const listings = loadListings(id);
  const reviews = new Map(listings.flatMap((l) => l.reviews.map((r) => [r.id, r])));
  for (const sub of ["img", "clip"]) fs.mkdirSync(pub(id, sub), { recursive: true });
  const tmp = work(id, "download");
  fs.mkdirSync(tmp, { recursive: true });
  const assets: Asset[] = [];
  const note = (reviewId: string | null) => {
    const r = reviewId ? reviews.get(reviewId) : undefined;
    return r ? `review ${r.stars}★: "${r.text.slice(0, 90)}"` : "";
  };

  for (const [i, pick] of picks.entries()) {
    ctx.progress(Math.round((i / Math.max(picks.length, 1)) * 70), `${i + 1}/${picks.length}`);
    const name = `r-${short(pick.url)}`;
    try {
      if (pick.kind === "img") {
        const file = `img/${name}.jpg`;
        if (!fs.existsSync(pub(id, file))) {
          const raw = path.join(tmp, name);
          await fetchImage(pick.url, raw);
          await run("ffmpeg", ["-v", "error", "-y", "-i", raw, "-q:v", "3", pub(id, file)], { signal: ctx.signal });
        }
        const { size } = await probe(pub(id, file), ctx.signal);
        assets.push({ file, kind: "img", size, duration: null, reviewId: pick.reviewId, note: note(pick.reviewId) });
      } else {
        const file = `clip/${name}.mp4`;
        if (!fs.existsSync(pub(id, file))) {
          await run(
            "ffmpeg",
            ["-v", "error", "-y", "-user_agent", UA, "-i", pick.url, "-vf", "scale='min(1080,iw)':-2", "-c:v", "libx264", "-crf", "22", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-an", "-movflags", "+faststart", pub(id, file)],
            { signal: ctx.signal },
          );
        }
        const { size, duration } = await probe(pub(id, file), ctx.signal);
        assets.push({ file, kind: "clip", size, duration, reviewId: pick.reviewId, note: note(pick.reviewId) });
      }
      ctx.log(`${pick.kind === "img" ? "Ảnh" : "Video"} ${name}: xong`);
    } catch (err) {
      ctx.log(`Bỏ qua ${pick.url}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Shop photos, cut out for anatomy/spec/verdict. Banners and collages drop out on the cut-out's own numbers, then
  // Claude keeps only clean shots of the product, as the carousel does.
  const shopImages = [...new Set(listings.flatMap((l) => l.images))].slice(0, 12);
  const cuts: { raw: string; png: string; preview: string; width: number; height: number }[] = [];
  for (const [i, url] of shopImages.entries()) {
    ctx.progress(70 + Math.round((i / shopImages.length) * 20), `Ảnh shop ${i + 1}/${shopImages.length}`);
    const raw = path.join(tmp, `shop-${i + 1}`);
    try {
      await fetchImage(`${url}@resize_w1000_nl.webp`, raw).catch(() => fetchImage(url, raw));
      // Every shop photo is kept as it is for the product intro; the cut-outs below are a separate, stricter set.
      const photo = `img/shop-${i + 1}.jpg`;
      await run("ffmpeg", ["-v", "error", "-y", "-i", raw, "-q:v", "3", pub(id, photo)], { signal: ctx.signal });
      assets.push({ file: photo, kind: "img", size: (await probe(pub(id, photo), ctx.signal)).size, duration: null, reviewId: null, note: `ảnh shop ${i + 1} (xem kỹ: có thể có chữ quảng cáo, giá, voucher)` });
      const png = path.join(tmp, `shop-${i + 1}.png`);
      const preview = path.join(tmp, `shop-${i + 1}-preview.jpg`);
      const r = await cutout(raw, png, preview);
      if (!r.ok || (r.coverage ?? 0) < 0.03 || (r.instances ?? 0) > 3 || Math.min(r.width ?? 0, r.height ?? 0) < 200) {
        ctx.log(`Bỏ ảnh shop ${i + 1}: ${r.ok ? "tách nền không ra sản phẩm" : r.error}`);
        continue;
      }
      cuts.push({ raw, png, preview, width: r.width!, height: r.height! });
    } catch (err) {
      ctx.log(`Ảnh shop ${i + 1}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  // The shop's photo for each colour, named after it, so the intro can show every colour on sale.
  const variants = listings.flatMap((l) => l.variants ?? []).filter((v, i, all) => v.image && all.findIndex((w) => w.name === v.name) === i);
  for (const [i, v] of variants.entries()) {
    const raw = path.join(tmp, `variant-${i + 1}`);
    const photo = `img/variant-${i + 1}.jpg`;
    try {
      await fetchImage(`${v.image}@resize_w600_nl.webp`, raw).catch(() => fetchImage(v.image!, raw));
      await run("ffmpeg", ["-v", "error", "-y", "-i", raw, "-q:v", "3", pub(id, photo)], { signal: ctx.signal });
      assets.push({ file: photo, kind: "img", size: (await probe(pub(id, photo), ctx.signal)).size, duration: null, reviewId: null, note: `ảnh shop cho phân loại "${v.name}"` });
    } catch (err) {
      ctx.log(`Ảnh phân loại ${v.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  let keep: number[] = [];
  if (cuts.length) {
    ctx.progress(92, `Claude xem ${cuts.length} ảnh đã tách nền`);
    const answer = await askClaude({
      prompt: fill(template("carousel-image-pick.md"), { name: productName(id), files: cuts.map((c, i) => `${i + 1}. ${c.preview}`).join("\n") }),
      tools: ["Read"],
      allowed: ["Read"],
      addDirs: [tmp],
      jsonSchema: jsonSchemaOf(z.object({ keep: z.array(z.object({ n: z.number().int(), why: z.string() })) })),
      signal: ctx.signal,
      onLine: ctx.log,
    });
    const picked = (answer.structured as { keep?: { n: number; why: string }[] } | undefined)?.keep ?? [];
    keep = picked.map((k) => k.n).filter((n) => n >= 1 && n <= cuts.length).slice(0, 3);
    for (const k of picked) ctx.log(`Giữ ảnh shop ${k.n}: ${k.why}`);
  }
  for (const old of fs.readdirSync(pub(id, "img")).filter((f) => f.startsWith("product-"))) fs.rmSync(pub(id, `img/${old}`));
  let firstPhoto: string | null = null;
  for (const [i, n] of keep.entries()) {
    const c = cuts[n - 1]!;
    const jpg = `img/product-${i + 1}.jpg`;
    const png = `img/product-${i + 1}.png`;
    await run("ffmpeg", ["-v", "error", "-y", "-i", c.raw, "-q:v", "3", pub(id, jpg)], { signal: ctx.signal });
    fs.copyFileSync(c.png, pub(id, png));
    firstPhoto ??= pub(id, jpg);
    assets.push({ file: jpg, kind: "img", size: (await probe(pub(id, jpg), ctx.signal)).size, duration: null, reviewId: null, note: "ảnh shop" });
    assets.push({ file: png, kind: "cutout", size: [c.width, c.height], duration: null, reviewId: null, note: "ảnh shop đã tách nền" });
  }
  if (!keep.length) ctx.log("Không có ảnh shop sạch nào: kịch bản sẽ chỉ dùng ảnh và video review");
  if (!assets.some((a) => a.kind === "clip") && firstPhoto) {
    const file = "clip/product-1.mp4";
    await run(
      "ffmpeg",
      ["-v", "error", "-y", "-loop", "1", "-i", firstPhoto, "-t", "5", "-vf", "scale=1080:-2,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:white,zoompan=z='1+0.0008*on':d=1:s=1080x1920:fps=30", "-c:v", "libx264", "-pix_fmt", "yuv420p", pub(id, file)],
      { signal: ctx.signal },
    );
    assets.push({ file, kind: "clip", size: [1080, 1920], duration: 5, reviewId: null, note: "ảnh shop chạy chậm, không có clip review" });
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  writeJson(path.join(dir(id), "assets.json"), assets);
  updatePipeline(id, (p) => void (p.assets = assets));
  ctx.log(`${assets.length} file trong public/`);
}

// ───────────── J3: research ─────────────

export function startResearch(id: string, feedback: string) {
  updatePipeline(id, (p) => void (p.researchFeedback = feedback.trim() || null));
  moveTo(id, "research");
  enqueue(id, null, "ai", [{ step: "buyers-research" }]);
}

const vnDate = (ms: number | undefined) => (ms ? new Date(ms).toLocaleDateString("vi-VN") : "chưa rõ");
const listingLine = (l: Listing) =>
  `- ${l.shop || "(không rõ shop)"} trên ${l.platform} (${l.url}), lấy lúc ${vnDate(l.readAt)}: shop ghi ${l.ratingCount ?? "?"} đánh giá, điểm ${l.score ?? "?"}, số đánh giá 5★→1★: ${l.stars.join(" / ")} (cộng lại ${starSum(l)})${starMismatch(l) ? " — CẦN XÁC MINH: tổng phân bổ sao khác tổng shop ghi" : ""}${l.price ? `, giá lúc lấy ${l.price.toLocaleString("vi-VN")}đ` : ""}`;

const sampleLines = (st: SampleStats) =>
  [
    `| Nhóm | Shop có | Đã lấy | Có nội dung người mua (đọc sâu) |`,
    `|---|---|---|---|`,
    ...(["low", "high"] as const).map((g) => `| ${GROUPS[g].label} | ${st.groups[g].listed} | ${st.groups[g].collected} | ${st.groups[g].withText} |`),
  ].join("\n");

/** Group a theme counts in: its reviews' star level decides, never a number Claude typed. */
function themeFacts(ids: string[], stars: Map<string, number>, read: Record<Group, number>): ThemeFacts {
  const n = (g: Group) => ids.filter((i) => stars.has(i) && groupOf(stars.get(i)!) === g).length;
  return { low: { count: n("low"), total: read.low }, high: { count: n("high"), total: read.high } };
}

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
/** A quote is verbatim when each piece of it (split at an ellipsis) appears in the review as written. */
const verbatim = (quote: string, text: string) =>
  quote
    .split(/…|\.\.\./)
    .map(squash)
    .filter(Boolean)
    .every((piece) => squash(text).includes(piece.replace(/^["“]|["”]$/g, "")));

async function buyersResearch(ctx: JobContext) {
  const id = ctx.job.productId;
  const listings = loadListings(id);
  const collected = listings.flatMap((l) => l.reviews.map((r) => ({ ...r, shop: l.shop || l.platform })));
  // Only the buyer's own words are read; reviews that are just labels, media or a shop reply are counted apart.
  const all = collected.filter(hasContent);
  // Low stars first so a cap never drops the complaints, which are the rarer and more useful half.
  const reviews = [...all].sort((a, b) => a.stars - b.stars).slice(0, MAX_REVIEWS_IN_PROMPT);
  const read: Record<Group, number> = { low: reviews.filter((r) => r.stars <= 3).length, high: reviews.filter((r) => r.stars >= 4).length };
  const cut = reviews.filter((r) => r.text.length > MAX_REVIEW_CHARS);
  const feedback = loadPipeline(id).researchFeedback;
  const prompt = fill(template("buyers-research.md"), {
    name: productName(id),
    collectedAt: listings.map((l) => vnDate(l.readAt)).join(", "),
    listings: listings.map(listingLine).join("\n"),
    sample: sampleLines(sampleStats(id)),
    readLow: String(read.low),
    readHigh: String(read.high),
    reviews: reviews
      .map((r) => `[${r.id}] ★${r.stars} · ${r.shop} · ${r.date || "?"}${r.variant ? ` · ${r.variant}` : ""} | ${r.text.replace(/\s+/g, " ").slice(0, MAX_REVIEW_CHARS)}${r.text.length > MAX_REVIEW_CHARS ? " [BỊ CẮT]" : ""}`)
      .join("\n"),
    feedback: feedback ? `\n## Góp ý của người dùng cho lần trước\n\n${feedback}\n` : "",
  });
  ctx.log(`${reviews.length} review gửi Claude: ${read.low} review 1–3★, ${read.high} review 4–5★ (${collected.length - all.length} review không có nội dung người mua)`);
  const answer = await askClaude({ prompt, tools: [], allowed: [], jsonSchema: jsonSchemaOf(researchSchema), signal: ctx.signal, onLine: ctx.log });
  const research: StoredResearch = researchSchema.parse(answer.structured);
  // Claude may cite an id it half-remembers; only ids that were read count. Counts are then the app's, from the ids.
  const known = new Map(reviews.map((r) => [r.id, r]));
  const stars = new Map(reviews.map((r) => [r.id, r.stars]));
  const flags: string[] = [];
  for (const t of research.themes) {
    t.reviewIds = [...new Set(t.reviewIds.filter((r) => known.has(r)))];
    t.quotes = t.quotes.filter((q) => {
      const r = known.get(q.reviewId);
      if (r && verbatim(q.text, r.text)) return true;
      flags.push(`Trích dẫn không khớp nguyên văn review ${q.reviewId} (chủ đề "${t.title}"): đã bỏ khỏi bằng chứng.`);
      return false;
    });
    t.facts = themeFacts(t.reviewIds, stars, read);
    const side = t.group === "all" ? { count: t.facts.low.count + t.facts.high.count, total: read.low + read.high } : t.facts[t.group];
    t.count = side.count;
    t.total = side.total;
    if (t.reviewIds.length <= 1) flags.push(`Chủ đề "${t.title}" chỉ có ${t.reviewIds.length} review: trải nghiệm cá nhân, không nói như vấn đề phổ biến.`);
  }
  for (const s of research.shopIssues) s.reviewIds = s.reviewIds.filter((r) => known.has(r));
  for (const l of listings.filter(starMismatch))
    flags.push(`${l.shop || l.platform}: shop ghi ${l.ratingCount} đánh giá, phân bổ sao cộng lại ${starSum(l)} (lấy lúc ${vnDate(l.readAt)}, ${l.url}).`);
  if (cut.length) flags.push(`Review dài bị cắt trong lúc đọc: ${cut.map((r) => r.id).join(", ")}.`);
  research.verify = [...research.verify, ...flags.map((f) => `[App] ${f}`)];
  research.read = read;
  keepCopy(id, "research.json");
  keepCopy(id, "research.md");
  updatePipeline(id, (p) => void (p.researchRead = { ids: reviews.map((r) => r.id), at: Date.now() }));
  writeJson(path.join(dir(id), "research.json"), research);
  fs.writeFileSync(path.join(dir(id), "research.md"), researchMarkdown(research, listings));
  advance(id, "research");
}

function researchMarkdown(r: StoredResearch, listings: Listing[]) {
  const kinds = { praise: "Khen", complaint: "Chê", mixed: "Trái chiều" };
  return [
    `# ${r.title}`,
    "",
    r.summary,
    "",
    "## Shop",
    ...listings.map(listingLine),
    "",
    "## Chủ đề",
    ...r.themes.flatMap((t) => [
      `### ${kinds[t.kind]}: ${t.title}${t.category ? ` · ${t.category}` : ""}`,
      t.facts
        ? `Trong mẫu đã đọc: ${t.facts.low.count}/${t.facts.low.total} review 1–3★ · ${t.facts.high.count}/${t.facts.high.total} review 4–5★`
        : `${t.count}/${t.total} review`,
      t.detail,
      ...(t.why ? [`Vì sao quan tâm: ${t.why}`] : []),
      ...t.quotes.map((q) => `> "${q.text}" [${q.reviewId}]`),
      "",
    ]),
    "## Lỗi shop / giao hàng",
    ...(r.shopIssues.length ? r.shopIssues.map((s) => `- ${s.title} (${s.shop}, ${s.count})`) : ["- Không có"]),
    "",
    "## Hợp / không hợp",
    ...r.who.fits.map((w) => `- Hợp: ${w}`),
    ...r.who.notFor.map((w) => `- Không hợp: ${w}`),
    "",
    ...(r.value ? ["## Đáng tiền", r.value, ""] : []),
    ...(r.sample ? ["## Mẫu đã đọc", r.sample, ""] : []),
    "## Cần xác minh",
    ...(r.verify?.length ? r.verify.map((v) => `- ${v}`) : ["- Không có"]),
    "",
    "## Hướng hook",
    ...r.hooks.map((h, i) => `${i + 1}. ${h.angle}: "${h.line}" (${h.why})`),
    "",
  ].join("\n");
}

// ───────────── J3: script ─────────────

export function startScript(id: string, hook: number, feedback: string) {
  const research = loadResearch(id);
  if (!research) throw new Error("Chưa có nghiên cứu");
  if (!research.hooks[hook]) throw new Error("Chọn một hướng hook");
  updatePipeline(id, (p) => {
    p.hook = hook;
    p.scriptFeedback = feedback.trim() || null;
  });
  moveTo(id, "script");
  enqueue(id, null, "ai", [{ step: "buyers-script" }]);
}

/** Colours on sale: the listing's own variant names, or failing that the variants buyers' reviews name. */
function colorsOf(listings: CleanListing[]) {
  const fromListing = listings.flatMap((l) => (l.variants ?? []).map((v) => v.name));
  const fromReviews = listings.flatMap((l) => l.reviews.map((r) => r.variant));
  const names = (fromListing.length ? fromListing : fromReviews).map((v) => v.replace(/\[[^\]]*\]\s*/g, "").split(",")[0]!.trim()).filter(Boolean);
  const counts = new Map<string, number>();
  for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1);
  return { names: [...counts.keys()], source: fromListing.length ? "phân loại của shop" : "phân loại người mua ghi trong review (CẦN XÁC MINH là đủ màu đang bán)" };
}

/** The listings as the kit shows them: the listing's own total and star counts, and how many reviews were read deeply. */
function shopsOf(listings: Listing[], readIds?: string[]) {
  const read = readIds ? new Set(readIds) : null;
  return [...listings]
    .sort((a, b) => (b.ratingCount ?? 0) - (a.ratingCount ?? 0))
    .slice(0, 4)
    .map((l) => ({
      name: l.shop || l.name.slice(0, 30),
      ratings: l.ratingCount ?? starSum(l),
      read: read ? l.reviews.filter((r) => read.has(r.id)).length : l.reviews.filter(hasContent).length,
      stars: l.stars,
      ...(l.price ? { price: l.price } : {}),
      ...(l.readAt ? { asOf: vnDate(l.readAt) } : {}),
    }));
}

/** Copies the meme file behind each scene's reaction sticker into public/; a sticker with no file is dropped. */
function placeStickers(id: string, spec: RawSpec, log?: (line: string) => void) {
  for (const s of spec.scenes as (RawScene & { sticker?: { emoji: string } })[]) {
    if (!s.sticker) continue;
    const file = STICKERS[s.sticker.emoji];
    const from = file && config.memeDir ? path.join(config.memeDir, `${file}.png`) : null;
    if (file && from && fs.existsSync(from)) {
      fs.mkdirSync(pub(id, "stickers"), { recursive: true });
      fs.copyFileSync(from, pub(id, `stickers/${file}.png`));
    } else {
      log?.(`Cảnh ${s.id}: không có sticker ${s.sticker.emoji}, bỏ`);
      delete s.sticker;
    }
  }
}

/** Puts back what the app owns whatever Claude wrote, then validates against the kit's schema. */
/** Footage marks are boxes on the source video, so the kit needs each clip's size to map them through the crop. */
function fillClipSizes(id: string, spec: RawSpec) {
  const file = path.join(dir(id), "assets.json");
  if (!fs.existsSync(file)) return;
  const sizes = new Map((JSON.parse(fs.readFileSync(file, "utf8")) as Asset[]).map((a) => [a.file, a.size]));
  for (const s of spec.scenes) {
    if (s.kind !== "feature") continue;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const b of ((s.data as any).beats ?? []) as any[]) {
      const clips = b.layout === "media" ? [b.clip] : b.layout === "split" ? (b.sides ?? []).map((x: { clip: unknown }) => x.clip) : [];
      for (const c of clips) {
        const size = c?.src ? sizes.get(c.src) : undefined;
        if (size) c.size = size;
      }
    }
  }
}

/** A few frames from every review clip, so the script can see what is on screen when it places a mark or a freeze. */
async function clipFrames(id: string, signal?: AbortSignal): Promise<string[]> {
  const file = path.join(dir(id), "assets.json");
  if (!fs.existsSync(file)) return [];
  const lines: string[] = [];
  for (const a of JSON.parse(fs.readFileSync(file, "utf8")) as Asset[]) {
    if (a.kind !== "clip" || !a.duration) continue;
    const name = path.basename(a.file, path.extname(a.file));
    const secs = [...new Set([0.5, a.duration * 0.25, a.duration * 0.5, a.duration * 0.75].map((x) => Math.round(Math.min(x, a.duration! - 0.2) * 10) / 10))];
    const outs: string[] = [];
    for (const sec of secs) {
      const out = `frames/${name}-${sec}s.jpg`;
      if (!fs.existsSync(pub(id, out))) {
        fs.mkdirSync(pub(id, "frames"), { recursive: true });
        await run("ffmpeg", ["-v", "error", "-y", "-ss", String(sec), "-i", pub(id, a.file), "-frames:v", "1", "-vf", "scale=360:-2", pub(id, out)], { signal }).catch(() => undefined);
      }
      if (fs.existsSync(pub(id, out))) outs.push(`${sec}s`);
    }
    if (outs.length) lines.push(`- \`${a.file}\` (${a.duration}s): khung hình ở ${outs.join(", ")} → \`${relFromStudio(pub(id, "frames"))}/${name}-<giây>s.jpg\``);
  }
  return lines;
}

function normalizeSpec(id: string) {
  const spec = loadSpec(id);
  const shops = shopsOf(loadListings(id), loadPipeline(id).researchRead?.ids);
  Object.assign(spec, { id, renderer: "kit", assetRoot: "" }, shops.length ? { shops } : {});
  spec.music ??= "music/bed.mp3";
  placeStickers(id, spec);
  fillClipSizes(id, spec);
  for (const s of spec.scenes) {
    s.voiceFile = `voice/${s.id}.wav`;
    s.voiceSec = s.voiceSec && s.voiceSec > 0 ? s.voiceSec : 1;
    for (const p of s.phrases) {
      p.pause ??= 0.3;
      p.start ??= 0;
      p.end ??= 0;
    }
  }
  saveRaw(id, spec);
  parseSpec(spec);
}

const writeTools = (id: string) => {
  const folder = relFromStudio(dir(id));
  return { tools: ["Read", "Glob", "Grep", "Edit", "Write"], allowed: ["Read", "Glob", "Grep", `Edit(/${folder}/**)`, `Write(/${folder}/**)`] };
};

/** Has Claude fix buyers.json until the schema accepts it, in the same session so it knows what it wrote. */
async function fixSpec(ctx: JobContext, session: string | undefined) {
  const id = ctx.job.productId;
  for (let fix = 0; ; fix++) {
    try {
      normalizeSpec(id);
      return;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (fix >= MAX_SPEC_FIXES || !session) throw new Error(`buyers.json chưa đúng schema:\n${message}`);
      ctx.log(`Lần sửa ${fix + 1}: ${message.split("\n")[0]}`);
      await askClaude({
        prompt: `buyers.json chưa đúng schema của kit. Sửa đúng các chỗ sau bằng Edit, không đổi nội dung khác:\n\n${message}`,
        ...writeTools(id),
        resume: session,
        signal: ctx.signal,
        onLine: ctx.log,
        ask: ctx.ask,
      });
    }
  }
}

async function buyersScript(ctx: JobContext) {
  const id = ctx.job.productId;
  const research = loadResearch(id);
  const pipeline = loadPipeline(id);
  const hook = research?.hooks[pipeline.hook ?? 0];
  if (!research || !hook) throw new Error("Chưa có nghiên cứu hoặc hướng hook");
  if (!fs.existsSync(path.join(dir(id), "assets.json"))) throw new Error("Chưa tải media (bước Nguồn)");
  const rel = (f: string) => relFromStudio(path.join(dir(id), f));
  keepCopy(id, "buyers.json");
  keepCopy(id, "script-notes.md");
  const st = sampleStats(id);
  const frames = await clipFrames(id, ctx.signal);
  let session: string | undefined;
  const answer = await askClaude({
    prompt: fill(template("buyers-script.md"), {
      name: productName(id),
      id,
      specFile: rel("buyers.json"),
      notesFile: rel("script-notes.md"),
      researchFile: rel("research.json"),
      assetsFile: rel("assets.json"),
      hook: `${hook.angle}: "${hook.line}"`,
      shops: JSON.stringify(shopsOf(loadListings(id), pipeline.researchRead?.ids), null, 2),
      product: (() => {
        const ls = loadListings(id);
        const c = colorsOf(ls);
        return [
          `- Tên trên shop: ${ls.map((l) => l.name).join(" | ")}`,
          `- Màu: ${c.names.join(", ") || "chưa có dữ liệu"} (theo ${c.source})`,
          `- Ảnh shop: các file \`img/shop-…\` và \`img/variant-…\` trong danh sách file; mở xem bằng Read ở \`${relFromStudio(pub(id, "img"))}/\``,
        ].join("\n");
      })(),
      frames: frames.length ? frames.join("\n") : "Không có clip review.",
      // The video's tone follows the shop's star split, not the read sample (which is weighted to 1–3★ on purpose).
      tone: st.total.listed
        ? `Toàn shop: ${st.groups.high.listed}/${st.total.listed} đánh giá là 4–5★ (${Math.round((st.groups.high.listed / st.total.listed) * 100)}%), ${st.groups.low.listed} là 1–3★.`
        : "Chưa có phân bổ sao toàn shop.",
      // Every stage of the data set, so the funnel, the sample chart and every denominator come from one count.
      sample: [
        ...(["low", "high"] as const).map(
          (g) => `- ${GROUPS[g].label}: shop ghi ${st.groups[g].listed} → đã lấy ${st.groups[g].collected} → có nội dung người mua ${st.groups[g].withText} → đọc sâu ${st.groups[g].read ?? st.groups[g].withText}`,
        ),
        `- Tổng: shop ghi (theo phân bổ sao) ${st.total.listed} → đã lấy ${st.total.collected} → có nội dung ${st.total.withText} → đọc sâu ${st.total.read ?? st.total.withText}`,
        `- Mẫu số của mọi số trong mẫu: ${GROUPS.low.label} = ${st.groups.low.read ?? st.groups.low.withText}, ${GROUPS.high.label} = ${st.groups.high.read ?? st.groups.high.withText}. Không dùng số "đã lấy" làm mẫu số.`,
      ].join("\n"),
      feedback: pipeline.scriptFeedback ? `\n## Góp ý của người dùng\n\n${pipeline.scriptFeedback}\n` : "",
    }),
    ...writeTools(id),
    onSession: (s) => (session = s),
    signal: ctx.signal,
    onLine: ctx.log,
    ask: ctx.ask,
  });
  ctx.log(answer.text);
  await fixSpec(ctx, session);
}

export function saveSpec(id: string, input: unknown) {
  parseSpec(input);
  saveRaw(id, input as RawSpec);
}

/** Revises the script by notes; from Bản it also carries the change through to a new draft. */
export function startRevise(id: string, notes: string, through: boolean) {
  if (!notes.trim()) throw new Error("Ghi góp ý trước");
  enqueue(id, null, "ai", [{ step: "buyers-revise", payload: { notes } }]);
  if (through) produce(id);
}

async function buyersRevise(ctx: JobContext) {
  const id = ctx.job.productId;
  const rel = (f: string) => relFromStudio(path.join(dir(id), f));
  let session: string | undefined;
  const answer = await askClaude({
    prompt: fill(template("buyers-revise.md"), { specFile: rel("buyers.json"), notesFile: rel("script-notes.md"), researchFile: rel("research.json"), assetsFile: rel("assets.json"), notes: ctx.job.payload.notes ?? "" }),
    ...writeTools(id),
    onSession: (s) => (session = s),
    signal: ctx.signal,
    onLine: ctx.log,
    ask: ctx.ask,
  });
  ctx.log(answer.text);
  await fixSpec(ctx, session);
}

// ───────────── J4: voice ─────────────

const voiceKey = (v: VoiceChoice) => `${v.provider}:${v.name}:${v.rate ?? ""}`;

export function startVoice(id: string, input: unknown) {
  const voice = input ? voiceChoiceSchema.parse(input) : (loadPipeline(id).voice ?? DEFAULT_VOICE);
  normalizeSpec(id);
  updatePipeline(id, (p) => void (p.voice = voice));
  advance(id, "voice");
  enqueue(id, null, "cpu", [{ step: "buyers-voice" }]);
}

type Synth = { text: string; out: string; rate?: string };

/** Reads every item with one worker process (Kokoro/VieNeu load their model once); Edge is one call per item. */
async function synthesize(voice: VoiceChoice, items: Synth[], signal: AbortSignal) {
  if (!items.length) return;
  const python = path.join(config.studioDir, ".venv", "bin", "python");
  const worker = path.join("scripts", `${voice.provider}_worker.py`);
  for (const item of items) fs.mkdirSync(path.dirname(item.out), { recursive: true });
  if (voice.provider !== "edge") {
    await run(python, [worker], { cwd: config.studioDir, input: JSON.stringify({ voice: voice.name, items: items.map(({ text, out }) => ({ text, out })) }), signal });
    return;
  }
  for (const item of items) {
    const mp3 = item.out.replace(/\.wav$/, ".mp3");
    await run(python, [worker], { cwd: config.studioDir, input: JSON.stringify({ text: item.text, voice: voice.name, rate: item.rate ?? voice.rate, out: mp3 }), signal });
    await run("ffmpeg", ["-v", "error", "-y", "-i", mp3, item.out], { signal });
    fs.rmSync(mp3, { force: true });
  }
}

async function transcribeAll(files: string[], ctx: JobContext) {
  const heard = new Map<string, string>();
  const python = path.join(config.root, ".venv", "bin", "python");
  if (!files.length || !fs.existsSync(python)) return heard;
  await run(python, [path.join(config.root, "tools", "whisper_batch.py")], {
    input: JSON.stringify({ model: WHISPER_MODEL, files }),
    signal: ctx.signal,
    onLine(line) {
      if (!line.startsWith("{")) return;
      const r = JSON.parse(line) as { file: string; text: string };
      heard.set(r.file, r.text);
      ctx.progress(null, `Whisper ${heard.size}/${files.length}`);
    },
  });
  return heard;
}

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
const bare = (w: string) => w.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");

/** "sai chữ" when Whisper misses words, "sai thanh" when only tones differ. */
// Whisper writes numbers as digits ("98") while the script spells them out, so with digits heard, number words are not compared.
const NUMBER_WORDS = new Set("không một mốt hai ba bốn tư năm lăm sáu bảy tám chín mười mươi trăm nghìn ngàn triệu rưỡi linh lẻ".split(" "));

export function voiceFlag(say: string, heard: string | null): string | null {
  if (heard === null) return null;
  const digits = /\d/.test(heard);
  const want = words(say).filter((w) => !(digits && NUMBER_WORDS.has(w)));
  const got = words(heard).filter((w) => !/^\d[\d.,]*$/.test(w));
  const missing = (a: string[], b: string[]) => {
    const pool = [...b];
    return a.filter((w) => {
      const i = pool.indexOf(w);
      if (i < 0) return true;
      pool.splice(i, 1);
      return false;
    });
  };
  const loose = missing(want.map(bare), got.map(bare));
  // One missed word is often Whisper itself; two or more, or a quarter of a short phrase, is worth a listen.
  if (loose.length >= 2 || loose.length > want.length * 0.25) return `sai chữ: ${loose.slice(0, 4).join(", ")}`;
  const tones = missing(want, got).filter((w) => !loose.includes(bare(w)));
  return tones.length ? `sai thanh: ${tones.slice(0, 4).join(", ")}` : null;
}

async function buyersVoice(ctx: JobContext) {
  const id = ctx.job.productId;
  const spec = loadSpec(id);
  const pipeline = loadPipeline(id);
  const voice = pipeline.voice ?? DEFAULT_VOICE;
  const vk = voiceKey(voice);
  const phrases: Record<string, PhraseVoice> = {};
  const todo: (Synth & { key: string })[] = [];
  for (const s of spec.scenes) {
    s.phrases.forEach((p, i) => {
      const key = phraseKey(s.id, i);
      const old = pipeline.phrases[key];
      const takeFile = old?.takes[old.take];
      // A phrase keeps its takes while its words and the voice stay the same.
      if (old && old.text === p.say && takeFile?.includes(short(vk)) && fs.existsSync(takeFile)) {
        phrases[key] = old;
        return;
      }
      const out = work(id, `voice/${s.id}-${i}-${short(vk)}-${short(p.say)}-0.wav`);
      phrases[key] = { text: p.say, takes: [out], take: 0, heard: null, flag: null };
      todo.push({ key, text: p.say, out });
    });
  }
  ctx.log(`${todo.length} cụm cần đọc, ${Object.keys(phrases).length - todo.length} cụm giữ nguyên`);
  ctx.progress(5, `Đọc ${todo.length} cụm`);
  await synthesize(voice, todo, ctx.signal);
  ctx.progress(50, "Whisper nghe lại");
  const heard = await transcribeAll(todo.map((t) => t.out), ctx);
  for (const t of todo) {
    const p = phrases[t.key]!;
    p.heard = heard.get(t.out) ?? null;
    p.flag = voiceFlag(p.text, p.heard);
  }
  updatePipeline(id, (p) => void (p.phrases = phrases));
  ctx.progress(90, "Ghép giọng từng cảnh");
  for (const s of spec.scenes) await assembleScene(id, s, phrases, ctx.signal);
  spec.voiceName = voice.name;
  spec.voiceProvider = voice.provider;
  saveRaw(id, spec);
  const flagged = Object.values(phrases).filter((p) => p.flag).length;
  ctx.log(`Xong. ${flagged} cụm Whisper nghe khác kịch bản`);
}

const duration = async (file: string, signal: AbortSignal) =>
  Number((await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { signal })).trim());
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Joins a scene's chosen takes with their pauses into voice/<scene>.wav and writes each phrase's start/end. */
async function assembleScene(id: string, scene: RawScene, phrases: Record<string, PhraseVoice>, signal: AbortSignal) {
  const inputs: string[] = [];
  const filters: string[] = [];
  let at = 0;
  for (const [i, p] of scene.phrases.entries()) {
    const v = phrases[phraseKey(scene.id, i)];
    const file = v?.takes[v.take];
    if (!file || !fs.existsSync(file)) throw new Error(`Cảnh ${scene.id} cụm ${i + 1} chưa có giọng`);
    const tempo = p.tempo ?? 1;
    const len = (await duration(file, signal)) / tempo;
    // The scene's last phrase keeps only a short breath: the cut to the next scene is the pause.
    const pause = i === scene.phrases.length - 1 ? Math.min(p.pause ?? 0.3, SCENE_END_PAUSE) : (p.pause ?? 0.3);
    p.start = r3(at);
    p.end = r3(at + len);
    at += len + pause;
    inputs.push("-i", file);
    filters.push(`[${i}:a]aresample=44100,aformat=sample_fmts=s16:channel_layouts=mono,atempo=${tempo},apad=pad_dur=${pause}[a${i}]`);
  }
  const out = pub(id, `voice/${scene.id}.wav`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const n = scene.phrases.length;
  await run(
    "ffmpeg",
    ["-v", "error", "-y", ...inputs, "-filter_complex", `${filters.join(";")};${scene.phrases.map((_, i) => `[a${i}]`).join("")}concat=n=${n}:v=0:a=1[out]`, "-map", "[out]", out],
    { signal },
  );
  scene.voiceFile = `voice/${scene.id}.wav`;
  scene.voiceSec = r3(await duration(out, signal));
}

/** A few more takes of one phrase to choose from. */
export function startReread(id: string, key: string, count: number) {
  if (!loadPipeline(id).phrases[key]) throw new Error("Chưa có giọng cho cụm này");
  enqueue(id, null, "cpu", [{ step: "buyers-reread", payload: { key, count: String(Math.min(Math.max(count, 1), 5)) } }]);
}

async function buyersReread(ctx: JobContext) {
  const id = ctx.job.productId;
  const { key = "", count = "3" } = ctx.job.payload;
  const pipeline = loadPipeline(id);
  const p = pipeline.phrases[key];
  if (!p) throw new Error("Không thấy cụm");
  const voice = pipeline.voice ?? DEFAULT_VOICE;
  const [scene, index] = key.split(":");
  const base = p.takes.length;
  // Kokoro reads the same text the same way, so it gets the ending marked differently; Edge gets other speeds.
  const endings = ["", ".", "!", ",", "…"];
  const rates = ["+0%", "+15%", "-5%", "+5%", "+20%"];
  const items: Synth[] = Array.from({ length: Number(count) }, (_, j) => ({
    text: voice.provider === "kokoro" ? `${p.text.replace(/[.!,…]+$/, "")}${endings[(base + j) % endings.length]}` : p.text,
    rate: voice.provider === "edge" ? rates[(base + j) % rates.length] : undefined,
    out: work(id, `voice/${scene}-${index}-${short(voiceKey(voice))}-${short(p.text)}-${base + j}.wav`),
  }));
  await synthesize(voice, items, ctx.signal);
  const heard = await transcribeAll(items.map((i) => i.out), ctx);
  updatePipeline(id, (pl) => {
    const cur = pl.phrases[key]!;
    cur.takes.push(...items.map((i) => i.out));
    ctx.log(items.map((i, j) => `Bản ${base + j + 1}: ${heard.get(i.out) ?? "(không nghe được)"}`).join("\n"));
  });
  writeJson(work(id, `voice/heard-${key.replace(":", "-")}.json`), Object.fromEntries(items.map((i) => [i.out, heard.get(i.out) ?? null])));
}

/** What Whisper heard for every take, for the takes picker. */
export function takesHeard(id: string, key: string) {
  return readJson<Record<string, string | null>>(work(id, `voice/heard-${key.replace(":", "-")}.json`)) ?? {};
}

export function pickTake(id: string, key: string, take: number) {
  updatePipeline(id, (p) => {
    const cur = p.phrases[key];
    if (!cur?.takes[take]) throw new Error("Không có bản này");
    cur.take = take;
    const heard = takesHeard(id, key)[cur.takes[take]];
    if (heard !== undefined) {
      cur.heard = heard;
      cur.flag = voiceFlag(cur.text, heard);
    }
  });
  enqueue(id, null, "cpu", [{ step: "buyers-assemble", payload: { scene: key.split(":")[0] ?? "" } }]);
}

async function buyersAssemble(ctx: JobContext) {
  const id = ctx.job.productId;
  const spec = loadSpec(id);
  const scene = spec.scenes.find((s) => s.id === ctx.job.payload.scene);
  if (!scene) throw new Error("Không thấy cảnh");
  await assembleScene(id, scene, loadPipeline(id).phrases, ctx.signal);
  saveRaw(id, spec);
}

// ───────────── J5: sound ─────────────

const trackFile = (track: string) => {
  const known = listTracks().find((t) => t.file === track);
  if (!known) throw new Error("Không thấy bài nhạc này trong thư viện");
  return known.file;
};

export function startPreview(id: string, input: unknown) {
  const sound = soundChoiceSchema.parse(input);
  if (!sound.track) throw new Error("Chọn một bài nhạc");
  trackFile(sound.track);
  updatePipeline(id, (p) => void (p.sound = sound));
  enqueue(id, null, "cpu", [{ step: "buyers-preview" }]);
}

async function buyersPreview(ctx: JobContext) {
  const id = ctx.job.productId;
  const spec = loadSpec(id);
  const sound = loadPipeline(id).sound;
  if (!sound?.track) throw new Error("Chưa chọn nhạc");
  const hook = spec.scenes[0];
  const voice = hook ? pub(id, `voice/${hook.id}.wav`) : "";
  if (!fs.existsSync(voice)) throw new Error("Chưa có giọng cảnh hook");
  const len = (hook?.voiceSec ?? 4) + 2;
  const out = path.join(config.dataDir, "buyers", id, `preview-${Date.now()}.mp3`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  for (const old of fs.readdirSync(path.dirname(out)).filter((f) => f.startsWith("preview-"))) fs.rmSync(path.join(path.dirname(out), old));
  await run(
    "ffmpeg",
    ["-v", "error", "-y", "-i", voice, "-ss", String(sound.from), "-t", String(len), "-i", trackFile(sound.track),
      "-filter_complex", `[1:a]loudnorm=I=-24,afade=t=out:st=${len - 1}:d=1[m];[0:a]loudnorm=I=-16,apad[v];[v][m]amix=inputs=2:duration=shortest:normalize=0[out]`,
      "-map", "[out]", "-t", String(len), out],
    { signal: ctx.signal },
  );
  updatePipeline(id, (p) => void (p.preview = out));
}

export function startSound(id: string, input: unknown) {
  const sound = soundChoiceSchema.parse(input);
  if (sound.track) trackFile(sound.track);
  updatePipeline(id, (p) => void (p.sound = sound));
  advance(id, "sound");
  enqueue(id, null, "cpu", [{ step: "buyers-sound" }]);
}

type When = number | [number, number];
type Hit = { file: string; at: When[]; volume: number };

/** SFX on the moments every kit scene has: the hook's reveal, each beat landing, choices and checks ticking in. */
function autoSfx(scene: RawScene): Hit[] {
  const d = scene.data as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const hits: Hit[] = [];
  const add = (file: string, volume: number, at: (When | undefined)[]) => {
    const list = at.filter((a): a is When => a !== undefined);
    if (list.length) hits.push({ file: `sfx/${file}.wav`, at: list, volume });
  };
  switch (scene.kind) {
    case "hook":
      add("impact", 0.45, [d.reveal?.at]);
      break;
    case "score":
      add("impact", 0.3, [d.focusAt]);
      break;
    case "product":
      add("swish", 0.3, ((d.photos ?? []) as { at: When }[]).slice(1).map((p) => p.at));
      add("click", 0.3, [...((d.facts ?? []) as { at: When }[]).map((x) => x.at), d.colors?.at]);
      break;
    case "feature": {
      const beats = (d.beats ?? []) as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
      add("swish", 0.35, beats.slice(1).map((b) => b.at));
      add("click", 0.4, beats.map((b) => b.clipping?.at ?? b.mark?.at ?? b.clip?.mark?.at));
      // Footage effects: a whoosh on a flash or whip entrance, a shutter on a freeze, a thud on a shake, a swish per split side.
      add("whoosh", 0.3, beats.filter((b) => b.enter === "flash" || b.enter === "whip").map((b) => b.at));
      add("shutter", 0.5, beats.map((b) => b.clip?.freeze?.at));
      add("thud", 0.45, beats.map((b) => b.clip?.shakeAt));
      add("swish", 0.3, beats.flatMap((b) => (b.layout === "split" ? (b.sides ?? []).slice(1).map((x: { at: When }) => x.at) : [])));
      // Chart bars, rows, funnel steps and wall cards tick in as the voice reaches each; one tick per moment.
      const once = (ws: When[]) => [...new Map(ws.map((w) => [JSON.stringify(w), w])).values()];
      const ticks = beats.flatMap((b) =>
        b.layout === "scorecard" ? [] : [...(b.bars ?? []), ...(b.items ?? []), ...(b.groups ?? []), ...(b.steps ?? []), ...(b.rows ?? []), ...(b.layout === "wall" ? (b.quotes ?? []) : [])].map((x: { at: When }) => x.at),
      );
      add("click", 0.28, once(ticks));
      // A close-up onto a marked area gets a soft whoosh as the camera starts to move (12 frames after the mark).
      const zoomAt = (m: { at: When }) => (Array.isArray(m.at) ? [m.at[0], m.at[1] + 12] : [m.at, 12]) as When;
      add("swish", 0.22, beats.flatMap((b) => [b.mark, b.clip?.mark].filter((m) => m?.zoom).map(zoomAt)));
      // Scorecard marks land like stamps.
      add("thud", 0.5, once(beats.flatMap((b) => (b.layout === "scorecard" ? (b.rows ?? []).map((x: { at: When }) => x.at) : []))));
      break;
    }
    case "tips":
      add("click", 0.4, (d.items ?? []).map((i: { at: When }) => i.at));
      break;
    case "anatomy":
      add("click", 0.35, (d.callouts ?? []).map((c: { at: When }) => c.at));
      break;
    case "who":
      add("swish", 0.35, [d.fit?.at, d.prices?.at, d.reconsider?.at]);
      break;
    case "verdict":
      add("click", 0.5, (d.choices ?? []).map((c: { at: When }) => c.at));
      add("swish", 0.35, [d.cta?.at]);
      break;
  }
  const sticker = (scene as { sticker?: { at: When } }).sticker;
  if (sticker) add("swish", 0.3, [sticker.at]);
  return hits;
}

async function buyersSound(ctx: JobContext) {
  const id = ctx.job.productId;
  const spec = loadSpec(id);
  const sound = loadPipeline(id).sound;
  if (!sound) throw new Error("Chưa chọn nhạc");
  if (spec.scenes.some((s) => !fs.existsSync(pub(id, `voice/${s.id}.wav`)))) throw new Error("Còn cảnh chưa có giọng (bước Giọng)");

  // Long enough for every scene plus transitions; the kit fades it out at the end.
  const total = spec.scenes.reduce((sum, s) => sum + (s.voiceSec ?? 0), 0) + spec.scenes.length * 0.8 + 4;
  fs.mkdirSync(pub(id, "music"), { recursive: true });
  // No track chosen means no music: the kit still wants a file, so it gets silence.
  ctx.log(sound.track ? `Nhạc nền: ${path.basename(sound.track)} từ giây ${sound.from}, dài ${Math.round(total)}s` : "Không dùng nhạc nền");
  const input = sound.track
    ? ["-ss", String(sound.from), "-t", String(total), "-i", trackFile(sound.track), "-af", "loudnorm=I=-14:TP=-1,afade=t=in:d=0.05"]
    : ["-f", "lavfi", "-t", String(total), "-i", "anullsrc=r=44100:cl=stereo"];
  await run("ffmpeg", ["-v", "error", "-y", ...input, "-ar", "44100", "-b:a", "192k", pub(id, "music/bed.mp3")], { signal: ctx.signal });
  spec.music = "music/bed.mp3";

  const sfx = pub(id, "sfx");
  if (!fs.existsSync(path.join(sfx, "impact.wav"))) {
    ctx.log("Tạo bộ SFX");
    await run(path.join(config.studioDir, ".venv", "bin", "python"), [path.join("scripts", "sfx.py"), sfx], { cwd: config.studioDir, signal: ctx.signal });
  }
  // The kit thumps under every quote landing; sfx.py has no such sound, so it is a short low sine.
  if (!fs.existsSync(path.join(sfx, "thud.wav"))) {
    await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=58:duration=0.35", "-af", "afade=t=in:d=0.005,afade=t=out:st=0.04:d=0.31,volume=8dB", "-ac", "2", path.join(sfx, "thud.wav")], { signal: ctx.signal });
  }
  // A camera shutter for freeze frames: a short bright noise burst.
  if (!fs.existsSync(path.join(sfx, "shutter.wav"))) {
    await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "anoisesrc=d=0.09:c=white:a=0.7", "-af", "highpass=f=2200,afade=t=out:st=0.012:d=0.078,volume=2dB", "-ac", "2", "-ar", "44100", path.join(sfx, "shutter.wav")], { signal: ctx.signal });
  }
  for (const s of spec.scenes) s.sfx = autoSfx(s);
  placeStickers(id, spec, ctx.log);

  const hook = spec.scenes.find((s) => s.kind === "hook");
  const reveal = hook?.data.reveal as { at: When; sticker?: { emoji: string; at: When } } | undefined;
  if (reveal) {
    const file = sound.sticker ? STICKERS[sound.sticker] : undefined;
    const from = file && config.memeDir ? path.join(config.memeDir, `${file}.png`) : null;
    if (sound.sticker && file && from && fs.existsSync(from)) {
      fs.mkdirSync(pub(id, "stickers"), { recursive: true });
      fs.copyFileSync(from, pub(id, `stickers/${file}.png`));
      const at = Array.isArray(reveal.at) ? reveal.at : ([reveal.at, 0] as [number, number]);
      reveal.sticker = { emoji: sound.sticker, at: [at[0], at[1] + 12] };
    } else {
      if (sound.sticker) ctx.log(`Không thấy sticker ${file ?? sound.sticker}.png trong MEME_DIR, bỏ sticker`);
      delete reveal.sticker;
    }
  }
  saveRaw(id, spec);
  parseSpec(spec);
}

// ───────────── J6: versions ─────────────

/** Voice, sound and a draft with QC, in order, after a script or voice change. */
function produce(id: string) {
  enqueue(id, null, "cpu", [{ step: "buyers-voice" }, { step: "buyers-sound" }, { step: "buyers-draft" }]);
  enqueue(id, null, "ai", [{ step: "buyers-qc" }]);
}

export function startDraft(id: string) {
  advance(id, "versions");
  enqueue(id, null, "cpu", [{ step: "buyers-draft" }]);
  enqueue(id, null, "ai", [{ step: "buyers-qc" }]);
}

export function startFeedback(id: string, n: number, notes: Record<string, string>) {
  const lines = Object.entries(notes).filter(([, t]) => t.trim()).map(([scene, t]) => `- Cảnh ${scene}: ${t.trim()}`);
  if (!lines.length) throw new Error("Ghi góp ý cho ít nhất một cảnh");
  const text = lines.join("\n");
  const version = db.select().from(buyersVersions).where(eq(buyersVersions.productId, id)).all().find((v) => v.n === n);
  if (version) db.update(buyersVersions).set({ feedback: text }).where(eq(buyersVersions.id, version.id)).run();
  startRevise(id, `Góp ý cho bản ${n}:\n${text}`, true);
}

/** The checks before a draft (server/buyers-preflight.ts), saved so the Bản step and QC see them. */
/** Why the research no longer matches the sources (they were read again after it), or null. */
function staleResearch(id: string): string | null {
  const at = loadPipeline(id).researchRead?.at;
  const file = path.join(dir(id), "sources.json");
  if (!at || !fs.existsSync(file)) return null;
  const changed = fs.statSync(file).mtimeMs;
  return changed > at + 1000 ? `Nguồn được cập nhật lúc ${new Date(changed).toLocaleString("vi-VN")}, sau lần nghiên cứu ${new Date(at).toLocaleString("vi-VN")}` : null;
}

export function runPreflight(id: string): Preflight {
  const { items, voiceSec } = preflight({
    spec: loadSpec(id) as unknown as Parameters<typeof preflight>[0]["spec"],
    listings: loadListings(id),
    research: loadResearch(id),
    assets: loadPipeline(id).assets,
    voiceRange: VOICE_RANGE,
    sample: sampleStats(id),
    stale: staleResearch(id),
  });
  const result: Preflight = { at: Date.now(), items, voiceSec };
  updatePipeline(id, (p) => void (p.preflight = result));
  return result;
}
const preflightLines = (p: Preflight) =>
  p.items.length ? p.items.map((i) => `${i.level === "error" ? "LỖI" : "Xem lại"} · ${i.area}${i.scene ? ` · ${i.scene}` : ""}: ${i.message}`) : ["Không thấy lỗi"];

async function buyersDraft(ctx: JobContext) {
  const id = ctx.job.productId;
  const checked = runPreflight(id);
  ctx.log(`Kiểm tra trước render: ${checked.items.filter((i) => i.level === "error").length} lỗi, ${checked.items.filter((i) => i.level === "warn").length} cần xem lại`);
  for (const line of preflightLines(checked)) ctx.log(`  ${line}`);
  const check = await studioScript("check:buyers", [relFromStudio(specFile(id))], { signal: ctx.signal }).catch((err: unknown) => {
    throw new Error(`Kiểm tra trước render: ${err instanceof Error ? err.message : String(err)}`);
  });
  ctx.log(check.trim());
  const last = db.select().from(buyersVersions).where(eq(buyersVersions.productId, id)).orderBy(desc(buyersVersions.n)).get();
  const n = (last?.n ?? 0) + 1;
  const out = roundDir(id, n);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  fs.copyFileSync(specFile(id), path.join(out, "buyers.json"));
  writeJson(path.join(out, "preflight.json"), checked);
  const video = path.join(out, "draft.mp4");
  await run(
    "npx",
    ["remotion", "render", id, video, `--props=${JSON.stringify({ assetRoot: "" })}`, `--public-dir=${path.join(relFromStudio(dir(id)), "public")}`, "--scale=0.5", "--crf=30"],
    {
      cwd: config.studioDir,
      signal: ctx.signal,
      onLine(line) {
        const m = /Rendered (\d+)\/(\d+)/.exec(line);
        if (m) ctx.progress(Math.min(90, Math.round((Number(m[1]) / Number(m[2])) * 90)), `${m[1]}/${m[2]} frame`);
      },
    },
  );
  await run("ffmpeg", ["-v", "error", "-i", video, "-vf", "fps=1,scale=270:-2,tile=4x3", path.join(out, "sheet-%02d.jpg")], { signal: ctx.signal });
  await renderStoryboard(out, video, loadSpec(id) as unknown as RawSpec, ctx.signal);
  let loudness = "";
  await run("ffmpeg", ["-hide_banner", "-nostats", "-i", video, "-af", "ebur128=peak=true", "-f", "null", "-"], {
    signal: ctx.signal,
    onLine(line) {
      const m = /^\s*(I|Peak):\s+(-?[\d.]+)\s*(LUFS|dBFS)/.exec(line);
      if (m) loudness = `${loudness}${m[1] === "I" ? "Tích hợp" : "Đỉnh"} ${m[2]} ${m[3]} `;
    },
  });
  fs.writeFileSync(path.join(out, "loudness.txt"), loudness.trim());
  ctx.log(`Độ to: ${loudness.trim()}`);
  db.insert(buyersVersions).values({ productId: id, n, spec: path.join(out, "buyers.json"), contactSheet: path.join(out, "sheet-01.jpg"), createdAt: Date.now() }).run();
  updatePipeline(id, (p) => void (p.loudness = loudness.trim()));
  advance(id, "versions");
}

async function buyersQc(ctx: JobContext) {
  const id = ctx.job.productId;
  const last = db.select().from(buyersVersions).where(eq(buyersVersions.productId, id)).orderBy(desc(buyersVersions.n)).get();
  if (!last) throw new Error("Chưa có bản nháp");
  const out = roundDir(id, last.n);
  const sheets = fs.readdirSync(out).filter((f) => /^sheet-\d+\.jpg$/.test(f)).sort();
  const pipeline = loadPipeline(id);
  const flags = Object.entries(pipeline.phrases).filter(([, p]) => p.flag);
  const rel = (f: string) => relFromStudio(path.join(dir(id), f));
  const prompt = fill(template("buyers-qc.md"), {
    specFile: rel("buyers.json"),
    researchFile: rel("research.json"),
    sheets: sheets.map((f, i) => `  - \`${path.join(out, f)}\`: giây ${i * SHEET_CELLS}–${(i + 1) * SHEET_CELLS - 1}`).join("\n"),
    machine: [
      `  - Độ to bản nháp: ${fs.existsSync(path.join(out, "loudness.txt")) ? fs.readFileSync(path.join(out, "loudness.txt"), "utf-8") : "?"}`,
      flags.length ? `  - Whisper nghe khác kịch bản:\n${flags.map(([k, p]) => `    - ${k} "${p.text}" → "${p.heard}" (${p.flag})`).join("\n")}` : "  - Whisper nghe khớp mọi cụm",
      fs.existsSync(path.join(out, "storyboard.md")) ? `  - Storyboard (mỗi beat một khung trong \`${path.join(out, "storyboard.jpg")}\`):\n${fs.readFileSync(path.join(out, "storyboard.md"), "utf-8").split("\n").slice(2).map((l) => `    ${l}`).join("\n")}` : "  - Chưa có storyboard",
      `  - App kiểm tra trước render (số liệu, trích dẫn, media, độ dài chữ, nhịp):\n${preflightLines(readJson<Preflight>(path.join(out, "preflight.json")) ?? runPreflight(id)).map((l) => `    - ${l}`).join("\n")}`,
    ].join("\n"),
  });
  const answer = await askClaude({ prompt, tools: ["Read"], allowed: ["Read"], addDirs: [out], jsonSchema: jsonSchemaOf(qcAnswerSchema), signal: ctx.signal, onLine: ctx.log, ask: ctx.ask });
  const qc = qcAnswerSchema.parse(answer.structured);
  writeJson(path.join(out, "qc.json"), qc);
  const md = [`# QC bản ${last.n}: ${qc.score}/10`, "", qc.summary, "", ...qc.issues.map((i) => `- **${i.scene}**: ${i.problem} → ${i.fix}`)].join("\n");
  fs.writeFileSync(path.join(out, "qc.md"), `${md}\n`);
  db.update(buyersVersions).set({ qc: path.join(out, "qc.md") }).where(eq(buyersVersions.id, last.id)).run();
  ctx.log(`QC: ${qc.score}/10. ${qc.summary}`);
}

export function startRender(id: string) {
  if (!db.select().from(buyersVersions).where(eq(buyersVersions.productId, id)).get()) throw new Error("Render nháp trước");
  enqueue(id, null, "cpu", [{ step: "buyers-render" }]);
}

async function buyersRender(ctx: JobContext) {
  const id = ctx.job.productId;
  await studioScript("render", [relFromStudio(specFile(id))], {
    signal: ctx.signal,
    onLine(line) {
      const m = /Rendered (\d+)\/(\d+)/.exec(line) ?? /\((\d+)\/(\d+)\)/.exec(line);
      if (m) ctx.progress(Math.min(99, Math.round((Number(m[1]) / Number(m[2])) * 100)), `${m[1]}/${m[2]} frame`);
      else ctx.log(line);
    },
  });
  const video = [path.join(dir(id), `${id}.mp4`), path.join(config.productsDir, id, `${id}.mp4`)].find((f) => fs.existsSync(f));
  if (!video) throw new Error(`Render xong nhưng không thấy ${id}.mp4`);
  const last = db.select().from(buyersVersions).where(eq(buyersVersions.productId, id)).orderBy(desc(buyersVersions.n)).get();
  // The final belongs to the latest draft only if the script has not changed since; otherwise it is a version of its own.
  const same = last && fs.readFileSync(last.spec, "utf-8") === fs.readFileSync(specFile(id), "utf-8");
  if (last && same) db.update(buyersVersions).set({ video }).where(eq(buyersVersions.id, last.id)).run();
  else {
    const n = (last?.n ?? 0) + 1;
    fs.mkdirSync(roundDir(id, n), { recursive: true });
    fs.copyFileSync(specFile(id), path.join(roundDir(id, n), "buyers.json"));
    db.insert(buyersVersions).values({ productId: id, n, spec: path.join(roundDir(id, n), "buyers.json"), video, createdAt: Date.now() }).run();
  }
  advance(id, "publish");
}

// ───────────── J6: publish ─────────────

export function startCaption(id: string) {
  if (!loadResearch(id)) throw new Error("Chưa có nghiên cứu");
  enqueue(id, null, "ai", [{ step: "buyers-caption" }]);
}

async function buyersCaption(ctx: JobContext) {
  const id = ctx.job.productId;
  const research = loadResearch(id)!;
  const hook = research.hooks[loadPipeline(id).hook ?? 0];
  const answer = await askClaude({
    prompt: fill(template("buyers-caption.md"), { name: productName(id), summary: research.summary, hook: hook?.line ?? "" }),
    tools: [],
    allowed: [],
    jsonSchema: jsonSchemaOf(captionSchema),
    signal: ctx.signal,
    onLine: ctx.log,
  });
  const caption = captionSchema.parse(answer.structured);
  if (!/affiliate|tiếp thị liên kết|hoa hồng/i.test(caption.caption)) {
    caption.caption += "\n\nLink sản phẩm là link tiếp thị liên kết (affiliate), mình nhận hoa hồng nếu bạn mua qua link.";
  }
  updatePipeline(id, (p) => void (p.caption = caption));
}

export function saveCaption(id: string, input: unknown) {
  const caption = captionSchema.parse(input);
  updatePipeline(id, (p) => void (p.caption = caption));
}

export function startDrive(id: string, body: { parentId: string; folderName: string; itemId: string }) {
  if (!driveStatus().connected) throw new Error("Chưa kết nối Google Drive (Cài đặt)");
  const folderName = body.folderName.trim();
  const itemId = body.itemId.trim();
  if (!/^\d+$/.test(itemId)) throw new Error("ID sản phẩm Shopee chỉ gồm chữ số");
  if (!folderName.includes(itemId)) throw new Error("Tên thư mục phải chứa ID sản phẩm Shopee");
  if (!latestVideo(id)) throw new Error("Chưa có bản render nào");
  enqueue(id, null, "net", [{ step: "buyers-drive", payload: { parentId: body.parentId, folderName, itemId } }]);
}

const latestVideo = (id: string) =>
  db.select().from(buyersVersions).where(eq(buyersVersions.productId, id)).orderBy(desc(buyersVersions.n)).all().find((v) => v.video && fs.existsSync(v.video))?.video ?? null;

async function buyersDrive(ctx: JobContext) {
  const id = ctx.job.productId;
  const video = latestVideo(id);
  if (!video) throw new Error("Chưa có bản render nào");
  const files = [video];
  const caption = loadPipeline(id).caption;
  if (caption) {
    const file = path.join(dir(id), "caption.txt");
    fs.writeFileSync(file, `${caption.caption}\n\n${caption.hashtags.map((h) => `#${h}`).join(" ")}\n`);
    files.push(file);
  }
  await driveUpload(ctx, files);
}

export const BUYERS_STEPS_RUN: Record<string, (ctx: JobContext) => Promise<void>> = {
  "buyers-media": buyersMedia,
  "buyers-research": buyersResearch,
  "buyers-script": buyersScript,
  "buyers-revise": buyersRevise,
  "buyers-voice": buyersVoice,
  "buyers-reread": buyersReread,
  "buyers-assemble": buyersAssemble,
  "buyers-preview": buyersPreview,
  "buyers-sound": buyersSound,
  "buyers-draft": buyersDraft,
  "buyers-qc": buyersQc,
  "buyers-render": buyersRender,
  "buyers-caption": buyersCaption,
  "buyers-drive": buyersDrive,
};
