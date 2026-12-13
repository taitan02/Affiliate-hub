// Storyboard of a rendered draft: one frame per beat, taken once its layers have come in, and a note per scene of
// what moves on screen. The user approves the motion and graphics from it without scrubbing the whole video.
import fs from "node:fs";
import path from "node:path";
import type { RawSpec } from "./buyers-pipeline.ts";
import { config } from "./config.ts";
import { run } from "./exec.ts";

type Obj = Record<string, unknown>;
type When = number | [number, number];

// The kit's scene timing (src/BuyersAd/kit/BuyersKit.tsx): a short lead before the voice and a short tail after it.
const FPS = 30;
const LEAD = 5;
const TAIL = 3;

export type Shot = { sec: number; label: string };

const MOVES: Record<string, string> = { push: "zoom chậm vào", pull: "zoom chậm ra", panLeft: "lia sang trái", panRight: "lia sang phải", still: "đứng yên" };
const ENTERS: Record<string, string> = { cut: "cắt thẳng", iris: "mở tròn", wipe: "quét ngang", push: "đẩy cảnh", rise: "trồi lên" };

const count = (v: unknown) => (Array.isArray(v) ? v.length : 0);
const mm = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

/** What one beat shows and how it moves, in a few words. */
function describe(b: Obj): string {
  const hot = (q: unknown) => ((q as Obj | undefined)?.hotAt !== undefined ? "tô từ khóa đúng lúc đọc" : "tô từ khóa");
  switch (b.layout) {
    case "media": {
      const clip = b.clip as Obj;
      const qs = count(b.quotes);
      const fx = [
        b.enter === "flash" ? "vào bằng chớp trắng" : b.enter === "whip" ? "lia nhanh vào" : "",
        count(clip.ramp) ? "tua nhanh/chậm" : "",
        clip.freeze ? `đứng hình${(clip.freeze as Obj).label ? ` "${(clip.freeze as Obj).label}"` : ""}` : "",
        clip.mark ? ((clip.mark as Obj).zoom === false ? "khoanh vùng" : "khoanh vùng rồi cận cảnh") : "",
        clip.shakeAt !== undefined ? "rung khi nêu lỗi" : "",
      ].filter(Boolean);
      return `${b.style === "review" ? "khung review có video" : "footage review"} (${MOVES[String(clip.move ?? "push")]}${fx.length ? `, ${fx.join(", ")}` : ""})${qs ? ` + ${qs} quote card, ${hot((b.quotes as Obj[])[0])}` : ""}`;
    }
    case "split": {
      const sides = (b.sides as Obj[] | undefined) ?? [];
      return `chia đôi màn hình: ${sides.map((x) => x.label).join(" | ")}, mỗi bên một clip`;
    }
    case "press": {
      const mark = b.mark as Obj | undefined;
      const image = b.image as Obj;
      return `ảnh review ${mark?.zoom ? "khoanh vùng rồi cận cảnh" : mark ? `khoanh vùng, ${MOVES[String(image.move ?? "push")]}` : MOVES[String(image.move ?? "push")]} + mẩu trích, ${hot(b.clipping)}`;
    }
    case "seen":
      return `ảnh review (${MOVES[String((b.image as Obj).move ?? "push")]}) + ${count(b.quotes)} quote card`;
    case "wall":
      return `${count(b.quotes)} câu trích xếp chồng theo nhịp, ${hot((b.quotes as Obj[])[0])}`;
    case "type":
      return "chữ lớn đập vào màn hình";
    case "share":
      return "phần trăm đếm lên + chấm từng review";
    case "icons":
      return `lưới icon sáng dần đến ${b.count}/${b.total}`;
    case "compare":
      return `${count(b.bars)} thanh đối chiếu vẽ ra theo nhịp, số đếm lên`;
    case "diverge":
      return `thanh phân kỳ chê ← → khen, ${count(b.rows)} hàng`;
    case "rank":
      return `${count(b.items)} thanh xếp hạng vẽ ra theo nhịp`;
    case "sample":
      return "thanh mẫu: shop có → đã đọc";
    case "funnel":
      return `phễu ${count(b.steps)} tầng: toàn shop → mẫu`;
    case "matrix":
      return `bản đồ khen/chê ${count(b.rows)} chủ đề, ô tròn theo tỉ lệ`;
    case "scorecard":
      return `bảng chấm ${count(b.rows)} dòng, đóng dấu từng dòng`;
    case "spec":
      return `${count(b.stats)} con số lớn đếm lên`;
    default:
      return String(b.layout);
  }
}

/** One note per scene; the shots are taken from the voiced spec's own phrase times. */
export function storyboard(spec: RawSpec): { shots: Shot[]; notes: string } {
  const shots: Shot[] = [];
  const lines: string[] = ["# Storyboard", ""];
  let sceneStart = 0;
  for (const [n, scene] of (spec.scenes as unknown as Obj[]).entries()) {
    const phrases = scene.phrases as { start?: number }[];
    const voiceSec = Number(scene.voiceSec ?? 0);
    const frames = LEAD + Math.ceil(voiceSec * FPS) + TAIL;
    const at = (w: When) => sceneStart + (LEAD + (Array.isArray(w) ? (phrases[w[0]]?.start ?? 0) * FPS + w[1] : (phrases[w]?.start ?? 0) * FPS)) / FPS;
    const end = sceneStart + frames / FPS;
    const data = scene.data as Obj;
    const id = String(scene.id);
    const tag = `${String(n + 1).padStart(2, "0")} ${id}`;
    const parts: string[] = [];

    if (scene.kind === "feature") {
      const beats = (data.beats as Obj[]) ?? [];
      const starts = beats.map((b, i) => (i === 0 ? sceneStart + LEAD / FPS : at(b.at as When)));
      for (const [i, b] of beats.entries()) {
        const until = starts[i + 1] ?? end;
        // Once most layers are in, but before the next beat takes over.
        shots.push({ sec: Math.min(until - 0.25, starts[i]! + Math.min(2.6, (until - starts[i]!) * 0.8)), label: `${tag} · ${b.layout}` });
        parts.push(`  ${i + 1}. ${mm(starts[i]!)} ${describe(b)}`);
      }
      if (data.slide) parts.push("  - beat trượt ngang sang nhau");
    } else {
      shots.push({ sec: sceneStart + (end - sceneStart) * 0.65, label: `${tag} · ${scene.kind}` });
      const what: Record<string, string> = {
        hook: "clip review mở đầu, tiêu đề rồi lật câu thứ hai",
        product: `${count(data.photos)} ảnh shop chuyển nhau (zoom chậm)${data.colors ? ", dải màu đang bán" : ""}${count(data.facts) ? `, ${count(data.facts)} thông số SHOP GHI` : ""}`,
        score: `điểm và số đánh giá đếm lên, phân bổ sao dạng ${data.chart === "donut" ? "vòng" : data.chart === "stack" ? "thanh 100%" : "các thanh theo sao"}, rồi tập trung nhóm 1–3★`,
        brand: "giới thiệu kênh và series",
        who: `thẻ "Hợp nếu"${data.reconsider ? ` rồi "Cân nhắc nếu" (${count((data.reconsider as Obj).items)} ý)` : ""}`,
        verdict: "câu hỏi hai lựa chọn + CTA giỏ hàng",
      };
      parts.push(`  - ${what[String(scene.kind)] ?? String(scene.kind)}`);
    }
    const sticker = data.sticker as Obj | undefined;
    const sceneSticker = (scene as { sticker?: Obj }).sticker;
    if (sceneSticker || sticker) parts.push(`  - sticker ${String((sceneSticker ?? sticker)!.emoji)}`);
    const sfx = new Map<string, number>();
    for (const x of (scene.sfx as { file: string; at: unknown[] }[] | undefined) ?? []) {
      const name = x.file.replace(/^.*\//, "").replace(/\.\w+$/, "");
      sfx.set(name, (sfx.get(name) ?? 0) + x.at.length);
    }
    if (sfx.size) parts.push(`  - SFX: ${[...sfx].map(([name, n]) => `${name}×${n}`).join(", ")}`);
    lines.push(`- **${tag}** (${mm(sceneStart)}–${mm(end)}, vào cảnh: ${ENTERS[String(scene.enter ?? "cut")] ?? String(scene.enter)})`, ...parts);
    sceneStart = end;
  }
  return { shots, notes: `${lines.join("\n")}\n` };
}

/** One frame per beat tiled with its label into storyboard.jpg (tools/storyboard.py), and storyboard.md saying what moves in each scene. */
export async function renderStoryboard(out: string, video: string, spec: RawSpec, signal: AbortSignal) {
  const { shots, notes } = storyboard(spec);
  fs.writeFileSync(path.join(out, "storyboard.md"), notes);
  const tmp = path.join(out, "board");
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp);
  const frames: { file: string; label: string }[] = [];
  for (const [i, s] of shots.entries()) {
    const file = path.join(tmp, `f-${String(i).padStart(3, "0")}.jpg`);
    await run("ffmpeg", ["-v", "error", "-y", "-ss", Math.max(0, s.sec).toFixed(2), "-i", video, "-frames:v", "1", "-vf", "scale=270:-2", file], { signal });
    frames.push({ file, label: s.label });
  }
  // The studio's venv has Pillow (it cuts out product photos); this ffmpeg build has no text filter.
  await run(path.join(config.studioDir, ".venv", "bin", "python"), [path.join(config.root, "tools", "storyboard.py")], {
    input: JSON.stringify({ frames, out: path.join(out, "storyboard.jpg"), cols: 6 }),
    signal,
  });
  fs.rmSync(tmp, { recursive: true, force: true });
}
