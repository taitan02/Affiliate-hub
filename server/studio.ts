import { desc, eq, inArray, isNotNull } from "drizzle-orm";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { ZodType } from "zod";
import { STEP_LABELS, type Analysis, type ConceptId, type InputClip, type InputScan, type ProductCard, type Run, type Selection, type Stage, type Variant, type VariantUse } from "../shared/contract.ts";
import { config } from "./config.ts";
import { db, schema } from "./db/index.ts";
import { run } from "./exec.ts";
import { SHOPEE_VARIANTS } from "./shopee.ts";

const VIDEO = /\.(mp4|mov|m4v)$/i;
const IMAGE = /\.(png|jpe?g|webp)$/i;
const HTML = /\.html?$/i;

const CHANNEL = { name: "Tech Tiện", tagline: "Review phụ kiện công nghệ", cta: "Theo dõi để xem thêm", color: "#2589FF" };

export const slugify = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function walk(dir: string, depth = 3): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith(".")) return [];
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return depth > 0 ? walk(full, depth - 1) : [];
    return [full];
  });
}

async function probe(file: string) {
  const out = await run("ffprobe", [
    "-v", "error", "-print_format", "json", "-show_format", "-show_streams", file,
  ]);
  const { format, streams } = JSON.parse(out) as {
    format: { duration: string };
    streams: { codec_type: string; width?: number; height?: number; side_data_list?: { rotation?: number }[] }[];
  };
  const video = streams.find((s) => s.codec_type === "video");
  const rotation = Math.abs(video?.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0);
  const [w, h] = [video?.width ?? 0, video?.height ?? 0];
  return {
    duration: Number(format.duration),
    width: rotation === 90 ? h : w,
    height: rotation === 90 ? w : h,
    hasAudio: streams.some((s) => s.codec_type === "audio"),
  };
}

export async function scanInput(dir: string): Promise<InputScan> {
  const files = walk(dir);
  const clips: InputClip[] = [];
  const used = new Set<string>();
  for (const file of files.filter((f) => VIDEO.test(f))) {
    let slug = slugify(path.parse(file).name) || "clip";
    for (let n = 2; used.has(slug); n++) slug = `${slugify(path.parse(file).name)}-${n}`;
    used.add(slug);
    clips.push({ path: file, slug, ...(await probe(file)) });
  }
  // Variant photos are not description images; the analyze step lists them on their own.
  const variants = path.join(dir, SHOPEE_VARIANTS);
  return { clips, images: files.filter((f) => IMAGE.test(f) && !f.startsWith(variants)), html: files.filter((f) => HTML.test(f)) };
}

const readJson = (file: string) => JSON.parse(fs.readFileSync(file, "utf-8")) as Record<string, unknown>;

function readVariants(dir: string): { variants: Variant[]; extraVideos: string[]; brand: string | null } {
  const entries = fs.readdirSync(dir);
  const variants: Variant[] = [];
  let brand: string | null = null;
  for (const name of entries.filter((f) => /^product.*\.json$/.test(f))) {
    const file = path.join(dir, name);
    const json = readJson(file) as {
      id: string;
      brand?: string;
      composition?: string;
      scenes?: Variant["scenes"];
    };
    brand ??= json.brand?.trim() || null;
    const video = path.join(dir, `${json.id}.mp4`);
    const cover = path.join(dir, `${json.id}-cover.png`);
    variants.push({
      id: json.id,
      file,
      composition: json.composition === "MusicAd" ? "MusicAd" : "ProductAd",
      hasVoice: fs.existsSync(path.join(dir, "public", "audio", json.id, "manifest.json")),
      video: fs.existsSync(video) ? video : null,
      cover: fs.existsSync(cover) ? cover : null,
      onDrive: false,
      scenes: json.scenes ?? [],
    });
  }
  const claimed = new Set(variants.map((v) => v.video));
  const extraVideos = entries.filter((f) => f.endsWith(".mp4")).map((f) => path.join(dir, f)).filter((f) => !claimed.has(f));
  return { variants, extraVideos, brand };
}

export const OPEN_STAGES: Stage[] = ["analyzing", "choosing", "producing"];

export const variantIdOf = (r: Pick<Run, "productId" | "variantId">) => r.variantId ?? r.productId;

export const variantFile = (productId: string, variantId: string) =>
  path.join(productDir(productId), variantId === productId ? "product.json" : `product-${variantId.slice(productId.length + 1)}.json`);

// Every variant shares one public/, so later variants keep their cut music and foley in their own folder.
export const assetDir = (r: Pick<Run, "productId" | "variantId">, kind: "music" | "sfx") =>
  variantIdOf(r) === r.productId ? kind : `${kind}/${variantIdOf(r)}`;

export function variantsUsed(productId: string, exceptRunId: number): VariantUse[] {
  const all = db.select().from(schema.runs).where(eq(schema.runs.productId, productId)).orderBy(schema.runs.id).all();
  const others = all.filter((r) => r.id !== exceptRunId);
  const fromRuns = others.flatMap((r): VariantUse[] => {
    if (!r.analysis) return [];
    const hook = r.selection && r.analysis.hooks.find((h) => h.id === r.selection?.hookId);
    const hooks = (hook ? [hook] : r.analysis.hooks).map((h) => ({ angle: h.angle, line: h.line, concept: h.concept?.kind }));
    const s = r.selection;
    return [{
      variantId: variantIdOf(r),
      chosen: !!s,
      hooks,
      opening: s && s.audio === "voice" ? s.opening : null,
      audio: s?.audio ?? null,
      voice: s?.audio === "voice" ? (s.voice?.name ?? null) : null,
      track: s?.trackFile ?? null,
    }];
  });
  // Variants made in the studio before the app have only their JSON to go by.
  const known = new Set(all.map(variantIdOf));
  const dir = productDir(productId);
  const fromFiles = (fs.existsSync(dir) ? readVariants(dir).variants : []).flatMap((v): VariantUse[] => {
    if (known.has(v.id)) return [];
    const json = readJson(v.file) as { voiceover?: { name?: string }; music?: string | { file?: string } };
    const first = v.scenes[0];
    const line = first?.voice ?? first?.text ?? first?.caption;
    const music = typeof json.music === "string" ? json.music : json.music?.file;
    return [{
      variantId: v.id,
      chosen: true,
      hooks: line ? [{ angle: "", line }] : [],
      opening: null,
      audio: v.composition === "MusicAd" ? "music" : "voice",
      voice: json.voiceover?.name ?? null,
      track: music ? path.parse(music).name : null,
    }];
  });
  return [...fromRuns, ...fromFiles];
}

/** Concepts of the hooks chosen in the latest videos of other products, newest first. */
export function recentConcepts(productId: string, limit = 6): ConceptId[] {
  const rows = db.select().from(schema.runs).where(isNotNull(schema.runs.selection)).orderBy(desc(schema.runs.id)).limit(50).all();
  return rows
    .filter((r) => r.productId !== productId)
    .flatMap((r) => r.analysis?.hooks.find((h) => h.id === r.selection?.hookId)?.concept?.kind ?? [])
    .slice(0, limit);
}

export const folderUrl = (folderId: string) => `https://drive.google.com/drive/folders/${folderId}`;

export function listProducts(): ProductCard[] {
  const folders = fs
    .readdirSync(config.productsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name);
  const allRuns = db.select().from(schema.runs).orderBy(schema.runs.id).all();
  const activeRuns = allRuns.filter((r) => r.stage !== "done" && r.stage !== "review");
  const typedNames = new Map(allRuns.map((r) => [r.productId, r.settings.name]));
  const analysedBrands = new Map(allRuns.flatMap((r) => (r.analysis?.product.brand ? [[r.productId, r.analysis.product.brand] as const] : [])));
  const runsByProduct = new Map(activeRuns.map((r) => [r.productId, r]));
  const seriesKind = new Map(db.select({ id: schema.buyers.productId, kind: schema.buyers.kind }).from(schema.buyers).all().map((b) => [b.id, b.kind]));
  const allIds = [...new Set([...folders, ...activeRuns.map((r) => r.productId), ...seriesKind.keys()])];
  const saved = new Map(db.select().from(schema.products).where(inArray(schema.products.id, allIds)).all().map((p) => [p.id, p]));
  const drive = new Map<string, ProductCard["drive"]>();
  const driveFiles = new Map<string, Set<string>>();
  for (const u of db.select().from(schema.uploads).where(isNotNull(schema.uploads.finishedAt)).orderBy(schema.uploads.id).all()) {
    drive.set(u.productId, { url: folderUrl(u.folderId), at: u.finishedAt!, folderName: u.folderName });
    let names = driveFiles.get(u.productId);
    if (!names) driveFiles.set(u.productId, (names = new Set()));
    for (const f of u.files) names.add(f.name);
  }
  const allJobs = db.select().from(schema.jobs).all();
  const openJobs = allJobs.filter((j) => j.status === "queued" || j.status === "running" || j.status === "failed" || j.status === "interrupted");
  const firstRun = new Map<string, number>();
  const activity = new Map<string, number>();
  const touch = (id: string, at: number | null) => {
    if (at && at > (activity.get(id) ?? 0)) activity.set(id, at);
  };
  for (const r of allRuns) {
    if (!firstRun.has(r.productId)) firstRun.set(r.productId, r.createdAt);
    touch(r.productId, r.createdAt);
  }
  for (const j of allJobs) touch(j.productId, j.finishedAt ?? j.startedAt ?? j.createdAt);

  return allIds.map((id) => {
    const dir = path.join(config.productsDir, id);
    const { variants, extraVideos, brand } = fs.existsSync(dir) ? readVariants(dir) : { variants: [], extraVideos: [], brand: null };
    const uploaded = driveFiles.get(id);
    for (const v of variants) v.onDrive = !!uploaded?.has(`${v.id}.mp4`);
    const active = runsByProduct.get(id);
    const mine = openJobs.filter((j) => j.productId === id);
    const running = mine.find((j) => j.status === "running") ?? mine.find((j) => j.status === "queued");
    const failed = mine.find((j) => j.status === "failed" || j.status === "interrupted");
    // Studio-only products have no runs or jobs here, so their files are the only clock.
    const stat = fs.existsSync(dir) ? fs.statSync(dir) : null;
    for (const v of variants) {
      touch(id, fs.statSync(v.file).mtimeMs);
      if (v.video) touch(id, fs.statSync(v.video).mtimeMs);
    }
    for (const f of extraVideos) touch(id, fs.statSync(f).mtimeMs);
    const busy = active?.stage === "analyzing" || active?.stage === "producing" || active?.stage === "rendering" || !!running;
    const column: ProductCard["column"] =
      active?.stage === "choosing" ? "choosing"
      : busy ? "running"
      : variants.some((v) => v.video || v.onDrive) || extraVideos.length > 0 ? "rendered"
      : "review";
    return {
      id,
      // Products made in the studio before this app have no name; their cover title is often a hook, not a name.
      name: saved.get(id)?.name ?? typedNames.get(id) ?? null,
      brand: brand ?? analysedBrands.get(id) ?? null,
      column,
      note: failed ? "Có bước bị lỗi" : running ? `Đang chạy: ${STEP_LABELS[running.step] ?? running.step}` : null,
      failed: !!failed,
      variants,
      extraVideos,
      activeRunId: active?.id ?? null,
      openRuns: allRuns.filter((r) => r.productId === id && OPEN_STAGES.includes(r.stage)).map((r) => ({ id: r.id, variantId: variantIdOf(r), stage: r.stage })),
      shopeeUrl: saved.get(id)?.shopeeUrl ?? null,
      archived: !!saved.get(id)?.archivedAt,
      drive: drive.get(id) ?? null,
      createdAt: firstRun.get(id) ?? (stat ? Math.round(stat.birthtimeMs) : null),
      activityAt: activity.has(id) ? Math.round(activity.get(id)!) : null,
      kind: seriesKind.get(id) ?? "footage",
    };
  });
}

// Validation runs against the studio's live schema so the two repos cannot drift.
type StudioSchemas = { product: ZodType; music: ZodType };
let schemas: StudioSchemas | undefined;
async function studioSchemas(): Promise<StudioSchemas> {
  if (schemas) return schemas;
  const load = (rel: string) => import(pathToFileURL(path.join(config.studioDir, rel)).href);
  const [{ productAdSchema }, { musicAdSchema }] = await Promise.all([
    load("src/ProductAd/schema.ts"),
    load("src/MusicAd/schema.ts"),
  ]);
  schemas = { product: productAdSchema, music: musicAdSchema };
  return schemas;
}

const asClips = (scenes: unknown[]) => scenes as { footage?: string; shots?: { footage?: string; zoom?: { scale: number } }[]; zoom?: { scale: number } }[];

export function scenesFor(analysis: Analysis, selection: Pick<Selection, "hookId" | "opening" | "audio" | "scenes">) {
  const hook = analysis.hooks.find((h) => h.id === selection.hookId);
  if (!hook) throw new Error(`Không thấy hook ${selection.hookId}`);
  if (selection.scenes) return { hook, scenes: selection.scenes };
  if (selection.audio === "music") return { hook, scenes: analysis.musicScenes };
  const opening = hook.openings.find((o) => o.kind === selection.opening);
  if (!opening) throw new Error(`Hook ${hook.id} không có cảnh mở đầu ${selection.opening}`);
  return { hook, scenes: [opening.scene, ...hook.scenes] };
}

export function buildProductJson(r: Pick<Run, "productId" | "variantId" | "settings">, analysis: Analysis, selection: Selection) {
  const { hook, scenes } = scenesFor(analysis, selection);
  const footageOf = (scene: (typeof scenes)[number]) =>
    asClips([scene])[0]?.footage ?? asClips([scene])[0]?.shots?.[0]?.footage;
  const first = scenes.map(footageOf).find(Boolean) ?? analysis.clips[0]?.footage ?? "";
  const music = selection.trackFile ? `${assetDir(r, "music")}/${path.parse(selection.trackFile).name}.wav` : undefined;

  if (selection.audio === "music") {
    return {
      id: variantIdOf(r),
      composition: "MusicAd",
      music,
      showSafeZone: false,
      scenes,
      end: analysis.musicEnd,
    };
  }
  return {
    id: variantIdOf(r),
    brand: analysis.product.brand,
    brandColor: "#2589FF",
    footage: first,
    style: selection.style,
    titleFont: selection.titleFont,
    captionMode: selection.captionMode,
    showSafeZone: false,
    ...(r.settings.price ? { price: r.settings.price } : {}),
    voiceover: selection.voice,
    // The bed is cut at -20 LUFS: 0.6 × ProductAd's 0.3 duck sits ~15 dB under the voice, ~5 dB under between sentences.
    // The buyer-review series wants ~20 dB, but it renders through the pilot, not this file.
    ...(music ? { music: { file: music, volume: 0.6, duckUnderVoice: true } } : {}),
    channel: selection.outro === false ? { ...CHANNEL, outro: false } : CHANNEL,
    cover: hook.cover,
    scenes,
  };
}

export async function validateAnalysis(r: Pick<Run, "productId" | "variantId" | "settings">, analysis: Analysis) {
  const { product, music } = await studioSchemas();
  const errors: string[] = [];
  const base: Selection = {
    hookId: "",
    opening: "footage",
    audio: "voice",
    voice: { provider: "edge", name: "vi-VN-NamMinhNeural" },
    style: "cinematic",
    titleFont: "inter",
    captionMode: "chunk",
    upscale: false,
  };
  const check = (schema: ZodType, label: string, value: unknown) => {
    const result = schema.safeParse(value);
    if (!result.success) errors.push(`${label}: ${JSON.stringify(result.error.issues).slice(0, 800)}`);
  };
  for (const hook of analysis.hooks) {
    if (!hook.concept) errors.push(`hook ${hook.id}: thiếu concept (khung dựng)`);
    for (const opening of hook.openings) {
      const selection = { ...base, hookId: hook.id, opening: opening.kind };
      check(product, `hook ${hook.id} / ${opening.kind}`, buildProductJson(r, analysis, selection));
    }
  }
  if (new Set(analysis.hooks.flatMap((h) => h.concept?.kind ?? [])).size < 2)
    errors.push("hooks: các hook phải dùng ít nhất 2 khung dựng (concept.kind) khác nhau");
  const selection: Selection = { ...base, hookId: analysis.hooks[0]?.id ?? "", audio: "music", trackFile: "track.wav" };
  check(music, "music", buildProductJson(r, analysis, selection));
  return errors;
}

export const footageIn = (scenes: unknown[], fallback: string) => {
  const used = new Set<string>();
  for (const scene of asClips(scenes)) {
    const shots = scene.shots ?? [];
    if (scene.footage) used.add(scene.footage);
    for (const shot of shots) if (shot.footage) used.add(shot.footage);
    if (!scene.footage && shots.some((s) => !s.footage)) used.add(fallback);
  }
  return used;
};

// Every `footage` string anywhere in the analysis (clips, openings, scenes, cover, foley, musicScenes).
export function footageRefs(analysis: Analysis) {
  const refs = new Set<string>();
  JSON.stringify(analysis, (key, v: unknown) => {
    if (key === "footage" && typeof v === "string") refs.add(v);
    return v;
  });
  return refs;
}

export const zoomedFootage = (scenes: unknown[], fallback: string) => {
  const zoomed = new Set<string>();
  for (const scene of asClips(scenes)) {
    if ((scene.zoom?.scale ?? 0) >= 1.3) zoomed.add(scene.footage ?? fallback);
    for (const shot of scene.shots ?? []) {
      if ((shot.zoom?.scale ?? 0) >= 1.3) zoomed.add(shot.footage ?? scene.footage ?? fallback);
    }
  }
  return zoomed;
};

export function studioScript(script: string, args: string[], opts: Parameters<typeof run>[2]) {
  return run("npm", ["run", "--silent", script, "--", ...args], { cwd: config.studioDir, ...opts });
}

export const productDir = (id: string) => path.join(config.productsDir, id);
export const relFromStudio = (file: string) => path.relative(config.studioDir, file);

export function setSession(id: string, claudeSession: string) {
  db.insert(schema.products)
    .values({ id, claudeSession })
    .onConflictDoUpdate({ target: schema.products.id, set: { claudeSession } })
    .run();
}
export const getSession = (id: string) =>
  db.select().from(schema.products).where(eq(schema.products.id, id)).get()?.claudeSession ?? undefined;
