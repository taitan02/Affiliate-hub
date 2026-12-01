import { z } from "zod";

// Verbatim copy of product-ad-studio src/BuyersAd/kit/schema.ts: what a data-driven buyers.json ("kit") may contain.
// Change it there first, then copy; the studio's renderer is what the shape has to satisfy.

// A moment in a scene: phrase k starts (k), or that plus d frames ([k, d]). The schema is built per scene so an
// index past the scene's phrases fails validation instead of crashing halfway through a render.
export type When = number | [number, number];

const asset = (dir: string) => z.string().regex(new RegExp(`^${dir}/[^/]+\\.[a-z0-9]+$`), `phải là ${dir}/<file>`);
const img = asset("img");
const clip = asset("clip");
const sfx = asset("sfx");
const xy = z.tuple([z.number(), z.number()]);
const box = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const text = z.string().trim().min(1);

const phrase = z.object({
  say: text,
  show: text.optional(),
  pause: z.number().min(0),
  tempo: z.number().positive().optional(),
  punch: z.string().optional(),
  start: z.number().min(0),
  end: z.number().min(0),
});

const shop = z.object({
  name: text,
  short: text.optional(),
  ratings: z.number().int().min(0),
  read: z.number().int().min(0),
  // Star counts the listing shows, 5★ first.
  stars: z.tuple([z.number().int(), z.number().int(), z.number().int(), z.number().int(), z.number().int()]),
  price: z.number().positive().optional(),
});

export const ENTERS = ["cut", "iris", "wipe", "push", "rise"] as const;

function kinds(n: number) {
  const k = z.number().int().min(0).max(n - 1);
  const when = z.union([k, z.tuple([k, z.number().int()])]);

  // Kinetic text highlights whole space-separated tokens, so a hot word must be one of them.
  const line = z
    .object({ text, hot: z.array(z.string()).default([]), at: when })
    .refine((l) => l.hot.every((h) => l.text.split(" ").includes(h)), { message: "từ hot phải là một từ nguyên trong text" });
  const quote = z.object({ text, stars: z.number().int().min(1).max(5), meta: text, at: when, size: z.number().positive().optional() });
  const picture = z.object({ src: img, position: z.string().optional(), source: text.optional() });
  const cutout = z.object({
    src: img,
    // The PNG's own pixel size; check compares it with the file.
    size: xy,
    x: z.number(),
    y: z.number(),
    h: z.number().positive(),
    tilt: z.number().default(0),
    at: when,
    sweep: when.optional(),
  });

  const diagram = z.discriminatedUnion("type", [
    z.object({
      type: z.literal("toggles"),
      at: when,
      heading: text.optional(),
      items: z.array(z.object({ label: text, rec: z.boolean().default(false), off: when.optional() })).min(1).max(3),
    }),
    // One narrow beam from a small source, against the dashed spread a bigger one gives (`wide` labels it).
    z.object({ type: z.literal("spread"), at: when, icon: z.enum(["fan", "dot"]).default("fan"), wide: text }),
  ]);

  const tag = text;
  const alt = z.object({ at: when, label: text, title: text });

  const beat = z.discriminatedUnion("layout", [
    z.object({
      layout: z.literal("media"),
      at: when,
      title: line,
      clip: z.object({ src: clip, rate: z.number().positive().default(1), dimAt: when.optional(), source: text.optional() }),
      quotes: z.array(quote).max(2).default([]),
    }),
    z.object({ layout: z.literal("diagram"), at: when, title: line, diagram, quotes: z.array(quote).max(2).default([]) }),
    z.object({ layout: z.literal("claim"), at: when, title: line, quote, diagram, source: z.object({ text, at: when }).optional() }),
    z.object({
      layout: z.literal("fit"),
      at: when,
      fit: z.object({ label: text.default("✓ HỢP"), title: text, sub: text.optional(), image: picture }),
      alt: alt.extend({ quote: quote.omit({ at: true, size: true }).optional() }).optional(),
    }),
    z.object({
      layout: z.literal("spec"),
      at: when,
      tag: tag.default("HÃNG GHI"),
      stats: z.array(z.object({ value: text, unit: text.optional(), label: text, at: when })).min(1).max(3),
      product: cutout.optional(),
      source: text.optional(),
    }),
    z.object({ layout: z.literal("seen"), at: when, tag: tag.default("NGƯỜI MUA THẤY"), image: picture, quotes: z.array(quote).min(1).max(2) }),
    z.object({
      layout: z.literal("fitList"),
      at: when,
      tag: tag.default("HỢP VỚI AI"),
      image: picture,
      checks: z.array(text).min(1).max(3),
      quote: quote.optional(),
      alt: alt.optional(),
    }),
    // Visual journalism: a real photo with its source, a box drawn on what the review is about, and the review as a
    // clipping whose `hot` words get a highlighter once they have landed. `mark.box` is x, y, w, h as 0–1 of the photo.
    z.object({
      layout: z.literal("press"),
      at: when,
      image: picture.extend({ source: text }),
      mark: z.object({ box, at: when, label: text.optional() }).optional(),
      clipping: z
        .object({ text, hot: z.array(z.string()).min(1), stars: z.number().int().min(1).max(5), meta: text, at: when })
        .refine((c) => c.hot.every((h) => c.text.split(" ").includes(h)), { message: "từ hot phải là một từ nguyên trong text" }),
    }),
    // Words as the picture: big lines that land from alternating sides, the hot word set in a solid block.
    // At most one per video (parseSpec), as its loudest moment.
    z.object({ layout: z.literal("type"), at: when, lines: z.array(line).min(1).max(3) }),
    // A screen (app, product page) in a device frame; each step moves the camera so `point` (0–1 of the content) is
    // centred at `zoom`, then taps it. Content wider than the frame is fitted to its width and may run below it.
    z.object({
      layout: z.literal("screen"),
      at: when,
      title: line.optional(),
      content: z.object({ src: z.union([img, clip]), size: xy, rate: z.number().positive().default(1), source: text.optional() }),
      steps: z
        .array(z.object({ at: when, point: xy, zoom: z.number().min(1).max(3).default(1.8), tap: z.boolean().default(true), label: text.optional() }))
        .min(1)
        .max(4),
    }),
  ]);

  const tipVisual = z.discriminatedUnion("type", [
    // `count` slots of which the first `ok` are usable (e.g. 10 test photos without a memory card).
    z.object({
      type: z.literal("slots"),
      count: z.number().int().min(1).max(16),
      ok: z.number().int().min(0),
      icon: z.enum(["cable", "strap", "reader", "card"]).optional(),
      note: text.optional(),
    }),
    z.object({ type: z.literal("clip"), src: clip, rate: z.number().positive().default(1), tag: text.optional() }),
    z.object({ type: z.literal("checks"), items: z.array(text).min(1).max(3) }),
  ]);

  const scene = <K extends string, D extends z.ZodType>(kind: K, data: D) =>
    z.object({
      id: z.string().regex(/^[a-z][a-z0-9-]*$/),
      kind: z.literal(kind),
      chapter: text,
      tone: z.enum(["dark", "light"]),
      enter: z.enum(ENTERS).default("cut"),
      origin: xy.optional(),
      spot: xy.optional(),
      sfx: z.array(z.object({ file: sfx, at: z.array(when).min(1), volume: z.number().min(0).max(2).default(0.5) })).default([]),
      voiceFile: asset("voice"),
      voiceSec: z.number().positive(),
      phrases: z.array(phrase).min(1),
      data,
    });

  return z.discriminatedUnion("kind", [
    scene(
      "hook",
      z.object({
        // Played back to back: each runs from its `from` to the next clip's, the last one up to reveal.at.
        clips: z.array(z.object({ src: clip, rate: z.number().positive().default(1), from: when.optional(), zoom: z.boolean().default(false) })).min(1),
        title: z.array(line).min(1).max(2),
        source: text.optional(),
        // A viewfinder over the clip: each shot (frames after `at`) squeezes the frame, drops a print and plays `shutter`.
        camera: z.object({ at: when, clip, rate: z.number().positive().default(1), shots: z.array(z.number().int().min(0)).min(1), label: text, shutter: sfx.optional() }).optional(),
        reveal: z.object({
          at: when,
          title: line,
          diagram: diagram.optional(),
          doc: z.object({ text, label: text, at: when }).optional(),
          big: z.object({ text, at: when }).optional(),
          sticker: z.object({ emoji: z.string().min(1), at: when }).optional(),
        }),
      }),
    ),
    scene("brand", z.object({ countAt: when, lineAt: when, source: text.optional() })),
    scene(
      "anatomy",
      z.object({
        title: line,
        image: cutout.extend({ shadow: z.boolean().default(true), fade: xy.optional() }),
        // A dashed cut across the photo at image row `y`, labelled above and below.
        split: z.object({ y: z.number(), above: text, below: text, at: when }).optional(),
        // `point` is in the photo's own pixels, `label` on the 1080x1920 canvas.
        callouts: z.array(z.object({ point: xy, label: xy, at: when, title: text, sub: text.optional() })).max(4).default([]),
        inset: z.object({ clip, rate: z.number().positive().default(1), at: when, tag: text.optional(), source: text.optional(), box }).optional(),
      }),
    ),
    scene("score", z.object({ focusAt: when, source: text.optional() })),
    scene("feature", z.object({ slide: z.boolean().default(false), beats: z.array(beat).min(1) })),
    scene(
      "tips",
      z.object({ title: line, items: z.array(z.object({ at: when, title: text, sub: text, visual: tipVisual })).min(1).max(3) }),
    ),
    scene(
      "who",
      z.object({
        title: line,
        fit: z.object({ at: when, title: text, sub: text.optional(), image: picture }),
        // Relative bars only: prices themselves date a video (rule 14).
        prices: z.object({ at: when, heading: text, note: z.object({ text, at: when }).optional() }).optional(),
      }),
    ),
    scene(
      "verdict",
      z.object({
        lines: z.array(line).min(1).max(2),
        lineup: z.object({ images: z.array(img).min(1).max(5), size: xy }).optional(),
        ask: z.object({ text, at: when }),
        choices: z.tuple([z.object({ text, at: when }), z.object({ text, at: when })]),
        cta: z.object({ text, at: when }),
      }),
    ),
  ]);
}

const sceneShape = z.object({ id: z.string(), phrases: z.array(z.unknown()) }).loose();

const specBase = z.object({
  id: z.string().regex(/^buyers-[a-z0-9-]+$/),
  renderer: z.literal("kit"),
  assetRoot: z.string(),
  voiceName: z.string().optional(),
  voiceProvider: z.string().optional(),
  music: asset("music"),
  source: z.string().optional(),
  // Short product mark in the header, e.g. the model code.
  tag: text,
  shops: z.array(shop).min(1).max(4),
  mix: z.object({ hook: z.number().min(0), body: z.number().min(0) }).default({ hook: 0.08, body: 0.032 }),
  scenes: z.array(sceneShape).min(2),
});

export type Scene = z.output<ReturnType<typeof kinds>>;
export type SceneInput = z.input<ReturnType<typeof kinds>>;
export type Kind = Scene["kind"];
export type Shop = z.output<typeof shop>;
export type Spec = Omit<z.output<typeof specBase>, "scenes"> & { scenes: Scene[] };
export type SpecInput = Omit<z.input<typeof specBase>, "scenes"> & { scenes: SceneInput[] };

export class SpecError extends Error {}

export function parseSpec(raw: unknown): Spec {
  const base = specBase.safeParse(raw);
  if (!base.success) throw new SpecError(z.prettifyError(base.error));
  const scenes = base.data.scenes.map((s) => {
    const r = kinds(Math.max(1, s.phrases.length)).safeParse(s);
    if (!r.success) throw new SpecError(`Cảnh "${s.id}":\n${z.prettifyError(r.error)}`);
    return r.data;
  });
  const problems: string[] = [];
  const ids = scenes.map((s) => s.id);
  if (new Set(ids).size !== ids.length) problems.push("id cảnh bị trùng");
  if (scenes.at(0)?.kind !== "hook") problems.push("cảnh đầu phải là hook");
  if (scenes.at(-1)?.kind !== "verdict") problems.push("cảnh cuối phải là verdict (kết bằng câu hỏi)");
  const typeBeats = scenes.flatMap((s) => (s.kind === "feature" ? s.data.beats.filter((b) => b.layout === "type") : []));
  if (typeBeats.length > 1) problems.push(`beat "type" chỉ dùng một lần mỗi video, đang có ${typeBeats.length}`);
  if (scenes.some((s) => s.kind === "who" && s.data.prices) && base.data.shops.some((s) => s.price === undefined))
    problems.push("who.prices cần giá của mọi shop");
  if (problems.length) throw new SpecError(problems.join("; "));
  return { ...base.data, scenes };
}
