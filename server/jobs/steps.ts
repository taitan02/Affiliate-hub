import { eq } from "drizzle-orm";
import { CAROUSEL_STEPS } from "../carousel.ts";
import { BUYERS_STEPS_RUN } from "../buyers-pipeline.ts";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { analysisSchema, CONCEPTS, selectionSchema, variantLabel, type Analysis, type OpeningKind, type Run, type Selection, type Settings, TARGET_LENGTHS, type TargetLength, type ShopeePage, type VariantRequest, type VoiceOption } from "../../shared/contract.ts";
import { askClaude } from "../claude.ts";
import { config, runDir } from "../config.ts";
import { db, schema } from "../db/index.ts";
import { run } from "../exec.ts";
import {
  assetDir,
  buildProductJson,
  footageIn,
  footageRefs,
  getSession,
  productDir,
  recentConcepts,
  relFromStudio,
  scanInput,
  scenesFor,
  setSession,
  studioScript,
  validateAnalysis,
  variantFile,
  variantIdOf,
  variantsUsed,
  zoomedFootage,
} from "../studio.ts";
import { driveUpload } from "../drive.ts";
import { radarScan, radarScore } from "../radar.ts";
import { driveInput } from "../driveinput.ts";
import { markRendered, markUploaded, sheetDownload } from "../sheet.ts";
import { SHOPEE_VARIANTS } from "../shopee.ts";
import { DEFAULT_VOICES, sampleText, synthesizeSample } from "../voices.ts";
import { enqueue, type JobContext } from "./queue.ts";

const MAX_CLIP_FIXES = 3;
const PREVIOUS_ANALYSIS = "analysis-prev.json";
const WHISPER_MODEL = "mlx-community/whisper-large-v3-turbo";
const BED_LUFS = -20;

function loadRun(ctx: JobContext) {
  if (ctx.job.runId === null) throw new Error("Bước này cần một run");
  const row = db.select().from(schema.runs).where(eq(schema.runs.id, ctx.job.runId)).get();
  if (!row) throw new Error(`Không thấy run ${ctx.job.runId}`);
  return row;
}
const updateRun = (id: number, values: Partial<typeof schema.runs.$inferSelect>) =>
  db.update(schema.runs).set(values).where(eq(schema.runs.id, id)).run();

function chosen(ctx: JobContext) {
  const row = loadRun(ctx);
  if (!row.analysis || !row.selection || !row.inputs) throw new Error("Run chưa có lựa chọn");
  return { row, analysis: row.analysis, selection: row.selection, inputs: row.inputs };
}

const clipFor = (footage: string) => path.parse(footage).name;

async function inspect(ctx: JobContext) {
  const row = loadRun(ctx);
  const inputs = await scanInput(row.settings.inputDir);
  if (inputs.clips.length === 0) throw new Error("Không thấy video nào trong thư mục input");
  updateRun(row.id, { inputs });
  const sheets = path.join(runDir(row.id), "sheets");
  fs.mkdirSync(sheets, { recursive: true });
  for (const [i, clip] of inputs.clips.entries()) {
    ctx.progress(Math.round((i / inputs.clips.length) * 100), clip.slug);
    const fps = clip.duration < 60 ? 2 : 1;
    await run(
      "ffmpeg",
      ["-v", "error", "-y", "-i", clip.path, "-vf", `fps=${fps},scale=180:-2,tile=8x4:padding=3:color=white`, path.join(sheets, `${clip.slug}-%02d.jpg`)],
      { signal: ctx.signal },
    );
  }
}

async function transcribe(ctx: JobContext) {
  const row = loadRun(ctx);
  const dir = path.join(runDir(row.id), "transcripts");
  fs.mkdirSync(dir, { recursive: true });
  const whisper = fs.existsSync(config.whisper);
  if (!whisper) ctx.log("Chưa cài mlx-whisper, bỏ qua bước chép lời. Xem README.");
  const clips = (row.inputs?.clips ?? []).filter((c) => c.hasAudio);
  for (const [i, clip] of clips.entries()) {
    ctx.progress(Math.round((i / clips.length) * 100), clip.slug);
    const wav = path.join(dir, `${clip.slug}.wav`);
    await run("ffmpeg", ["-v", "error", "-y", "-i", clip.path, "-vn", "-ac", "1", "-ar", "16000", wav], { signal: ctx.signal });
    const sounds = await findSounds(ctx, wav);
    fs.writeFileSync(path.join(dir, `${clip.slug}.sounds.json`), JSON.stringify(sounds));
    fs.writeFileSync(
      path.join(dir, `${clip.slug}.sounds.txt`),
      sounds.length
        ? sounds.map((s) => `[${s.from.toFixed(2)}-${s.to.toFixed(2)}] đỉnh ${s.peak.toFixed(0)} dB, nền ${s.floor.toFixed(0)} dB`).join("\n")
        : "Không có tiếng nào nổi rõ trên nền.",
    );
    if (whisper) {
      await run(
        config.whisper,
        [wav, "--model", WHISPER_MODEL, "--language", "vi", "--output-format", "json", "--output-dir", dir, "--verbose", "False"],
        { signal: ctx.signal, onLine: ctx.log },
      );
    }
    fs.rmSync(wav);
    if (!whisper) continue;
    const json = path.join(dir, `${clip.slug}.json`);
    const result = JSON.parse(fs.readFileSync(json, "utf-8")) as { segments: { start: number; end: number; text: string }[] };
    const segments = result.segments.filter((s) => !isHallucination(s));
    fs.writeFileSync(json, JSON.stringify({ ...result, segments }));
    const lines = segments.map((s) => `[${s.start.toFixed(1)}-${s.end.toFixed(1)}] ${s.text.trim()}`);
    fs.writeFileSync(path.join(dir, `${clip.slug}.txt`), lines.join("\n"));
  }
}

// On footage with only device/fan noise, Whisper invents YouTube outros stretched over the whole 30s window
// with no_speech_prob ≈ 0, so they look like real speech and block every foley cut in that clip.
const OUTRO = /đăng ký kênh|subscribe|theo dõi (và|kênh)|cảm ơn các bạn đã (xem|theo dõi)|ghiền mì gõ|like và share/i;
function isHallucination(s: { start: number; end: number; text: string }) {
  const words = s.text.trim().split(/\s+/).filter(Boolean).length;
  return OUTRO.test(s.text) || (s.end - s.start >= 3 && words / (s.end - s.start) < 1);
}

type Sound = { from: number; to: number; peak: number; floor: number };
const SOUND_WINDOW = 800; // samples at 16 kHz = 50 ms

// Claude only sees frames, so foley timing guessed from the picture misses the actual click; these are the real ones.
async function findSounds(ctx: JobContext, wav: string): Promise<Sound[]> {
  const out = await run(
    "ffmpeg",
    ["-v", "error", "-i", wav, "-af", `asetnsamples=n=${SOUND_WINDOW},astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.Peak_level:file=-`, "-f", "null", "-"],
    { signal: ctx.signal },
  );
  const levels: { t: number; db: number }[] = [];
  let t = 0;
  for (const line of out.split("\n")) {
    const time = /pts_time:([\d.]+)/.exec(line);
    if (time) t = Number(time[1]);
    const level = /Peak_level=(\S+)/.exec(line);
    if (level) levels.push({ t, db: Number.isFinite(Number(level[1])) ? Number(level[1]) : -120 });
  }
  const median = [...levels].sort((a, b) => a.db - b.db)[Math.floor(levels.length / 2)];
  if (!median) return [];
  const floor = median.db;
  const step = SOUND_WINDOW / 16000;
  const sounds: Sound[] = [];
  for (const { t: at, db } of levels) {
    if (db < floor + 12 || db < -40) continue;
    const last = sounds.at(-1);
    if (last && at - last.to <= 0.15) {
      last.to = at + step;
      last.peak = Math.max(last.peak, db);
    } else sounds.push({ from: at, to: at + step, peak: db, floor });
  }
  return sounds
    .sort((a, b) => b.peak - a.peak)
    .slice(0, 15)
    .sort((a, b) => a.from - b.from);
}

async function peakDb(ctx: JobContext, file: string) {
  let peak = -120;
  await run("ffmpeg", ["-hide_banner", "-i", file, "-af", "volumedetect", "-f", "null", "-"], {
    signal: ctx.signal,
    onLine: (line) => {
      const m = /max_volume: (-?[\d.]+) dB/.exec(line);
      if (m) peak = Number(m[1]);
    },
  });
  return peak;
}

function fillPrompt(file: string, values: Record<string, string>) {
  const template = fs.readFileSync(path.join(config.root, "prompts", file), "utf-8");
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");
}

const OPENING_NAMES: Record<OpeningKind, string> = { footage: "cảnh quay", checklist: "checklist", chat: "tin nhắn", search: "ô tìm kiếm" };

function variantsBlock(row: Run) {
  const used = variantsUsed(row.productId, row.id);
  const direction = row.settings.direction?.trim();
  if (used.length === 0 && !direction) return "";
  const lines = used.map((u) => {
    const hooks = u.hooks
      .map((h) => `${h.angle ? `${h.angle}: ` : ""}"${h.line}"${h.concept ? ` (khung ${CONCEPTS[h.concept]})` : ""}`)
      .join("; ");
    const rest = [
      u.opening && `mở đầu ${OPENING_NAMES[u.opening]}`,
      u.audio === "music" && "chỉ nhạc",
      u.voice && `giọng ${u.voice}`,
      u.track && `nhạc ${path.parse(u.track).name}`,
    ].filter(Boolean);
    return `  - ${variantLabel(row.productId, u.variantId)}${u.chosen ? "" : " (đang chọn, các hook đã đề xuất)"}: ${hooks}${rest.length ? `. ${rest.join(", ")}` : ""}`;
  });
  return [
    `- Đây là biến thể ${variantLabel(row.productId, variantIdOf(row))} của sản phẩm.${used.length ? " Các biến thể đã có:" : ""}`,
    ...lines,
    ...(used.length
      ? ["- Biến thể mới phải khác các biến thể trên: 3 hook khác góc và khác câu với mọi hook đã liệt kê, hook `recommended` không trùng góc và không trùng khung dựng với hook đã chọn, kịch bản kể theo cách khác và ưu tiên đoạn footage khác."]
      : []),
    ...(direction ? [`- Hướng người dùng muốn cho biến thể này: ${direction}`] : []),
  ].join("\n");
}

// Description photos from the Shopee page, which the enhance step copies to public/shopee/, and how the
// shop-photo scenes may use them.
function shopPhotosBlock(images: string[]) {
  if (!images.length) return "(không có)";
  const list = images.map((f) => `  - ${f} → \`shopee/${path.basename(f)}\``).join("\n");
  return "\n" + fs.readFileSync(path.join(config.root, "prompts", "shop-photos.md"), "utf-8").trim().replace("{{list}}", list);
}

function recentBlock(productId: string) {
  const recent = recentConcepts(productId);
  if (recent.length === 0) return "";
  return `- Khung dựng của các video gần đây (mới nhất trước): ${recent.map((c) => CONCEPTS[c]).join(", ")}. Hook \`recommended\` ưu tiên khung chưa có trong ${Math.min(3, recent.length)} video gần nhất, trừ khi footage chỉ hợp khung đó.`;
}

// Saved by the New video page from the extension (see saveShopee); absent for runs made before it or without a Shopee link.
function shopeeBlocks(inputDir: string) {
  const read = <T>(file: string) => {
    const full = path.join(inputDir, "shopee", file);
    return fs.existsSync(full) ? (JSON.parse(fs.readFileSync(full, "utf-8")) as T) : undefined;
  };
  const variants = read<{ name: string; image: string; soldOut: boolean }[]>("variants.json") ?? [];
  const reviews = read<ShopeePage["reviews"]>("reviews.json");
  return {
    shopeeVariants: variants.length
      ? [
          `- Biến thể trên Shopee (ảnh trong \`${path.join(inputDir, SHOPEE_VARIANTS)}\`, trong product.json ghi \`image\` dạng \`shopee/variants/<file>\`):`,
          ...variants.map((v) => `  - ${v.name}: ${v.image}${v.soldOut ? " (hết hàng)" : ""}`),
        ].join("\n")
      : "- Biến thể trên Shopee: (không có)",
    reviews: reviews?.items.length
      ? [
          `- Đánh giá Shopee${reviews.score ? ` (điểm ${reviews.score}/5)` : ""}, chép nguyên văn khi dùng:`,
          ...reviews.items.map((r) => `  - ${r.name}, ${r.stars} sao, ${r.meta}: ${JSON.stringify(r.text)}`),
        ].join("\n")
      : "- Đánh giá Shopee: (không có)",
  };
}

/** Rides on the notes line so analyze.md needs no new placeholder. */
function lengthBlock(length: TargetLength | undefined) {
  if (!length) return "";
  const { min, max } = TARGET_LENGTHS[length];
  const syllables = `${(min - 3) * 4}–${(max - 3) * 4}`;
  return `\n${fillPrompt("target-length.md", { min: String(min), max: String(max), syllables }).trimEnd()}`;
}

/** QC fact: how far the draft is from the length chosen at creation. */
function lengthFact(length: TargetLength | undefined, duration: number) {
  if (!length) return "";
  const { min, max } = TARGET_LENGTHS[length];
  const off = duration < min - 2 ? `ngắn hơn ${(min - duration).toFixed(1)}s` : duration > max + 2 ? `dài hơn ${(duration - max).toFixed(1)}s` : "";
  return `\n- Thời lượng: bản nháp ${duration.toFixed(1)}s, mục tiêu người dùng chọn ${min}–${max}s${off ? `: ${off}, trừ điểm nhịp và nêu cảnh nên cắt hoặc thêm` : ", đạt"}`;
}

async function analyze(ctx: JobContext) {
  const row = loadRun(ctx);
  if (!row.inputs) throw new Error("Chưa đọc input");
  const dir = runDir(row.id);
  const { settings, inputs } = row;
  const output = path.join(dir, "analysis.json");
  // The CLI's validator rejects the draft 2020-12 `$schema` marker zod adds, and the prompt doesn't need it.
  const outputSchema: Record<string, unknown> = { ...z.toJSONSchema(analysisSchema) };
  delete outputSchema.$schema;
  const prompt = fillPrompt("analyze.md", {
    id: row.productId,
    outputFile: output,
    outputSchema: JSON.stringify(outputSchema),
    name: settings.name,
    price: settings.price || "(chưa có, không được bịa)",
    shopeeUrl: settings.shopeeUrl || "(không có)",
    notes: (settings.notes || "(không có)") + lengthBlock(settings.length),
    disabledRules: settings.disabledRules.join(", ") || "(không có)",
    sheetsDir: path.join(dir, "sheets"),
    transcriptsDir: path.join(dir, "transcripts"),
    clipList: inputs.clips
      .map((c) => `  - ${c.slug}: ${c.duration.toFixed(1)} giây, ${c.width}x${c.height}, sheet ${c.slug}-NN.jpg`)
      .join("\n"),
    images: shopPhotosBlock(inputs.images),
    html: inputs.html.join(", ") || "(không có)",
    variants: variantsBlock(row),
    recent: recentBlock(row.productId),
    feedback: ctx.job.payload.feedback
      ? [
          `- Đây là lần phân tích lại. Đọc kết quả lần trước ở \`${path.join(dir, PREVIOUS_ANALYSIS)}\`. Người dùng góp ý/bổ sung (thông tin bổ sung ở đây coi là đúng, được dùng trong kịch bản):`,
          ctx.job.payload.feedback,
          "- Sửa theo góp ý; phần không bị nhắc tới thì giữ như lần trước nếu vẫn hợp.",
        ].join("\n")
      : "",
    ...shopeeBlocks(settings.inputDir),
  });

  const session = (id: string) => setSession(row.productId, id);
  const options = {
    tools: ["Read", "Glob", "Grep", "Write", "Edit"],
    allowed: ["Read", "Glob", "Grep", `Write(/${output})`, `Edit(/${output})`],
    addDirs: [dir, settings.inputDir],
    onSession: session,
    signal: ctx.signal,
    onLine: ctx.log,
    ask: ctx.ask,
  };
  if (!fs.existsSync(output)) {
    // The product's session may belong to another variant; only a retry of this step picks its own one back up.
    const resume = ctx.job.attempts.length > 0 ? getSession(row.productId) : undefined;
    await askClaude({
      ...options,
      resume,
      prompt: resume ? `Tiếp tục đúng yêu cầu ban đầu, ghi kết quả vào ${output}. Nếu cần:\n${prompt}` : prompt,
    });
  }

  for (let attempt = 0; ; attempt++) {
    const errors = await readAnalysis(row, output);
    if (!Array.isArray(errors)) {
      updateRun(row.id, { analysis: errors });
      return;
    }
    if (attempt === 2) throw new Error(`Kịch bản vẫn sai schema: ${errors.join("; ").slice(0, 1500)}`);
    ctx.log(`Kịch bản chưa đúng schema, nhờ Claude sửa: ${errors.length} lỗi`);
    await askClaude({
      ...options,
      resume: getSession(row.productId),
      prompt: `File ${output} có lỗi. Dùng Edit sửa đúng các chỗ này, không viết lại cả file:\n${errors.join("\n")}`,
    });
  }
}

async function readAnalysis(
  row: Pick<typeof schema.runs.$inferSelect, "productId" | "variantId" | "settings" | "inputs">,
  file: string,
) {
  let json: unknown;
  try {
    json = JSON.parse(fs.readFileSync(file, "utf-8"));
  } catch (err) {
    return [`JSON không hợp lệ: ${err instanceof Error ? err.message : err}`];
  }
  const parsed = analysisSchema.safeParse(json);
  if (!parsed.success) return parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).slice(0, 30);
  const errors = await validateAnalysis(row, parsed.data);
  const valid = new Set((row.inputs?.clips ?? []).map((c) => `footage/${c.slug}.mp4`));
  for (const ref of footageRefs(parsed.data))
    if (!valid.has(ref))
      errors.push(`footage ${ref} không có trong input; dùng đúng tên ở danh sách clip (footage/<slug>.mp4), không rút gọn`);
  return errors.length > 0 ? errors : parsed.data;
}

async function samples(ctx: JobContext) {
  const row = loadRun(ctx);
  const text = sampleText(row);
  const voices: VoiceOption[] = [];
  for (const [i, voice] of DEFAULT_VOICES.entries()) {
    ctx.progress(Math.round((i / DEFAULT_VOICES.length) * 100), voice.label);
    try {
      voices.push({ ...voice, sample: await synthesizeSample(row.id, voice, text, ctx.signal) });
    } catch (err) {
      if (ctx.signal.aborted) throw err;
      ctx.log(`Không sinh được ${voice.label}: ${err instanceof Error ? err.message.slice(0, 300) : err}`);
      voices.push(voice);
    }
  }
  updateRun(row.id, { voices, stage: "choosing" });
}

const publicDir = (id: string) => path.join(productDir(id), "public");

// The cover may use a clip no scene does; MusicAd has no cover.
function usedFootage(analysis: Analysis, selection: Selection) {
  const { hook, scenes } = scenesFor(analysis, selection);
  const used = footageIn(scenes, analysis.clips[0]?.footage ?? "");
  if (selection.audio !== "music") used.add(hook.cover.footage);
  return used;
}

async function enhance(ctx: JobContext) {
  const { row, analysis, selection, inputs } = chosen(ctx);
  const { scenes } = scenesFor(analysis, selection);
  const used = usedFootage(analysis, selection);
  const zoomed = zoomedFootage(scenes, analysis.clips[0]?.footage ?? "");
  const footageDir = path.join(publicDir(row.productId), "footage");
  fs.mkdirSync(footageDir, { recursive: true });
  const variantPhotos = path.join(row.settings.inputDir, SHOPEE_VARIANTS);
  if (fs.existsSync(variantPhotos))
    fs.cpSync(variantPhotos, path.join(publicDir(row.productId), "shopee", "variants"), { recursive: true });
  // The description photos too, for the shop-photo scenes (hero, card, montage, spot, versus).
  const shopDir = path.join(row.settings.inputDir, "shopee");
  if (fs.existsSync(shopDir))
    for (const f of fs.readdirSync(shopDir).filter((f) => /\.(webp|jpe?g|png)$/i.test(f)))
      fs.copyFileSync(path.join(shopDir, f), path.join(publicDir(row.productId), "shopee", f));

  const clips = inputs.clips.filter((c) => used.has(`footage/${c.slug}.mp4`));
  for (const [i, clip] of clips.entries()) {
    const out = path.join(footageDir, `${clip.slug}.mp4`);
    if (fs.existsSync(out) && fs.statSync(out).size > 0) continue;
    const small = Math.min(clip.width, clip.height) < 1080;
    const upscale = selection.upscale && (small || zoomed.has(`footage/${clip.slug}.mp4`));
    ctx.progress(Math.round((i / clips.length) * 100), `${clip.slug}${upscale ? " (upscale)" : ""}`);
    const tmp = path.join(footageDir, `.${clip.slug}.tmp.mp4`);
    await studioScript("enhance", [clip.path, relFromStudio(tmp), ...(upscale ? ["--upscale"] : [])], {
      signal: ctx.signal,
      onLine: ctx.log,
    });
    fs.renameSync(tmp, out);
  }
}

async function lumaPerSecond(file: string, signal: AbortSignal) {
  const out = await run(
    "ffmpeg",
    ["-v", "error", "-i", file, "-vf", "fps=1,scale=270:-2,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-", "-an", "-f", "null", "-"],
    { signal },
  );
  return [...out.matchAll(/pts_time:([\d.]+)\s+lavfi\.signalstats\.YAVG=([\d.]+)/g)].map((m) => ({ t: Number(m[1]), luma: Number(m[2]) }));
}

// Mean output luma of eq gamma g is roughly 255·(Y/255)^(1/g), so this g lifts Y to the target; never below 1 (no darkening).
const BRIGHTEN = { auto: { target: 120, max: 1.6 }, strong: { target: 140, max: 2 } };

// Piecewise-linear gamma over time for eq's eval=frame, written as 1 + Σ ramps so stretches that need no lift add no terms.
function gammaExpr(points: { t: number; g: number }[]) {
  const f = (n: number) => n.toFixed(3);
  const terms = points.slice(0, -1).flatMap((a, i) => {
    const b = points[i + 1]!;
    if (a.g === 1 && b.g === 1) return [];
    const slope = (b.g - a.g) / (b.t - a.t);
    return [`gte(t,${f(a.t)})*lt(t,${f(b.t)})*(${f(a.g - 1)}+${f(slope)}*(t-${f(a.t)}))`];
  });
  const last = points.at(-1)!;
  if (last.g > 1) terms.push(`gte(t,${f(last.t)})*${f(last.g - 1)}`);
  if (points[0]!.g > 1) terms.push(`lt(t,${f(points[0]!.t)})*${f(points[0]!.g - 1)}`);
  return `1+${terms.join("+")}`;
}

// Returns scene JSON with footage paths moved to footage/bright/ for clips that were brightened.
function rewriteFootage<T>(value: T, bright: Set<string>): T {
  return JSON.parse(
    JSON.stringify(value, (key, v: unknown) =>
      key === "footage" && typeof v === "string" && bright.has(v) ? v.replace("footage/", "footage/bright/") : v,
    ),
  ) as T;
}

async function brighten(ctx: JobContext) {
  const { row, analysis, selection } = chosen(ctx);
  const pub = publicDir(row.productId);
  const bright = new Set<string>();
  const mode = selection.brighten ?? "auto";
  const runFile = path.join(runDir(row.id), "bright.json");
  if (mode === "off") {
    ctx.log("Tăng sáng: tắt");
    return fs.writeFileSync(runFile, "[]");
  }
  const { target, max } = BRIGHTEN[mode];
  for (const footage of usedFootage(analysis, selection)) {
    const file = path.join(pub, footage);
    const samples = await lumaPerSecond(file, ctx.signal);
    const raw = samples.map((s) => Math.min(max, Math.max(1, Math.log(s.luma / 255) / Math.log(target / 255))));
    const points = samples.map((s, i) => {
      const near = raw.slice(Math.max(0, i - 1), i + 2);
      const g = near.reduce((a, b) => a + b, 0) / near.length;
      return { t: s.t, g: g < 1.03 ? 1 : g };
    });
    const mean = samples.reduce((a, s) => a + s.luma, 0) / Math.max(samples.length, 1);
    const lifted = points.filter((p) => p.g > 1);
    const peak = Math.max(1, ...lifted.map((p) => p.g));
    ctx.log(`${clipFor(footage)}: YAVG ${mean.toFixed(1)}, tăng sáng ${lifted.length}/${points.length} giây${lifted.length ? `, gamma tối đa ${peak.toFixed(2)}` : ""}`);
    if (!lifted.length) continue;
    // 1080 wide with a keyframe every second: a 4K long-GOP file makes Remotion time out seeking frames.
    const out = path.join(pub, "footage", "bright", path.basename(footage));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await run(
      "ffmpeg",
      ["-v", "error", "-y", "-i", file, "-vf", `eq=gamma='${gammaExpr(points)}':eval=frame,scale='min(iw,1080)':-2`, "-an", "-c:v", "libx264", "-crf", "16", "-preset", "medium", "-g", "30", "-pix_fmt", "yuv420p", "-r", "30", out],
      { signal: ctx.signal },
    );
    bright.add(footage);
  }
  fs.writeFileSync(runFile, JSON.stringify([...bright]));
}

function extractFoley(ctx: JobContext, sfx: { file: string; scene: string; at: number; volume: number }[]) {
  const { row, analysis, selection, inputs } = chosen(ctx);
  const { hook, scenes } = scenesFor(analysis, selection);
  if (row.settings.disabledRules.includes("foley") || selection.audio !== "voice") return Promise.resolve();
  const ids = new Set(scenes.map((s) => s.id));
  const dir = path.join(publicDir(row.productId), assetDir(row, "sfx"));
  return hook.foley.reduce(async (prev, item) => {
    await prev;
    const clip = inputs.clips.find((c) => `footage/${c.slug}.mp4` === item.footage);
    if (!clip || !ids.has(item.scene)) return;
    const transcripts = path.join(runDir(row.id), "transcripts");
    const transcript = path.join(transcripts, `${clip.slug}.json`);
    const segments = fs.existsSync(transcript)
      ? (JSON.parse(fs.readFileSync(transcript, "utf-8")) as { segments: { start: number; end: number }[] }).segments
      : [];
    // Runs analysed before sounds.json existed keep Claude's window as is.
    const soundsFile = path.join(transcripts, `${clip.slug}.sounds.json`);
    let { from, to } = item;
    if (fs.existsSync(soundsFile)) {
      const sounds = JSON.parse(fs.readFileSync(soundsFile, "utf-8")) as Sound[];
      const hit = sounds.filter((s) => s.from < to + 0.5 && s.to > from - 0.5).sort((a, b) => b.peak - a.peak)[0];
      if (!hit) return ctx.log(`Bỏ tiếng ${item.name}: không có tiếng thật nào quanh ${from}–${to}s`);
      from = Math.max(0, hit.from - 0.05);
      to = Math.max(hit.to + 0.25, from + 0.3);
    }
    if (!clip.hasAudio || !fs.existsSync(transcript) || segments.some((s) => s.start < to && s.end > from)) {
      return ctx.log(`Bỏ tiếng ${item.name}: không chắc đoạn này không có giọng người`);
    }
    fs.mkdirSync(dir, { recursive: true });
    const name = `${item.name.replace(/[^a-z0-9-]/gi, "-")}.wav`;
    const out = path.join(dir, name);
    await run(
      "ffmpeg",
      ["-v", "error", "-y", "-ss", String(from), "-to", String(to), "-i", clip.path, "-vn", "-af", "highpass=f=80,afftdn", "-ar", "48000", out],
      { signal: ctx.signal },
    );
    // Phone mics record a tap 20–30 dB under the voiceover; bring every cut to the same peak so none disappears.
    const gain = Math.min(25, -18 - (await peakDb(ctx, out)));
    if (gain > 1) {
      const loud = `${out}.tmp.wav`;
      await run("ffmpeg", ["-v", "error", "-y", "-i", out, "-af", `volume=${gain.toFixed(1)}dB`, loud], { signal: ctx.signal });
      fs.renameSync(loud, out);
    }
    sfx.push({ file: `${assetDir(row, "sfx")}/${name}`, scene: item.scene, at: item.at, volume: 0.7 });
  }, Promise.resolve() as Promise<unknown>);
}

const stickerKinds = new Set(["checklist", "chat", "search"]);

async function writeJson(ctx: JobContext) {
  const { row, analysis, selection } = chosen(ctx);
  const bright = new Set<string>(JSON.parse(fs.readFileSync(path.join(runDir(row.id), "bright.json"), "utf-8")));
  const sfx: { file: string; scene: string; at: number; volume: number }[] = [];
  await extractFoley(ctx, sfx);
  const product = rewriteFootage(buildProductJson(row, analysis, selection), bright);
  fs.writeFileSync(variantFile(row.productId, variantIdOf(row)), `${JSON.stringify(sfx.length ? { ...product, sfx } : product, null, 2)}\n`);

  const stickers = path.join(publicDir(row.productId), "stickers");
  if (selection.audio === "voice" && stickerKinds.has(selection.opening) && config.memeDir && fs.existsSync(config.memeDir)) {
    fs.mkdirSync(stickers, { recursive: true });
    for (const file of fs.readdirSync(config.memeDir).filter((f) => f.endsWith(".png"))) {
      fs.copyFileSync(path.join(config.memeDir, file), path.join(stickers, file));
    }
  }
  fs.mkdirSync(path.join(publicDir(row.productId), assetDir(row, "music")), { recursive: true });
}

function productFile(ctx: JobContext) {
  if (ctx.job.payload.file) return ctx.job.payload.file;
  if (ctx.job.runId === null) return path.join(productDir(ctx.job.productId), "product.json");
  const row = loadRun(ctx);
  return variantFile(row.productId, variantIdOf(row));
}

async function matte(ctx: JobContext) {
  const { analysis, selection } = chosen(ctx);
  const kinds = new Set(
    scenesFor(analysis, selection).scenes.map((s) => (s.overlay as { kind?: string } | undefined)?.kind),
  );
  if (!kinds.has("title") && !kinds.has("variants") && !kinds.has("hero")) return ctx.log("Không có cảnh cần tách nền");
  const file = relFromStudio(productFile(ctx));
  if (kinds.has("title")) await studioScript("matte", [file], { signal: ctx.signal, onLine: ctx.log });
  // Variant photos from Shopee sit on a plain background; the scene shows them lifted off it, and `hero` flies the product in.
  if (kinds.has("variants") || kinds.has("hero")) await studioScript("cutout", [file], { signal: ctx.signal, onLine: ctx.log });
}

async function voice(ctx: JobContext) {
  const file = productFile(ctx);
  const json = JSON.parse(fs.readFileSync(file, "utf-8")) as { composition?: string; scenes: unknown[] };
  if (json.composition === "MusicAd") return ctx.log("Video chỉ nhạc, không có giọng");
  let done = 0;
  await studioScript("voice", [relFromStudio(file)], {
    signal: ctx.signal,
    onLine(line) {
      ctx.log(line);
      if (/^(♪|✓)/.test(line)) ctx.progress(Math.round((++done / json.scenes.length) * 100), `Cảnh ${done}/${json.scenes.length}`);
    },
  });
}

async function music(ctx: JobContext) {
  const { row, selection } = chosen(ctx);
  if (!selection.trackFile) return ctx.log("Không dùng nhạc nền");
  const file = productFile(ctx);
  const json = JSON.parse(fs.readFileSync(file, "utf-8")) as { id: string; scenes: { duration?: number }[] };
  const manifest = path.join(publicDir(row.productId), "audio", json.id, "manifest.json");
  const seconds =
    selection.audio === "music"
      ? json.scenes.reduce((sum, s) => sum + (s.duration ?? 0), 0) + 3
      : (JSON.parse(fs.readFileSync(manifest, "utf-8")) as { scenes: { durationSec: number }[] }).scenes.reduce(
          (sum, s) => sum + s.durationSec + 0.5,
          6,
        );
  const out = path.join(publicDir(row.productId), assetDir(row, "music"), `${path.parse(selection.trackFile).name}.wav`);
  // Library tracks range from -16 to -8 LUFS, so a fixed volume left some beds nearly as loud as the voice.
  // At a known loudness, ProductAd's volume puts the ducked bed ~20 dB under the voice (VieNeu ≈ -19 LUFS).
  const filters = ["silenceremove=start_periods=1:start_threshold=-50dB", ...(selection.audio === "voice" ? [`loudnorm=I=${BED_LUFS}:TP=-2:LRA=11`] : [])];
  await run(
    "ffmpeg",
    ["-v", "error", "-y", "-i", selection.trackFile, "-af", filters.join(","), "-t", String(Math.ceil(seconds)), "-ar", "48000", out],
    { signal: ctx.signal },
  );
  if (selection.audio !== "voice") return;
  // Without the beats file ProductAd keeps its plain cuts, so a failure here is not worth stopping for.
  await run(path.join(config.studioDir, ".venv", "bin", "python"), [path.join("scripts", "beats.py"), out], { cwd: config.studioDir, signal: ctx.signal, onLine: ctx.log }).catch(
    (err: unknown) => ctx.log(`Không dò được beat, cắt cảnh như cũ: ${err instanceof Error ? err.message : String(err)}`),
  );
}

// Fields the studio resolves against public/ (`music` is a plain path in MusicAd, `image` a Shopee variant photo).
const ASSET_KEYS = new Set(["footage", "file", "music", "image"]);

function missingAssets(value: unknown, publicDir: string): string[] {
  if (Array.isArray(value)) return value.flatMap((v) => missingAssets(v, publicDir));
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, v]) =>
    typeof v === "string"
      ? ASSET_KEYS.has(key) && !fs.existsSync(path.join(publicDir, v)) ? [v] : []
      : // A montage lists its photos as plain strings.
        key === "images" && Array.isArray(v)
        ? v.filter((x): x is string => typeof x === "string" && !fs.existsSync(path.join(publicDir, x)))
        : missingAssets(v, publicDir),
  );
}

/** A `spot` box is a share of its photo, so the studio needs the photo's size to keep its shape: filled here. */
async function fillPhotoSizes(file: string, signal?: AbortSignal) {
  const json = JSON.parse(fs.readFileSync(file, "utf-8")) as { scenes?: { overlay?: { kind: string; image?: string; size?: number[] } }[] };
  let changed = false;
  for (const s of json.scenes ?? []) {
    const o = s.overlay;
    if (o?.kind !== "spot" || !o.image || o.size) continue;
    const out = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", path.join(path.dirname(file), "public", o.image)], { signal });
    const [w, h] = out.trim().split(",").map(Number);
    if (w && h) {
      o.size = [w, h];
      changed = true;
    }
  }
  if (changed) fs.writeFileSync(file, JSON.stringify(json, null, 2) + "\n");
}

// A one-frame still runs the studio's calculateMetadata, which reports the exact shortfall per scene.
// It only loads frame 0, so a missing file later in the video would otherwise surface halfway through Render.
async function check(ctx: JobContext) {
  const file = productFile(ctx);
  const dir = path.dirname(file);
  const json = JSON.parse(fs.readFileSync(file, "utf-8")) as { id: string; scenes?: { screen?: unknown }[] };
  const { id } = json;
  const missing = [...new Set(missingAssets(json, path.join(dir, "public")))];
  if (missing.length) throw new Error(`product.json trỏ tới file không có trong public/: ${missing.join(", ")}`);
  await fillPhotoSizes(file, ctx.signal);
  // Tracked here rather than once after write-json, so a revise that moves a screen's clip or corners is followed again.
  if (json.scenes?.some((s) => s.screen))
    await studioScript("track", [relFromStudio(file)], { signal: ctx.signal, onLine: ctx.log });
  const out = path.join(runDir(ctx.job.runId ?? 0), `${id}-check.png`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  try {
    await run(
      "npx",
      ["remotion", "still", id, out, "--frame=0", `--props=${JSON.stringify({ assetRoot: "" })}`, `--public-dir=${path.join(relFromStudio(dir), "public")}`],
      { cwd: config.studioDir, signal: ctx.signal, onLine: ctx.log },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Remotion may echo the message more than once (error line, code frame), hence the Set.
    const shortfall = [...new Set(Array.from(message.matchAll(/Scene "[^"]+"(?: shot \d+)? needs [^\n]*?short\)\./g), (m) => m[0]))].join(" ");
    if (!shortfall) throw err;
    const attempt = Number(ctx.job.payload.attempt ?? 0) + 1;
    if (attempt > MAX_CLIP_FIXES) throw new Error(`Thiếu footage sau ${MAX_CLIP_FIXES} lần tự sửa: ${shortfall}`);
    ctx.log(`Tự sửa lần ${attempt}: ${shortfall}`);
    const request = `${shortfall} Chọn đoạn clip dài hơn hoặc ghép thêm shot sao cho clip đủ dài, không làm clip phát chậm. Hết cách mới rút gọn lời của cảnh đó.`;
    const { qc } = ctx.job.payload;
    enqueue(ctx.job.productId, ctx.job.runId, "ai", [{ step: "revise", payload: { file, variantId: id, request } }]);
    enqueue(ctx.job.productId, ctx.job.runId, "cpu", [
      { step: "voice", payload: { file } },
      { step: "check", payload: { file, attempt: String(attempt), ...(qc === undefined ? {} : { qc }) } },
    ]);
    return;
  }
  // Only production carries `qc`; a user's own Gửi sửa goes straight back to review to save quota.
  if (ctx.job.payload.qc !== undefined && ctx.job.runId !== null) {
    const payload = { file, round: ctx.job.payload.qc };
    enqueue(ctx.job.productId, ctx.job.runId, "cpu", [{ step: "draft", payload }]);
    enqueue(ctx.job.productId, ctx.job.runId, "ai", [{ step: "qc", payload }]);
    return;
  }
  if (ctx.job.runId !== null) updateRun(ctx.job.runId, { stage: "review" });
}

const MAX_QC_ROUNDS = 2;
const QC_PASS = 8;
const SHEET_CELLS = 12;
const qcDir = (runId: number, round: string) => path.join(runDir(runId), "qc", `r${round}`);

const QC_CRITERIA = 11;
const qcIssue = z.object({ where: z.string(), problem: z.string(), fix: z.string() });
const qcSchema = z.object({
  hardFails: z.array(z.object({ rule: z.string(), where: z.string(), detail: z.string() })),
  criteria: z.array(z.object({ id: z.number().int().min(1).max(QC_CRITERIA), score: z.number().min(0).max(10), issues: z.array(qcIssue) })),
  summary: z.string(),
});

type BoardScene = { id: string; entrance?: string; shots?: unknown[]; overlay: { kind: string; title?: string } };
// Full-screen graphics are allowed openings/data scenes; the "text heavy" ones cover the footage with words.
const GRAPHIC_SCENES = new Set(["checklist", "chat", "search", "variants", "reviews", "hero", "montage", "spot", "versus"]);
const TEXT_HEAVY = new Set(["kinetic", "title", "specs", "features"]);
// A scene runs its line plus a 6-frame tail, which beat snapping moves by −4…+8 frames, hence "≈".
const SCENE_TAIL = 0.2;

// Storyboard rules adapted from huashu-art-motion's storyboard lint, checked on product.json so the grader gets facts, not guesses.
function storyboardFacts(scenes: BoardScene[], speech: Map<string, number>, voiced: boolean) {
  const kind = (s: BoardScene) => s.overlay.kind;
  const length = (s: BoardScene) => {
    const d = speech.get(s.id);
    return d === undefined ? undefined : d + SCENE_TAIL;
  };
  const longestLine = (s: BoardScene) => Math.max(0, ...(s.overlay.title?.split("\n").map((l) => l.trim().split(/\s+/).length) ?? []));
  const rows = scenes.map((s) => {
    const len = length(s);
    const title = s.overlay.title ? ` "${s.overlay.title.replace(/\n/g, " / ")}"` : "";
    return `  - ${s.id}${len === undefined ? "" : ` ≈${len.toFixed(1)}s`}: overlay ${kind(s)}${title}, vào bằng ${s.entrance ?? "cut"}${s.shots ? `, ${s.shots.length} shot` : ""}`;
  });
  const flags: string[] = [];
  const story = scenes.filter((s) => !GRAPHIC_SCENES.has(kind(s)));
  for (const s of story) {
    const len = length(s);
    if (len !== undefined && len > 8) flags.push(`${s.id} dài ≈${len.toFixed(1)}s (> 8s): tách cảnh hoặc thêm động tác mới giữa cảnh`);
    else if (len !== undefined && len > 6) flags.push(`${s.id} dài ≈${len.toFixed(1)}s (6–8s chỉ nên có cá biệt)`);
    else if (len !== undefined && len < 1.5 && !s.shots) flags.push(`${s.id} chỉ ≈${len.toFixed(1)}s: lời có kịp nghe hết không`);
    if (longestLine(s) > 5) flags.push(`${s.id}: tiêu đề overlay ${longestLine(s)} từ một dòng (luật ≤ 5)`);
  }
  const heavy = story.filter((s) => TEXT_HEAVY.has(kind(s)));
  if (story.length && heavy.length / story.length > 0.3)
    flags.push(`cảnh chữ chiếm khung (${[...TEXT_HEAVY].join("/")}) là ${heavy.length}/${story.length}: ${heavy.map((s) => s.id).join(", ")} (luật ≤ 30%)`);
  const runs = (key: (s: BoardScene) => string, what: string, skip?: string) => {
    let run: BoardScene[] = [];
    for (const s of [...story, undefined]) {
      const prev = run[run.length - 1];
      if (s && prev && key(s) === key(prev)) {
        run.push(s);
        continue;
      }
      if (prev && run.length >= 3 && key(prev) !== skip) flags.push(`${run.length} cảnh liền cùng ${what} ${key(prev)}: ${run.map((r) => r.id).join(", ")}`);
      run = s ? [s] : [];
    }
  };
  runs(kind, "overlay");
  runs((s) => s.entrance ?? "cut", "vào bằng", "cut");
  if (voiced && story.length >= 4 && !story.slice(1, -1).some((s) => kind(s) === "none"))
    flags.push("không có cảnh giữa video nào để footage tự nói (overlay none)");
  return [
    "- Phân cảnh (đọc từ product.json; độ dài ≈ lời đọc + đuôi, lệch vài khung vì khớp beat):",
    ...rows,
    `- Dấu hiệu dựng kiểu slide máy bắt được:${flags.length ? `\n${flags.map((f) => `  - ${f}`).join("\n")}` : " không có"}`,
  ].join("\n");
}

// Half-scale render: the only way to see every scene, the transitions and the real mix without a full Render.
async function draft(ctx: JobContext) {
  const file = productFile(ctx);
  const dir = path.dirname(file);
  const json = JSON.parse(fs.readFileSync(file, "utf-8")) as { id: string; composition?: string; cover?: unknown };
  const out = qcDir(ctx.job.runId ?? 0, ctx.job.payload.round ?? "0");
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const shared = [`--props=${JSON.stringify({ assetRoot: "" })}`, `--public-dir=${path.join(relFromStudio(dir), "public")}`, "--scale=0.5"];
  const video = path.join(out, "draft.mp4");
  await run("npx", ["remotion", "render", json.id, video, ...shared, "--crf=30"], {
    cwd: config.studioDir,
    signal: ctx.signal,
    onLine(line) {
      const match = /Rendered (\d+)\/(\d+)/.exec(line);
      if (match) ctx.progress(Math.min(90, Math.round((Number(match[1]) / Number(match[2])) * 90)), `${match[1]}/${match[2]} frame`);
    },
  });
  if (json.cover) await run("npx", ["remotion", "still", `${json.id}-cover`, path.join(out, "cover.png"), ...shared], { cwd: config.studioDir, signal: ctx.signal });

  await run("ffmpeg", ["-v", "error", "-i", video, "-vf", "fps=1,scale=270:-2,tile=4x3", path.join(out, "sheet-%02d.jpg")], { signal: ctx.signal });
  const luma = await run(
    "ffmpeg",
    ["-v", "error", "-i", video, "-vf", "fps=1,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-", "-f", "null", "-"],
    { signal: ctx.signal },
  );
  const brightness = Array.from(luma.matchAll(/YAVG=([\d.]+)/g), (m, i) => `${i}s:${Math.round(Number(m[1]))}`).join(" ");
  let loudness = "";
  await run("ffmpeg", ["-hide_banner", "-nostats", "-i", video, "-af", "ebur128=peak=true", "-f", "null", "-"], {
    signal: ctx.signal,
    onLine(line) {
      const m = /^(I|Peak):\s+(-?[\d.]+)/.exec(line);
      if (m) loudness += `${m[1]} ${m[2]} `;
    },
  });
  ctx.log(`Độ to bản nháp: ${loudness.trim()}`);

  const heard: string[] = [];
  const manifest = path.join(dir, "public", "audio", json.id, "manifest.json");
  if (json.composition !== "MusicAd" && fs.existsSync(config.whisper) && fs.existsSync(manifest)) {
    ctx.progress(95, "Nghe lại giọng");
    const scenes = (JSON.parse(fs.readFileSync(manifest, "utf-8")) as { scenes: { id: string; text: string; file: string }[] }).scenes;
    for (const s of scenes) {
      // One file per call: given several inputs, mlx_whisper writes every result under the first input's name.
      await run(
        config.whisper,
        [path.join(dir, "public", s.file), "--model", WHISPER_MODEL, "--language", "vi", "--output-format", "json", "--output-dir", out, "--output-name", `voice-${s.id}`, "--verbose", "False"],
        { signal: ctx.signal },
      );
      const result = path.join(out, `voice-${s.id}.json`);
      const text = fs.existsSync(result) ? (JSON.parse(fs.readFileSync(result, "utf-8")) as { text: string }).text.trim() : "(không chép được)";
      heard.push(`  - ${s.id}: kịch bản "${s.text}" | Whisper nghe "${text}"`);
      fs.rmSync(result, { force: true });
    }
  }
  fs.writeFileSync(
    path.join(out, "machine.txt"),
    [
      `- Độ sáng trung bình mỗi giây (YAVG 0–255; footage tốt ~90–110, dưới ~60 là tối): ${brightness}`,
      heard.length ? ["- Giọng đọc từng cảnh:", ...heard].join("\n") : "- Giọng đọc: không có hoặc chưa cài Whisper",
    ].join("\n"),
  );
}

async function qc(ctx: JobContext) {
  const { row, analysis, selection } = chosen(ctx);
  const file = productFile(ctx);
  const round = Number(ctx.job.payload.round ?? 0);
  const out = qcDir(row.id, String(round));
  const json = JSON.parse(fs.readFileSync(file, "utf-8")) as { id: string; composition?: string; scenes: BoardScene[] };
  const manifest = path.join(path.dirname(file), "public", "audio", json.id, "manifest.json");
  const speech = new Map(
    fs.existsSync(manifest) ? (JSON.parse(fs.readFileSync(manifest, "utf-8")) as { scenes: { id: string; durationSec: number }[] }).scenes.map((s) => [s.id, s.durationSec]) : [],
  );
  const concept = analysis.hooks.find((h) => h.id === selection.hookId)?.concept;
  const duration = Number((await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(out, "draft.mp4")], { signal: ctx.signal })).trim());
  const sheets = fs.readdirSync(out).filter((f) => /^sheet-\d+\.jpg$/.test(f)).sort();
  const cover = path.join(out, "cover.png");
  const prompt = fillPrompt("qc.md", {
    productFile: relFromStudio(file),
    sheets: sheets
      .map((f, i) => {
        const from = i * SHEET_CELLS;
        const to = Math.min(from + SHEET_CELLS, Math.ceil(duration)) - 1;
        // The last sheet is padded with black cells, which would otherwise read as a blank transition.
        return `  - \`${path.join(out, f)}\`: giây ${from}–${to}${to - from + 1 < SHEET_CELLS ? ` (${to - from + 1} ô đầu, các ô đen sau đó là ô đệm, bỏ qua)` : ""}`;
      })
      .join("\n"),
    cover: fs.existsSync(cover) ? `Bìa: \`${cover}\`` : "Bìa: không có, chấm tiêu chí 8 bằng khung đầu",
    machine: fs.readFileSync(path.join(out, "machine.txt"), "utf-8"),
    opening: OPENING_NAMES[selection.opening],
    captions: selection.captionMode === "none" ? "tắt" : "bật",
    outro: selection.outro === false ? "không có màn theo dõi kênh, chỉ logo" : "màn theo dõi kênh",
    storyboard:
      (json.composition === "MusicAd" ? "- Phân cảnh: video chỉ nhạc, chấm tiêu chí 11 bằng bảng khung" : storyboardFacts(json.scenes, speech, selection.audio === "voice")) + lengthFact(row.settings.length, duration),
    concept: concept
      ? `${CONCEPTS[concept.kind]}; xuyên suốt: ${concept.thread}; chữ ký chuyển động: ${concept.signature}; khoảnh khắc đặc biệt: ${concept.moment}`
      : "không ghi (phân tích cũ)",
  });
  const jsonSchema: Record<string, unknown> = { ...z.toJSONSchema(qcSchema) };
  delete jsonSchema.$schema;
  // A fresh session on purpose: the one that made the video would grade its own choices.
  const answer = await askClaude({ prompt, tools: ["Read"], allowed: ["Read"], addDirs: [out], jsonSchema, signal: ctx.signal, onLine: ctx.log, ask: ctx.ask });
  const report = qcSchema.parse(answer.structured);
  const average = report.criteria.reduce((sum, c) => sum + c.score, 0) / Math.max(report.criteria.length, 1);
  fs.writeFileSync(path.join(out, "report.json"), `${JSON.stringify({ average, ...report }, null, 2)}\n`);
  const passed = report.hardFails.length === 0 && report.criteria.length === QC_CRITERIA && average >= QC_PASS;
  ctx.log(`Vòng ${round + 1}: ${average.toFixed(1)}/10${report.hardFails.length ? `, ${report.hardFails.length} lỗi trượt ngay` : ""}. ${report.summary}`);
  for (const c of report.criteria) for (const i of c.issues) ctx.log(`  [${c.id}: ${c.score}] ${i.where}: ${i.problem}`);
  for (const f of report.hardFails) ctx.log(`  [trượt] ${f.rule} — ${f.where}: ${f.detail}`);

  if (passed || round >= MAX_QC_ROUNDS) {
    if (!passed) ctx.log(`Chưa đạt ${QC_PASS}/10 sau ${MAX_QC_ROUNDS} vòng sửa, chuyển sang Chờ duyệt. Báo cáo: ${path.join(out, "report.json")}`);
    updateRun(row.id, { stage: "review" });
    return;
  }
  const fixes = [
    ...report.hardFails.map((f) => `- (bắt buộc) ${f.rule} — ${f.where}: ${f.detail}`),
    ...report.criteria.filter((c) => c.score < QC_PASS).flatMap((c) => c.issues.map((i) => `- ${i.where}: ${i.problem} → ${i.fix}`)),
  ];
  const request = `Bản nháp được soát và chưa đạt (${average.toFixed(1)}/10). Sửa các lỗi sau; lỗi ghi "không sửa được trong product.json" thì bỏ qua:\n${fixes.join("\n")}`;
  enqueue(row.productId, row.id, "ai", [{ step: "revise", payload: { file, variantId: json.id, request } }]);
  enqueue(row.productId, row.id, "cpu", [
    { step: "voice", payload: { file } },
    { step: "check", payload: { file, qc: String(round + 1) } },
  ]);
}

async function revise(ctx: JobContext) {
  const { file = "", request = "", variantId = "" } = ctx.job.payload;
  const rel = relFromStudio(file);
  const folder = path.dirname(rel);
  const row = ctx.job.runId === null ? undefined : loadRun(ctx);
  const answer = await askClaude({
    onSession: (id) => setSession(ctx.job.productId, id),
    prompt: fillPrompt("revise.md", { variantId, request, file: rel, folder, inputDir: row?.settings.inputDir ?? "(không rõ)", runDir: row ? runDir(row.id) : "(không có)" }),
    tools: ["Read", "Glob", "Grep", "Edit", "Write", "Bash"],
    // Anything beyond these goes to the user as a permission ask.
    allowed: ["Read", "Glob", "Grep", `Edit(/${folder}/**)`, `Write(/${folder}/**)`, ...["ffmpeg", "ffprobe", "ls", "cat", "head", "tail", "grep", "wc"].map((c) => `Bash(${c}:*)`)],
    addDirs: row ? [row.settings.inputDir, runDir(row.id)] : [],
    resume: getSession(ctx.job.productId),
    signal: ctx.signal,
    onLine: ctx.log,
    ask: ctx.ask,
  });
  ctx.log(answer.text);
}

// argv keeps product names out of AppleScript quoting; a missing notification is not worth failing a render for.
const notify = (title: string, message: string) =>
  run("osascript", ["-e", "on run argv", "-e", "display notification (item 2 of argv) with title (item 1 of argv)", "-e", "end run", title, message]).catch(() => undefined);

async function render(ctx: JobContext) {
  const file = productFile(ctx);
  const name = db.select().from(schema.products).where(eq(schema.products.id, ctx.job.productId)).get()?.name ?? ctx.job.productId;
  try {
    await studioScript("render", [relFromStudio(file)], {
      signal: ctx.signal,
      onLine(line) {
        ctx.log(line);
        const match = /Rendered (\d+)\/(\d+)|\((\d+)\/(\d+)\)/.exec(line) ?? /(\d+)\/(\d+)/.exec(line);
        const [done, total] = (match?.slice(1).filter(Boolean) ?? []).map(Number);
        if (done !== undefined && total) ctx.progress(Math.min(99, Math.round((done / total) * 100)), `${done}/${total} frame`);
      },
    });
  } catch (err) {
    if (!ctx.signal.aborted) void notify("Render lỗi", name);
    throw err;
  }
  if (ctx.job.runId !== null) updateRun(ctx.job.runId, { stage: "done" });
  void notify("Render xong", name);
  await markRendered(ctx.job.productId).catch((err: unknown) => ctx.log(`Không ghi được trạng thái lên sheet: ${err instanceof Error ? err.message : String(err)}`));
}

async function drive(ctx: JobContext) {
  const { itemId, folderId } = await driveUpload(ctx);
  await markUploaded(itemId, folderId)
    .then((written) => written && ctx.log("Đã điền link thư mục vào Final Video link 1 trên sheet"))
    .catch((err: unknown) => ctx.log(`Không ghi được link lên sheet: ${err instanceof Error ? err.message : String(err)}`));
}

const STEPS: Record<string, (ctx: JobContext) => Promise<void>> = {
  ...CAROUSEL_STEPS,
  ...BUYERS_STEPS_RUN,
  "radar-scan": radarScan,
  "radar-score": radarScore,
  inspect,
  transcribe,
  analyze,
  samples,
  enhance,
  brighten,
  "write-json": writeJson,
  matte,
  voice,
  music,
  check,
  draft,
  qc,
  revise,
  render,
  drive,
  "sheet-download": sheetDownload,
  "drive-input": driveInput,
};

export async function runStep(ctx: JobContext) {
  const step = STEPS[ctx.job.step];
  if (!step) throw new Error(`Unknown step ${ctx.job.step}`);
  await step(ctx);
}

/** Makes the product folder and its first run; the caller checks the id is free and starts the work. */
export function createRun(settings: Settings) {
  fs.mkdirSync(productDir(settings.id), { recursive: true });
  db.insert(schema.products)
    .values({ id: settings.id, shopeeUrl: settings.shopeeUrl ?? null })
    .onConflictDoUpdate({ target: schema.products.id, set: { shopeeUrl: settings.shopeeUrl ?? null } })
    .run();
  return db.insert(schema.runs).values({ productId: settings.id, variantId: settings.id, stage: "analyzing", settings, createdAt: Date.now() }).returning().get();
}

export const startAnalysis = (productId: string, runId: number) =>
  enqueue(productId, runId, "ai", [{ step: "inspect" }, { step: "transcribe" }, { step: "analyze" }, { step: "samples" }]);

/** Same run and inputs; analyze reads the last result next to the user's feedback, samples follow the new hooks. */
export function startReanalysis(run: Run, feedback: string) {
  const dir = runDir(run.id);
  const output = path.join(dir, "analysis.json");
  if (fs.existsSync(output)) fs.renameSync(output, path.join(dir, PREVIOUS_ANALYSIS));
  updateRun(run.id, { stage: "analyzing", analysis: null, voices: [], music: null });
  enqueue(run.productId, run.id, "ai", [{ step: "analyze", payload: { feedback } }, { step: "samples" }]);
}

/** `fast` reuses the source run's frames and transcripts, so only Claude and the voice samples run again. */
export function startVariant(source: Run, variantId: string, mode: VariantRequest["mode"], direction?: string) {
  const fast = mode === "fast" && !!source.inputs && fs.existsSync(path.join(runDir(source.id), "sheets"));
  const row = db
    .insert(schema.runs)
    .values({
      productId: source.productId,
      variantId,
      stage: "analyzing",
      settings: { ...source.settings, direction: direction?.trim() || undefined },
      inputs: fast ? source.inputs : null,
      createdAt: Date.now(),
    })
    .returning()
    .get();
  if (!fast) {
    startAnalysis(source.productId, row.id);
    return row;
  }
  for (const sub of ["sheets", "transcripts"]) {
    const from = path.join(runDir(source.id), sub);
    if (fs.existsSync(from)) fs.cpSync(from, path.join(runDir(row.id), sub), { recursive: true });
  }
  enqueue(source.productId, row.id, "ai", [{ step: "analyze" }, { step: "samples" }]);
  return row;
}

export function startProduction(productId: string, runId: number, selection: Selection) {
  selectionSchema.parse(selection);
  enqueue(productId, runId, "cpu", [
    { step: "enhance" },
    { step: "brighten" },
    { step: "write-json" },
    { step: "matte" },
    { step: "voice" },
    { step: "music" },
    { step: "check", payload: { qc: "0" } },
  ]);
}
