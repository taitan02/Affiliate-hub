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
  // When the counts were read (e.g. "9/12/2026"): shown next to every whole-listing number.
  asOf: text.optional(),
});

// Where a number comes from, shown as a coloured tag so a 98-review sample never passes for the whole listing:
// the listing's own counts, the sample read for the video, or a number still to be checked.
const scope = z.enum(["shop", "sample", "verify"]);
const count = z.number().int().min(0);
const ofCount = <T extends { count: number; total: number }>(x: T) => x.count <= x.total;
// Icons for the icon grid, drawn by the kit (no emoji font needed).
export const ICONS = ["flame", "battery", "lag", "like", "dislike", "chat"] as const;

export const ENTERS = ["cut", "iris", "wipe", "push", "rise"] as const;

function kinds(n: number) {
  const k = z.number().int().min(0).max(n - 1);
  const when = z.union([k, z.tuple([k, z.number().int()])]);

  // Kinetic text highlights whole space-separated tokens, so a hot word must be one of them.
  const line = z
    .object({ text, hot: z.array(z.string()).default([]), at: when })
    .refine((l) => l.hot.every((h) => l.text.split(" ").includes(h)), { message: "từ hot phải là một từ nguyên trong text" });
  // `ref` is the review's id, shown small so every quote can be traced back.
  // `hot` words get a highlighter at `hotAt` (the phrase where the voice says them), or just after the card lands.
  const quote = z.object({
    text,
    stars: z.number().int().min(1).max(5),
    meta: text,
    ref: text.optional(),
    at: when,
    size: z.number().positive().optional(),
    hot: z.array(z.string()).default([]),
    hotAt: when.optional(),
  });
  // Slow camera moves on real photos and footage: a push in, a pull out, a pan, or none.
  const move = z.enum(["push", "pull", "panLeft", "panRight", "still"]).default("push");
  const tone3 = z.enum(["bad", "good", "neutral"]).default("neutral");
  const picture = z.object({ src: img, position: z.string().optional(), source: text.optional(), move });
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

  // Review footage with effects that point at the evidence; none of them change what the buyer filmed.
  // `ramp`: from each `at` the clip plays at `rate` (fast through the unboxing, slow on the moment that matters).
  // `freeze`: the clip stops on a frame for `hold` seconds like a snapshot (white border, `label`, shutter sound).
  // `mark`: a box drawn on the footage (`box` is x, y, w, h as 0–1 of the source video) and, with `zoom`, a close-up on it;
  // pair it with a `freeze` at the same moment so the subject holds still. `size` is the source video's size (the app fills it).
  // `shakeAt`: a short shake on the phrase that names a fault.
  const footage = z.object({
    src: clip,
    size: xy.optional(),
    rate: z.number().positive().default(1),
    dimAt: when.optional(),
    source: text.optional(),
    move,
    ramp: z.array(z.object({ at: when, rate: z.number().min(0.25).max(4) })).max(4).default([]),
    freeze: z.object({ at: when, hold: z.number().min(0.4).max(2.5).default(1.2), label: text.optional() }).optional(),
    mark: z.object({ box, at: when, label: text.optional(), zoom: z.boolean().default(true) }).optional(),
    shakeAt: when.optional(),
  });

  const beat = z.discriminatedUnion("layout", [
    // `enter`: how the clip comes in (a cut, a white flash, or a fast whip from the side).
    // `style`: `frame` is the large rounded clip; `review` puts it in a review card headed by the first quote's stars and meta,
    // with that quote under the clip (needs at least one quote).
    z.object({
      layout: z.literal("media"),
      at: when,
      title: line,
      clip: footage,
      enter: z.enum(["cut", "flash", "whip"]).default("cut"),
      style: z.enum(["frame", "review"]).default("frame"),
      quotes: z.array(quote).max(2).default([]),
    }).refine((b) => b.style !== "review" || b.quotes.length > 0, { message: "style review cần ít nhất một câu trích" }),
    // Two clips side by side for a topic with two camps (praise left, complaint right): each side has a label chip,
    // the reviewer's stars and an optional short quote, and comes in at its own `at`.
    z.object({
      layout: z.literal("split"),
      at: when,
      title: line,
      sides: z
        .array(
          z.object({
            at: when,
            label: text,
            tone: z.enum(["good", "bad", "neutral"]).default("neutral"),
            stars: z.number().int().min(1).max(5),
            clip: footage.pick({ src: true, size: true, rate: true, move: true, source: true }),
            quote: quote.omit({ at: true, size: true }).optional(),
          }),
        )
        .length(2),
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
      // `zoom` moves the camera in onto the marked area once it is drawn: a close-up on what the review is about.
      mark: z.object({ box, at: when, label: text.optional(), zoom: z.boolean().default(false) }).optional(),
      clipping: z
        .object({ text, hot: z.array(z.string()).min(1), stars: z.number().int().min(1).max(5), meta: text, ref: text.optional(), at: when, hotAt: when.optional() })
        .refine((c) => c.hot.every((h) => c.text.split(" ").includes(h)), { message: "từ hot phải là một từ nguyên trong text" }),
    }),
    // One topic's share of a group in the sample: a big percent the kit works out from count/total (so the two can
    // never disagree), the raw count under it, and a dot per review that fills in. `group` names the reviews, e.g.
    // "review 1–3★".
    z.object({
      layout: z.literal("share"),
      at: when,
      scope: scope.default("sample"),
      title: line,
      count,
      total: z.number().int().positive(),
      group: text,
      tone: tone3,
      note: text.optional(),
    }).refine(ofCount, { message: "count phải ≤ total" }),
    // Two or three groups side by side (complaints vs praise, 1–3★ vs 4–5★), each bar with its own count/total.
    z.object({
      layout: z.literal("compare"),
      at: when,
      scope: scope.default("sample"),
      title: line,
      bars: z
        .array(z.object({ label: text, count, total: z.number().int().positive(), at: when, tone: tone3 }).refine(ofCount, { message: "count phải ≤ total" }))
        .min(2)
        .max(3),
      note: text.optional(),
    }),
    // Several topics in one group, longest bar first, all out of the same total. Topics overlap (one review can
    // raise several), which the note says.
    z.object({
      layout: z.literal("rank"),
      at: when,
      scope: scope.default("sample"),
      title: line,
      group: text,
      total: z.number().int().positive(),
      items: z.array(z.object({ label: text, count, at: when, tone: tone3 })).min(2).max(5),
      note: text.default("Một review có thể nhắc nhiều chủ đề"),
    }).refine((b) => b.items.every((i) => i.count <= b.total), { message: "count của mỗi chủ đề phải ≤ total" }),
    // From the whole listing to the sample: per star group, how many reviews the listing has and how many were read,
    // so a deep read of 1–3★ and a thin one of 4–5★ show as what they are.
    z.object({
      layout: z.literal("sample"),
      at: when,
      title: line.optional(),
      groups: z
        .array(z.object({ label: text, read: count, of: count, at: when }).refine((g) => g.read <= g.of, { message: "read phải ≤ of" }))
        .min(1)
        .max(3),
      note: text.default("Mẫu có trọng tâm, không đại diện mọi người mua"),
    }),
    // One topic as a grid of icons, one per review in the group, the ones that raise it lit (🔥 for heat, 🪫 for
    // battery…). At most 60 so each icon stays readable.
    z.object({
      layout: z.literal("icons"),
      at: when,
      scope: scope.default("sample"),
      title: line,
      icon: z.enum(ICONS),
      count,
      total: z.number().int().positive().max(60),
      group: text,
      tone: tone3,
    }).refine(ofCount, { message: "count phải ≤ total" }),
    // Complaints left, praise right, on one axis per group: each row out of its own total, so a 44-review group and a
    // 36-review one are never added up.
    z.object({
      layout: z.literal("diverge"),
      at: when,
      scope: scope.default("sample"),
      title: line,
      left: text.default("Chê"),
      right: text.default("Khen"),
      rows: z
        .array(
          z
            .object({ label: text, bad: count, good: count, total: z.number().int().positive(), at: when })
            .refine((r) => r.bad <= r.total && r.good <= r.total, { message: "bad, good phải ≤ total" }),
        )
        .min(1)
        .max(3),
      note: text.default("Một review có thể vừa khen vừa chê"),
    }),
    // From the whole listing down to what was read, step by step. Widths only show the order, not the ratio (the note
    // says so); each step carries its own scope tag.
    z.object({
      layout: z.literal("funnel"),
      at: when,
      title: line.optional(),
      steps: z.array(z.object({ label: text, value: count, scope, at: when })).min(2).max(5),
      note: text.default("Độ rộng chỉ minh họa thứ tự, không theo tỉ lệ"),
    }),
    // Topics × star groups: each cell a circle sized by its share of that column's total, with the count under it.
    z.object({
      layout: z.literal("matrix"),
      at: when,
      scope: scope.default("sample"),
      title: line,
      cols: z.array(z.object({ label: text, total: z.number().int().positive() })).min(2).max(3),
      rows: z.array(z.object({ label: text, counts: z.array(count).min(2).max(3), tone: tone3, at: when })).min(2).max(6),
      note: text.default("Một review có thể nhắc nhiều chủ đề"),
    }).refine((b) => b.rows.every((r) => r.counts.length === b.cols.length && r.counts.every((n, i) => n <= b.cols[i]!.total)), {
      message: "mỗi hàng cần đủ số cho từng cột, và mỗi số ≤ total của cột",
    }),
    // Several buyers saying the same thing: short verbatim cards stacking in, hot words highlighted.
    z.object({
      layout: z.literal("wall"),
      at: when,
      title: line.optional(),
      quotes: z
        .array(
          z
            .object({ text, hot: z.array(z.string()).default([]), stars: z.number().int().min(1).max(5), meta: text, ref: text.optional(), at: when, hotAt: when.optional() })
            .refine((q) => q.hot.every((h) => q.text.split(" ").includes(h)), { message: "từ hot phải là một từ nguyên trong text" }),
        )
        .min(2)
        .max(5),
    }),
    // The verdict as a scorecard: each line stamped ✓, ✕ or ! with the number behind it.
    z.object({
      layout: z.literal("scorecard"),
      at: when,
      scope: scope.default("sample"),
      title: line,
      rows: z.array(z.object({ mark: z.enum(["good", "bad", "mixed"]), label: text, stat: text.optional(), at: when })).min(2).max(5),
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
      // A reaction sticker at the scene's sharpest moment, bottom right above the captions.
      sticker: z.object({ emoji: z.string().min(1), at: when }).optional(),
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
    // What the product is, in the shop's own photos: the name, up to 4 shop photos one after another, at most 3 things
    // the shop states (tagged "SHOP GHI", never presented as tested), and the colours on sale as swatches.
    scene(
      "product",
      z.object({
        title: line,
        photos: z
          .array(z.object({ src: img, at: when, position: z.string().optional(), fit: z.enum(["contain", "cover"]).default("contain") }))
          .min(1)
          .max(4),
        facts: z.array(z.object({ text, at: when })).max(3).default([]),
        colors: z
          .object({
            at: when,
            items: z.array(z.object({ label: text, swatch: z.string().regex(/^#[0-9a-fA-F]{6}$/, "swatch là mã màu #rrggbb") })).min(1).max(6),
          })
          .optional(),
        source: text,
      }),
    ),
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
    // `chart`: star rows (rows), one 100% bar split by star (stack), or a ring (donut).
    scene("score", z.object({ focusAt: when, source: text.optional(), chart: z.enum(["rows", "stack", "donut"]).default("rows") })),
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
        // "Cân nhắc nếu…": who the weak points matter to. Takes the place of `prices`.
        reconsider: z.object({ at: when, items: z.array(text).min(1).max(3) }).optional(),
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
  if (scenes.some((s) => s.kind === "who" && s.data.prices && s.data.reconsider)) problems.push("who chỉ dùng một trong prices hoặc reconsider");
  if (scenes.some((s) => s.kind === "who" && s.data.prices) && base.data.shops.some((s) => s.price === undefined))
    problems.push("who.prices cần giá của mọi shop");
  if (problems.length) throw new SpecError(problems.join("; "));
  return { ...base.data, scenes };
}
