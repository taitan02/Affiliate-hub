import { z } from "zod";

// ───────────────────────── Price bands ─────────────────────────
// Prices move every day, so nothing past this file ever sees an exact number: the sheet's price and the live one
// both become a band, and only the band reaches Claude and the slides.

export const PRICE_BANDS = [
  { max: 100_000, label: "dưới 100k" },
  { max: 200_000, label: "100–200k" },
  { max: 300_000, label: "200–300k" },
  { max: 500_000, label: "300–500k" },
  { max: 1_000_000, label: "500k–1 triệu" },
  { max: 2_000_000, label: "1–2 triệu" },
  { max: Infinity, label: "trên 2 triệu" },
] as const;
export type PriceBand = (typeof PRICE_BANDS)[number]["label"];
export const BAND_LABELS = PRICE_BANDS.map((b) => b.label) as PriceBand[];

export const priceBand = (vnd: number | null | undefined): PriceBand | null =>
  vnd && vnd > 0 ? (PRICE_BANDS.find((b) => vnd < b.max)?.label ?? null) : null;

/** A listing with options spans several bands; the slide shows the span ("100–200k → 200–300k" reads as "100–300k"). */
export function bandSpan(min: number | null | undefined, max: number | null | undefined): string | null {
  const lo = priceBand(min);
  const hi = priceBand(max ?? min);
  if (!lo) return hi;
  if (!hi || lo === hi) return lo;
  const from = PRICE_BANDS.findIndex((b) => b.label === lo);
  const to = PRICE_BANDS.findIndex((b) => b.label === hi);
  const floor = from <= 0 ? 0 : (PRICE_BANDS[from - 1]?.max ?? 0);
  const ceil = PRICE_BANDS[to]?.max ?? Infinity;
  const k = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000} triệu` : `${n / 1000}k`);
  if (ceil === Infinity) return `trên ${k(floor)}`;
  return floor === 0 ? `dưới ${k(ceil)}` : `${k(floor)}–${k(ceil)}`;
}

/** "627,248" / "627.248" / "627248" → 627248. */
export const parseVnd = (text: string) => {
  const n = Number(text.replace(/[^\d]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};

// ───────────────────────── Market data (the reference sheet) ─────────────────────────

export type MarketSource = { url: string; spreadsheetId: string; gid: number; title: string; tab: string };

export type MarketItem = {
  itemId: string;
  rank: number;
  name: string;
  l1: string;
  l2: string;
  l3: string;
  shop: string;
  shopId: string;
  price: number | null;
  band: PriceBand | null;
  url: string;
  affUrl: string;
  period: string;
  inSheet: boolean;
};

export type MarketLoad = { id: number; rows: number; added: number; changed: number; removed: number; error: string | null; createdAt: number };

// ───────────────────────── Tech Tiện score ─────────────────────────

export const CRITERIA = [
  { key: "price", label: "Giá so với giá trị" },
  { key: "durability", label: "Độ bền & bảo hành" },
  { key: "brand", label: "Thương hiệu" },
  { key: "buyers", label: "Đánh giá người mua" },
  { key: "features", label: "Tính năng" },
] as const;
export type CriterionKey = (typeof CRITERIA)[number]["key"];
export type Weights = Record<CriterionKey, number>;
export const DEFAULT_WEIGHTS: Weights = { price: 20, durability: 20, brand: 15, buyers: 25, features: 20 };
export const weightsSchema = z.object({ price: z.number().min(0).max(100), durability: z.number().min(0).max(100), brand: z.number().min(0).max(100), buyers: z.number().min(0).max(100), features: z.number().min(0).max(100) });

export type MarketOverview = {
  source: MarketSource | null;
  loads: MarketLoad[];
  items: MarketItem[];
  weights: Weights;
};

// ───────────────────────── Content rules ─────────────────────────

export type Violation = { kind: "platform" | "claim" | "price"; term: string; why: string };

const PLATFORM_WHY = "Không nhắc tên nền tảng";
const CLAIM_WHY = "Dữ liệu chưa xác thực: không khẳng định số liệu hay nguồn";
const PRICE_WHY = "Chỉ ghi khoảng giá, không ghi giá chính xác";

// Long names are also caught spelled out with dots or spaces ("s.h.o.p.e.e"); short ones only as words, or "ti ki" would hit ordinary text.
const LONG_PLATFORMS = ["shopee", "lazada", "tiktok", "taobao", "amazon", "aliexpress", "sendo"];
const SHORT_PLATFORMS = ["tiki", "temu", "1688", "shein"];
// Matched on the text with its accents, since "sàn" without accents is "san", as in "sản phẩm".
const PLATFORM_PHRASES = [/\bsàn\b/u, /\btmđt\b/u, /thương mại điện tử/u, /\bmall\b/u, /\bfreeship\b/u, /\bvoucher\b/u, /\bxu\s+(?:shop|sàn)/u];

const CLAIMS: [RegExp, string][] = [
  [/bán\s+chạy/u, "bán chạy"],
  [/doanh\s+(?:thu|số)/u, "doanh thu/doanh số"],
  [/(?:lượt|đã)\s+bán/u, "lượt bán"],
  [/lượt\s+mua/u, "lượt mua"],
  [/\d[\d.,]*\s*k?\+?\s*(?:đơn|lượt|người\s+mua|đánh\s+giá|review)/u, "số lượt"],
  [/lượt\s+(?:đánh\s+giá|review)/u, "lượt đánh giá"],
  [/\d[.,]\d\s*(?:sao|★|\/\s*5\b)/u, "điểm sao trên trang"],
  [/(?:theo|từ)\s+(?:số\s+liệu|dữ\s+liệu|thống\s+kê|data|bảng\s+xếp\s+hạng)/u, "nguồn số liệu"],
  [/\bthống\s+kê\b/u, "thống kê"],
  [/tháng\s+\d{1,2}\b/u, "mốc tháng của dữ liệu"],
  [/top\s*\d+\s+(?:bán|doanh)/u, "top bán/doanh thu"],
  [/(?:số|hạng)\s*(?:1|một)\s+(?:thị\s+trường|việt\s+nam|vn)/u, "số 1 thị trường"],
];

const RANGE_BEFORE = /(?:[–—-]|dưới|trên|từ|đến|tới)\s*$/u;
const RANGE_AFTER = /^\s*(?:[–—-]|đến|tới)/u;
const PRICES = [/\d{1,3}(?:[.,]\d{3})+\s*(?:đ|₫|vnđ|vnd|đồng)(?![\p{L}])/giu, /\d+(?:[.,]\d+)?\s*(?:k|nghìn|ngàn|tr|triệu|củ)(?![\p{L}\d])/giu, /(?<![\d.,])\d+\s*(?:đ|₫)(?![\p{L}])/giu];

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/0/g, "o")
    .replace(/3/g, "e")
    .replace(/[1!|]/g, "i")
    .replace(/@/g, "a")
    .replace(/\$/g, "s");

/** Everything a carousel says goes through this, Claude's output and the user's edits alike. */
export function checkText(text: string): Violation[] {
  if (!text) return [];
  const found: Violation[] = [];
  const lower = text.toLowerCase();
  const loose = plain(text);
  const squashed = loose.replace(/[^a-z]/g, "");
  for (const name of LONG_PLATFORMS) if (squashed.includes(name)) found.push({ kind: "platform", term: name, why: PLATFORM_WHY });
  for (const name of SHORT_PLATFORMS) {
    const word = (s: string, w: string) => new RegExp(`(^|[^\\p{L}\\d])${w}([^\\p{L}\\d]|$)`, "u").test(s);
    if (word(lower, name) || word(loose, plain(name))) found.push({ kind: "platform", term: name, why: PLATFORM_WHY });
  }
  for (const re of PLATFORM_PHRASES) {
    const m = re.exec(lower);
    if (m) found.push({ kind: "platform", term: m[0], why: PLATFORM_WHY });
  }
  for (const [re, label] of CLAIMS) {
    const m = re.exec(lower);
    if (m) found.push({ kind: "claim", term: m[0].trim() || label, why: CLAIM_WHY });
  }
  for (const re of PRICES) {
    for (const m of lower.matchAll(re)) {
      const at = m.index ?? 0;
      const before = lower.slice(Math.max(0, at - 8), at);
      const after = lower.slice(at + m[0].length, at + m[0].length + 6);
      if (/mah/.test(after)) continue;
      // 2K/4K/8K are screen and video resolutions, not prices.
      if (/^[248]\s*k$/.test(m[0].trim())) continue;
      if (RANGE_BEFORE.test(before) || RANGE_AFTER.test(after)) continue;
      found.push({ kind: "price", term: m[0].trim(), why: PRICE_WHY });
    }
  }
  const seen = new Set<string>();
  return found.filter((v) => (seen.has(v.kind + v.term) ? false : (seen.add(v.kind + v.term), true)));
}

/** Terms the user has looked at and accepted for one carousel (a false alarm) do not count against it. */
export const checkAll = (texts: { where: string; text: string }[], ignored: string[] = []) =>
  texts.flatMap(({ where, text }) => checkText(text).filter((v) => !ignored.includes(v.term)).map((v) => ({ ...v, where })));

export const RULES_PROMPT = `QUY TẮC NỘI DUNG (bắt buộc, vi phạm là bài bị gỡ):
1. KHÔNG nhắc tên bất kỳ nền tảng hay sàn thương mại nào (Shopee, Lazada, Tiki, TikTok, TikTok Shop, Sendo, Amazon, Taobao…), kể cả viết lách, viết tắt hay chữ "sàn", "mall", "TMĐT", "voucher", "freeship".
2. Dữ liệu tham khảo CHƯA XÁC THỰC: không khẳng định số liệu hay nguồn. Không dùng "bán chạy", "doanh thu", "lượt bán", "lượt mua", "đã bán", số đơn, số lượt đánh giá, điểm sao trên trang bán, "theo số liệu/thống kê", "tháng 11"… Thay bằng cách nói chung: "được nhiều người quan tâm", "đang hot", "nhiều người mua khen…", "hay bị phàn nàn về…", "theo cảm nhận của Tech Tiện".
3. KHÔNG ghi giá chính xác. Chỉ dùng khoảng giá đã cho sẵn, ví dụ "tầm 200–300k", "dưới 100k".
4. Không gắn link, không nói "link ở giỏ hàng/ở sàn". Nếu cần thì "link ở bio".`;

// ───────────────────────── Ideas ─────────────────────────

export const IDEA_FORMATS = {
  ranking: "Xếp hạng",
  versus: "Hàng hiệu vs bình dân",
  myth: "Phá hiểu lầm",
  budget: "Theo ngân sách / người dùng",
  trend: "Xu hướng",
  tips: "Mẹo dùng",
} as const;
export type IdeaFormat = keyof typeof IDEA_FORMATS;
const formatKeys = Object.keys(IDEA_FORMATS) as [IdeaFormat, ...IdeaFormat[]];

export const ideaRequestSchema = z.object({
  direction: z.string().trim().max(2000).default(""),
  categories: z.array(z.string()).default([]),
  bands: z.array(z.enum(BAND_LABELS as [PriceBand, ...PriceBand[]])).default([]),
  formats: z.array(z.enum(formatKeys)).default([]),
  count: z.union([z.literal(10), z.literal(15), z.literal(20)]).default(15),
});
export type IdeaRequest = z.infer<typeof ideaRequestSchema>;

export const ideaSchema = z.object({
  title: z.string().min(1),
  format: z.enum(formatKeys),
  angle: z.string().min(1),
  followReason: z.string().min(1),
  itemIds: z.array(z.string()).min(1).max(8),
  slides: z.number().int().min(3).max(12),
});
export type Idea = z.infer<typeof ideaSchema>;
export const ideasAnswerSchema = z.object({ ideas: z.array(ideaSchema) });

export type IdeaBatch = {
  id: number;
  parentId: number | null;
  request: IdeaRequest;
  feedback: string | null;
  ideas: Idea[] | null;
  status: "queued" | "running" | "done" | "failed" | "cancelled" | "interrupted";
  error: string | null;
  jobId: number | null;
  createdAt: number;
};

// ───────────────────────── Product profiles ─────────────────────────

/** What the extension reads off a product page. Exact numbers stay inside the app; only bands leave it. */
export const pageInfoSchema = z.object({
  name: z.string(),
  priceMin: z.number().nullable(),
  priceMax: z.number().nullable(),
  sold: z.string().nullable(),
  ratingCount: z.number().nullable(),
  ratingScore: z.number().nullable(),
  description: z.string(),
  images: z.array(z.string()),
  reviews: z.array(z.object({ stars: z.number(), text: z.string(), meta: z.string() })),
});
export type PageInfo = z.infer<typeof pageInfoSchema>;

export const researchSchema = z.object({
  brand: z.string(),
  brandNote: z.string(),
  specs: z.array(z.string()),
  highlights: z.array(z.string()),
  issues: z.array(z.string()),
  warranty: z.string(),
  sources: z.array(z.object({ title: z.string(), url: z.string() })),
});
export type Research = z.infer<typeof researchSchema>;

export const scoreAnswerSchema = z.object({
  criteria: z.array(z.object({ key: z.enum(CRITERIA.map((c) => c.key) as [CriterionKey, ...CriterionKey[]]), score: z.number().min(0).max(10).nullable(), reason: z.string(), evidence: z.string() })),
  shortName: z.string(),
  highlights: z.array(z.string()),
  pros: z.array(z.string()),
  cons: z.array(z.string()),
  verdict: z.string(),
});
export type ScoreAnswer = z.infer<typeof scoreAnswerSchema>;

export type Profile = {
  itemId: string;
  page: PageInfo | null;
  pageAt: number | null;
  band: string | null;
  images: string[];
  research: Research | null;
  researchAt: number | null;
  score: ScoreAnswer | null;
  scoreAt: number | null;
  overrides: Partial<Record<CriterionKey, number>>;
};

/** Criteria without data drop out and their weight is shared by the rest; the user's own scores win over Claude's. */
export function totalScore(score: ScoreAnswer | null, overrides: Partial<Record<CriterionKey, number>>, weights: Weights) {
  if (!score) return null;
  let sum = 0;
  let weight = 0;
  for (const c of CRITERIA) {
    const value = overrides[c.key] ?? score.criteria.find((x) => x.key === c.key)?.score ?? null;
    if (value === null || value === undefined) continue;
    sum += value * weights[c.key];
    weight += weights[c.key];
  }
  return weight ? Math.round((sum / weight) * 10) / 10 : null;
}

export const criterionScore = (profile: Pick<Profile, "score" | "overrides">, key: CriterionKey) =>
  profile.overrides[key] ?? profile.score?.criteria.find((c) => c.key === key)?.score ?? null;

// ───────────────────────── Hooks ─────────────────────────

export const HOOK_TYPES = {
  number: "Con số gây chú ý",
  contrarian: "Phản trực giác",
  pain: "Nỗi đau",
  compare: "So sánh",
  warning: "Cảnh báo",
  list: "Danh sách",
  question: "Câu hỏi",
} as const;
export type HookType = keyof typeof HOOK_TYPES;
const hookKeys = Object.keys(HOOK_TYPES) as [HookType, ...HookType[]];

export const hookSchema = z.object({ type: z.enum(hookKeys), title: z.string().min(1), subtitle: z.string(), why: z.string() });
export type Hook = z.infer<typeof hookSchema> & { pinned?: boolean };
export const hooksAnswerSchema = z.object({ hooks: z.array(hookSchema) });

// ───────────────────────── Slides ─────────────────────────

const lines = z.array(z.string());
export const slideSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("cover"), title: z.string(), subtitle: z.string(), itemIds: z.array(z.string()).max(3) }),
  z.object({ kind: z.literal("product"), itemId: z.string(), name: z.string(), headline: z.string(), features: lines }),
  z.object({ kind: z.literal("proscons"), itemId: z.string(), pros: lines, cons: lines }),
  z.object({ kind: z.literal("score"), itemId: z.string(), verdict: z.string() }),
  z.object({ kind: z.literal("summary"), title: z.string(), rows: z.array(z.object({ itemId: z.string(), label: z.string() })) }),
  z.object({ kind: z.literal("tip"), title: z.string(), body: z.string(), bullets: lines }),
  z.object({ kind: z.literal("cta"), title: z.string(), body: z.string() }),
]);
export type Slide = z.infer<typeof slideSchema> & { image?: number };
export type SlideKind = Slide["kind"];
export const SLIDE_LABELS: Record<SlideKind, string> = {
  cover: "Bìa",
  product: "Tính năng",
  proscons: "Ưu / nhược",
  score: "Điểm Tech Tiện",
  summary: "Tổng kết",
  tip: "Mẹo / thông tin",
  cta: "Kêu gọi follow",
};

export const specSchema = z.object({ slides: z.array(slideSchema).min(1), caption: z.string(), hashtags: z.array(z.string()), pinned: z.string() });
export type Spec = { slides: Slide[]; caption: string; hashtags: string[]; pinned: string };

/** Every piece of text a spec puts in front of viewers, labelled so the UI can say where a problem is. */
export function specTexts(spec: Spec) {
  const out: { where: string; text: string }[] = [];
  spec.slides.forEach((s, i) => {
    const where = `Slide ${i + 1}`;
    const push = (...texts: string[]) => texts.forEach((text) => out.push({ where, text }));
    switch (s.kind) {
      case "cover":
        push(s.title, s.subtitle);
        break;
      case "product":
        push(s.name, s.headline, ...s.features);
        break;
      case "proscons":
        push(...s.pros, ...s.cons);
        break;
      case "score":
        push(s.verdict);
        break;
      case "summary":
        push(s.title, ...s.rows.map((r) => r.label));
        break;
      case "tip":
        push(s.title, s.body, ...s.bullets);
        break;
      case "cta":
        push(s.title, s.body);
        break;
    }
  });
  out.push({ where: "Caption", text: spec.caption }, { where: "Hashtag", text: spec.hashtags.join(" ") }, { where: "Bình luận ghim", text: spec.pinned });
  return out;
}

// ───────────────────────── Carousels ─────────────────────────

export const CAROUSEL_STAGES = ["profiles", "hooks", "slides", "export"] as const;
export type CarouselStage = (typeof CAROUSEL_STAGES)[number];

export type CarouselCard = {
  id: number;
  title: string;
  format: IdeaFormat;
  stage: CarouselStage;
  itemCount: number;
  exportedAt: number | null;
  createdAt: number;
};

export type CarouselVersion = { id: number; n: number; feedback: string | null; createdAt: number };

export type CarouselDetail = CarouselCard & {
  idea: Idea;
  itemIds: string[];
  items: MarketItem[];
  profiles: Profile[];
  hooks: Hook[];
  hook: number | null;
  spec: Spec | null;
  ignored: string[];
  versions: CarouselVersion[];
  weights: Weights;
  exportDir: string | null;
  exportFiles: string[];
};
