import { eq } from "drizzle-orm";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { contentIdBlocks, discoverAnswerSchema, musicAnswerSchema, type Analysis, type DiscoveredTrack, type MusicSuggestions, type PixabayTrack, type Track, type TrackPage } from "../shared/contract.ts";
import { askClaude } from "./claude.ts";
import { config } from "./config.ts";
import { variantsUsed } from "./studio.ts";
import { db, schema } from "./db/index.ts";

const { runs, tracks } = schema;
const MODEL = "haiku";
const DISCOVER_LIMIT = 8;

function fillPrompt(name: string, analysis: Analysis, vars: Record<string, string>) {
  let text = fs
    .readFileSync(path.join(config.root, "prompts", name), "utf-8")
    .replace("{{product}}", () => `${analysis.product.name} (${analysis.product.brand}). ${analysis.product.facts.join("; ")}`)
    .replace("{{hooks}}", () => analysis.hooks.map((h) => `- ${h.angle}: "${h.line}"`).join("\n"));
  for (const [key, value] of Object.entries(vars)) text = text.replace(`{{${key}}}`, () => value);
  return text;
}

function jsonSchemaOf(schema: z.ZodType) {
  const json: Record<string, unknown> = { ...z.toJSONSchema(schema) };
  delete json.$schema;
  return json;
}

export function listTracks(): Track[] {
  const saved = new Map(db.select().from(tracks).all().map((t) => [t.file, t]));
  const library = fs
    .readdirSync(config.musicDir)
    .filter((f) => /\.(mp3|wav|m4a)$/i.test(f))
    .map((f): Track => {
      const file = path.join(config.musicDir, f);
      const row = saved.get(file);
      return { file, title: row?.title ?? path.parse(f).name, source: "library", sourceUrl: row?.sourceUrl ?? null, contentId: row?.contentId ?? null };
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
      fromProducts.push({ file: path.join(dir, f), title: name, source: "product", sourceUrl: null, contentId: null });
    }
  }
  return [...library, ...fromProducts];
}

// One Claude call per run at a time: the page may ask again (remount, StrictMode) while the first answer is coming.
const pending = new Map<number, Promise<MusicSuggestions>>();

export function suggestMusic(runId: number) {
  const inFlight = pending.get(runId);
  if (inFlight) return inFlight;
  const job = rank(runId).finally(() => pending.delete(runId));
  pending.set(runId, job);
  return job;
}

// Claude only sees track titles, so it ranks by what a name promises.
async function rank(runId: number): Promise<MusicSuggestions> {
  const row = db.select().from(runs).where(eq(runs.id, runId)).get();
  const analysis = row?.analysis;
  if (!row || !analysis) throw new Error("Lần chạy này chưa có kết quả phân tích");
  const library = listTracks();
  if (library.length === 0) throw new Error("Thư viện nhạc trống");
  // Earlier variants' tracks stay out of the list so a new variant sounds different; they still count as ranked.
  // Studio-made variants only name the cut file, so tracks match by name.
  const used = new Set(variantsUsed(row.productId, row.id).flatMap((u) => (u.track ? [path.parse(u.track).name] : [])));
  // A registered track gets the video claimed, and blocked outright on Shorts over a minute.
  const blockContentId = contentIdBlocks(analysis);
  const candidates = library.filter((t) => !used.has(path.parse(t.file).name) && !(blockContentId && t.contentId));
  if (candidates.length === 0) throw new Error(blockContentId ? "Không còn bài nào chưa dùng ở các biến thể trước và không có Content ID" : "Không còn bài nào chưa dùng ở các biến thể trước");

  const prompt = fillPrompt("music.md", analysis, { tracks: candidates.map((t, i) => `${i + 1}. ${t.title}`).join("\n") });
  const answer = await askClaude({ prompt, tools: [], model: MODEL, jsonSchema: jsonSchemaOf(musicAnswerSchema) });
  const { picks, keywords } = musicAnswerSchema.parse(answer.structured);

  const seen = new Set<string>();
  const discovered = row.music?.discovered;
  const result: MusicSuggestions = {
    picks: picks.flatMap(({ track, reason }) => {
      const file = candidates[track - 1]?.file;
      if (!file || seen.has(file)) return [];
      seen.add(file);
      return [{ file, reason }];
    }),
    keywords,
    ranked: library.map((t) => t.file),
    ...(discovered && { discovered }),
  };
  db.update(runs).set({ music: result }).where(eq(runs.id, runId)).run();
  return result;
}

const pageKey = (url: string) => url.replace(/[?#].*$/, "").replace(/\/$/, "");
const clock = (seconds: number | null) => (seconds === null ? "?" : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`);

// Claude ranks rows the extension read off Pixabay search pages; tracks already in the library or found before are skipped.
export async function discoverMusic(runId: number, results: { keyword: string; tracks: PixabayTrack[] }[]): Promise<MusicSuggestions> {
  const row = db.select().from(runs).where(eq(runs.id, runId)).get();
  if (!row?.analysis) throw new Error("Lần chạy này chưa có kết quả phân tích");
  // An empty library never gets library suggestions, so the first search may start the record.
  const base: MusicSuggestions = row.music ?? { picks: [], keywords: [], ranked: [] };
  const known = new Set([
    ...db.select().from(tracks).all().flatMap((t) => (t.sourceUrl ? [pageKey(t.sourceUrl)] : [])),
    ...(base.discovered ?? []).map((t) => pageKey(t.page)),
  ]);
  const candidates: (PixabayTrack & { keyword: string })[] = [];
  for (const { keyword, tracks: found } of results) {
    for (const t of found) {
      if (known.has(pageKey(t.page))) continue;
      known.add(pageKey(t.page));
      candidates.push({ ...t, keyword });
    }
  }
  if (candidates.length === 0) throw new Error("Không có bài nào mới so với thư viện và các lần tìm trước");

  const list = candidates
    .map((t, i) => `${i + 1}. ${t.title}, ${t.artist}, ${clock(t.duration)}, ${t.genre.join("/") || "?"}, ${t.tags.join(", ") || "-"}`)
    .join("\n");
  const prompt = fillPrompt("music-discover.md", row.analysis, { tracks: list, limit: String(DISCOVER_LIMIT) });
  const answer = await askClaude({ prompt, tools: [], model: MODEL, jsonSchema: jsonSchemaOf(discoverAnswerSchema) });
  const seen = new Set<number>();
  const picked: DiscoveredTrack[] = discoverAnswerSchema.parse(answer.structured).picks.flatMap(({ track, reason }) => {
    const t = candidates[track - 1];
    if (!t || seen.has(track)) return [];
    seen.add(track);
    return [{ ...t, reason, mp3: null }];
  });
  if (picked.length === 0) throw new Error("Claude không thấy bài nào hợp trong kết quả tìm");

  const music: MusicSuggestions = { ...base, discovered: [...(base.discovered ?? []), ...picked.slice(0, DISCOVER_LIMIT)] };
  db.update(runs).set({ music }).where(eq(runs.id, runId)).run();
  return music;
}

export function setDiscoveredMp3(runId: number, links: TrackPage[]) {
  const row = db.select().from(runs).where(eq(runs.id, runId)).get();
  if (!row?.music?.discovered) throw new Error("Lần chạy này chưa tìm nhạc trên Pixabay");
  const byPage = new Map(links.map((l) => [pageKey(l.page), l]));
  const music: MusicSuggestions = {
    ...row.music,
    discovered: row.music.discovered.map((t) => {
      const l = byPage.get(pageKey(t.page));
      return l ? { ...t, mp3: l.mp3, contentId: l.contentId } : t;
    }),
  };
  db.update(runs).set({ music }).where(eq(runs.id, runId)).run();
  return music;
}
