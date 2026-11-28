import fs from "node:fs";
import path from "node:path";
import type { Run, VoiceOption } from "../shared/contract.ts";
import { config, runDir } from "./config.ts";
import { run } from "./exec.ts";
import { slugify } from "./studio.ts";

// Sampled for every run; everything else in the catalog is sampled only when picked from the list.
export const DEFAULT_VOICES: VoiceOption[] = [
  { provider: "kokoro", name: "hung_thinh", label: "Hưng Thịnh (nam trẻ, Kokoro)" },
  { provider: "kokoro", name: "manh_dung", label: "Mạnh Dũng (nam trẻ, Kokoro)" },
  { provider: "kokoro", name: "thanh_dat", label: "Thành Đạt (nam trẻ, Kokoro)" },
  { provider: "kokoro", name: "duc_duy", label: "Đức Duy (nam trẻ, Kokoro)" },
  { provider: "kokoro", name: "phat_tai", label: "Phát Tài (nam trẻ, Kokoro)" },
  { provider: "vieneu", name: "Adam bựa", label: "Adam (nam, hài hước)" },
  { provider: "vieneu", name: "Hải Đăng", label: "Hải Đăng (nam)" },
];

// The voicepacks shipped with contextboxai/Kokoro-Vietnamese; the model card gives no gender, so neither do we.
const KOKORO: [id: string, label: string][] = [
  ["tuan_ngoc", "Tuấn Ngọc"],
  ["duc_an", "Đức An"],
  ["storyvert", "Storyvert"],
  ["diem_trinh", "Diễm Trinh"],
  ["mai_linh", "Mai Linh"],
  ["mai_loan", "Mai Loan"],
  ["my_yen", "Mỹ Yến"],
  ["ngoc_huyen", "Ngọc Huyền"],
  ["thuc_trinh", "Thục Trinh"],
];

const EDGE: VoiceOption[] = [
  { provider: "edge", name: "vi-VN-NamMinhNeural", rate: "+10%", label: "Nam Minh (nam, Edge)" },
  { provider: "edge", name: "vi-VN-HoaiMyNeural", rate: "+10%", label: "Hoài My (nữ, Edge)" },
];

type VieneuPreset = { description: string };

// Read from the installed package so the list follows whatever VieNeu version the studio pins.
function vieneuPresets(): VoiceOption[] {
  const lib = path.join(config.studioDir, ".venv", "lib");
  const python = fs.readdirSync(lib).find((d) => d.startsWith("python"));
  if (!python) return [];
  const file = path.join(lib, python, "site-packages", "vieneu", "assets", "voices_v3_turbo.json");
  const { presets } = JSON.parse(fs.readFileSync(file, "utf-8")) as { presets: Record<string, VieneuPreset> };
  return Object.entries(presets).map(([name, p]) => ({ provider: "vieneu", name, label: `${name} (${p.description})` }));
}

export function voiceCatalog(): VoiceOption[] {
  const custom = fs
    .readdirSync(path.join(config.studioDir, "voices"))
    .filter((f) => f.endsWith(".wav"))
    .map((f): VoiceOption => ({ provider: "vieneu", name: path.parse(f).name, label: `${path.parse(f).name} (giọng của bạn)` }));
  const all = [
    ...DEFAULT_VOICES,
    ...KOKORO.map(([name, label]): VoiceOption => ({ provider: "kokoro", name, label: `${label} (Kokoro)` })),
    ...vieneuPresets(),
    ...EDGE,
    ...custom,
  ];
  return all.filter((v, i) => all.findIndex((o) => o.provider === v.provider && o.name === v.name) === i);
}

export function sampleText(row: Pick<Run, "analysis">) {
  const hook = row.analysis?.hooks.find((h) => h.recommended) ?? row.analysis?.hooks[0];
  if (!hook) throw new Error("Chưa có kết quả phân tích");
  return (hook.openings.find((o) => o.kind === "footage")?.scene.voice as string | undefined) ?? hook.line;
}

/** Writes the sample into the run's samples folder and returns its path. */
export async function synthesizeSample(runId: number, voice: VoiceOption, text: string, signal?: AbortSignal) {
  const dir = path.join(runDir(runId), "samples");
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `${slugify(`${voice.provider}-${voice.name}`)}.${voice.provider === "edge" ? "mp3" : "wav"}`);
  const input =
    voice.provider === "edge" ? { text, voice: voice.name, rate: voice.rate, out } : { voice: voice.name, items: [{ text, out }] };
  await run(path.join(config.studioDir, ".venv", "bin", "python"), [path.join("scripts", `${voice.provider}_worker.py`)], {
    cwd: config.studioDir,
    input: JSON.stringify(input),
    signal,
  });
  return out;
}
