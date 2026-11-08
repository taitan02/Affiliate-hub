import { eq } from "drizzle-orm";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { musicAnswerSchema, type MusicSuggestions, type Track } from "../shared/contract.ts";
import { askClaude } from "./claude.ts";
import { config } from "./config.ts";
import { db, schema } from "./db/index.ts";

const { runs, tracks } = schema;
const MODEL = "haiku";

export function listTracks(): Track[] {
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
  const analysis = db.select().from(runs).where(eq(runs.id, runId)).get()?.analysis;
  if (!analysis) throw new Error("Lần chạy này chưa có kết quả phân tích");
  const library = listTracks();
  if (library.length === 0) throw new Error("Thư viện nhạc trống");

  const jsonSchema: Record<string, unknown> = { ...z.toJSONSchema(musicAnswerSchema) };
  delete jsonSchema.$schema;
  const prompt = fs
    .readFileSync(path.join(config.root, "prompts", "music.md"), "utf-8")
    .replace("{{product}}", () => `${analysis.product.name} (${analysis.product.brand}). ${analysis.product.facts.join("; ")}`)
    .replace("{{hooks}}", () => analysis.hooks.map((h) => `- ${h.angle}: "${h.line}"`).join("\n"))
    .replace("{{tracks}}", () => library.map((t, i) => `${i + 1}. ${t.title}`).join("\n"));
  const answer = await askClaude({ prompt, tools: [], model: MODEL, jsonSchema });
  const { picks, keywords } = musicAnswerSchema.parse(answer.structured);

  const seen = new Set<string>();
  const result: MusicSuggestions = {
    picks: picks.flatMap(({ track, reason }) => {
      const file = library[track - 1]?.file;
      if (!file || seen.has(file)) return [];
      seen.add(file);
      return [{ file, reason }];
    }),
    keywords,
    ranked: library.map((t) => t.file),
  };
  db.update(runs).set({ music: result }).where(eq(runs.id, runId)).run();
  return result;
}
