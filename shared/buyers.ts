import { z } from "zod";
import { VOICE_PROVIDERS, type Job } from "./contract.ts";

// The app-made "Người mua nói gì" pipeline (J2–J6). Each video keeps its working files next to buyers.json in the
// studio's products/<id>/ folder, so a video started in the app can still be finished in chat and the other way round.

// ───────────── J2: sources ─────────────

/** One review as the extension read it off a listing, with the media the buyer attached. */
export const reviewSchema = z.object({
  id: z.string(),
  stars: z.number().int().min(1).max(5),
  author: z.string().default(""),
  meta: z.string().default(""),
  text: z.string().default(""),
  /** The shop's answer under the review, kept apart so it is never read as the buyer's words. */
  sellerReply: z.string().default(""),
  images: z.array(z.url()).default([]),
  videos: z.array(z.url()).default([]),
});
export type Review = z.infer<typeof reviewSchema>;

// Shopee prints the shop's answer right under a review; a review with no text of its own once had it read as the
// buyer's. Old sources.json files are cleaned when read, never rewritten.
const SELLER_REPLY = /(^|\n)\s*(Seller's Response|Phản hồi của người bán)\s*:?\s*/i;

/** A review as the app uses it: buyer text only, plus the date and variant split out of Shopee's meta line. */
export type CleanReview = Review & { date: string; variant: string };
export function cleanReview(r: Review): CleanReview {
  let text = r.text ?? "";
  let sellerReply = r.sellerReply ?? "";
  const m = SELLER_REPLY.exec(text);
  if (m) {
    sellerReply ||= text.slice(m.index + m[0].length).trim();
    text = text.slice(0, m.index).trim();
  }
  const meta = r.meta ?? "";
  const date = /\d{4}-\d{2}-\d{2}/.exec(meta)?.[0] ?? "";
  const variant = /(?:Variation|Phân loại hàng)\s*:\s*(.+)$/i.exec(meta)?.[1]?.trim() ?? "";
  return { ...r, text, sellerReply, date, variant };
}
export const hasContent = (r: Review) => r.text.trim().length > 0;
export type CleanListing = Omit<Listing, "reviews"> & { reviews: CleanReview[] };

/** One listing (a shop's page for the product) on Shopee or Lazada. `stars` holds the counts, 5★ first. */
export const listingSchema = z.object({
  url: z.url(),
  platform: z.enum(["shopee", "lazada"]),
  name: z.string(),
  shop: z.string().default(""),
  price: z.number().nullable().default(null),
  ratingCount: z.number().int().nullable().default(null),
  score: z.number().nullable().default(null),
  stars: z.tuple([z.number().int(), z.number().int(), z.number().int(), z.number().int(), z.number().int()]),
  images: z.array(z.url()).default([]),
  /** The listing's own variant options (colours…), with the shop's photo for each when it has one. */
  variants: z.array(z.object({ name: z.string(), image: z.url().nullable().default(null) })).default([]),
  reviews: z.array(reviewSchema),
});
export type Listing = z.infer<typeof listingSchema> & { readAt?: number };

/** Star counts that do not add up to the listing's total: both are kept and shown, neither is corrected. */
export const starSum = (l: Pick<Listing, "stars">) => l.stars.reduce((a, b) => a + b, 0);
export const starMismatch = (l: Pick<Listing, "stars" | "ratingCount">) => l.ratingCount !== null && l.ratingCount !== starSum(l);

// ───────────── the sample ─────────────

/** Reviews are read in two groups: 1–3★ deeply (the pain points), 4–5★ partly (the other side). */
export const GROUPS = { low: { label: "1–3★", stars: [1, 2, 3] }, high: { label: "4–5★", stars: [4, 5] } } as const;
export type Group = keyof typeof GROUPS;
export const groupOf = (stars: number): Group => (stars <= 3 ? "low" : "high");

/** Per star level or group: what the listing shows, what was collected, what had buyer text, what research read. */
export type SampleRow = {
  /** Reviews the listing shows at this level (from its star counts). */
  listed: number;
  collected: number;
  /** Collected reviews with the buyer's own words. */
  withText: number;
  /** Sent to research and read deeply; null until research has run. */
  read: number | null;
};
export type SampleStats = {
  perStar: (SampleRow & { star: number })[];
  groups: Record<Group, SampleRow>;
  total: SampleRow;
  media: { reviewsWithImages: number; reviewsWithVideos: number; images: number; videos: number; picked: number; downloaded: { img: number; clip: number } };
  /** When research read them, ids of the reviews it read. */
  readAt: number | null;
};

export type MediaKind = "img" | "clip";
/** A review photo or video the user ticked to use in the video. */
export const mediaPickSchema = z.object({ url: z.url(), kind: z.enum(["img", "clip"]), reviewId: z.string().nullable() });
export type MediaPick = z.infer<typeof mediaPickSchema>;

/** A file the media step put in public/: what the script may point at. */
export type Asset = {
  file: string;
  kind: MediaKind | "cutout";
  /** Pixel size; cut-outs are placed from it. */
  size: [number, number] | null;
  duration: number | null;
  reviewId: string | null;
  note: string;
};

// ───────────── J3: research ─────────────

export const researchSchema = z.object({
  title: z.string(),
  summary: z.string(),
  themes: z.array(
    z.object({
      /** One of the guideline's topic groups (Pin / sạc, Hiệu năng / trải nghiệm…). */
      category: z.string(),
      kind: z.enum(["praise", "complaint", "mixed"]),
      /** Which reviews the count is out of: 1–3★ read, 4–5★ read, or all read. */
      group: z.enum(["low", "high", "all"]),
      title: z.string(),
      detail: z.string(),
      /** Why a buyer should care: how it bears on the decision. */
      why: z.string(),
      /** Reviews that bring the topic up, out of `total` read at those star levels. */
      count: z.number().int().min(0),
      total: z.number().int().min(0),
      reviewIds: z.array(z.string()),
      quotes: z.array(z.object({ reviewId: z.string(), text: z.string() })).max(4),
    }),
  ),
  /** Complaints about a shop or the delivery, not the product; kept apart so they do not count against it. */
  shopIssues: z.array(z.object({ title: z.string(), shop: z.string(), count: z.number().int().min(0), reviewIds: z.array(z.string()) })),
  who: z.object({ fits: z.array(z.string()), notFor: z.array(z.string()) }),
  /** Value for money as buyers put it, or a note that the data is too thin. */
  value: z.string(),
  /** How the read sample is skewed, so no video passes it off as every buyer. */
  sample: z.string(),
  /** Points marked NEED VERIFICATION instead of being guessed. */
  verify: z.array(z.string()),
  hooks: z.array(z.object({ angle: z.string(), line: z.string(), why: z.string() })).min(2).max(4),
});
export type Research = z.infer<typeof researchSchema>;

/** Counts the app works out from a theme's review ids: per group, out of the reviews read in that group. */
export type Tally = { count: number; total: number };
export type ThemeFacts = { low: Tally; high: Tally };
/** research.json as stored: Claude's answer plus the app's own counts and checks. Older files lack the extras. */
export type StoredResearch = Omit<Research, "themes"> & {
  themes: (Research["themes"][number] & { facts?: ThemeFacts })[];
  /** Reviews read per group when research ran. */
  read?: Record<Group, number>;
};

// ───────────── J4: voice ─────────────

export const voiceChoiceSchema = z.object({ provider: z.enum(VOICE_PROVIDERS), name: z.string(), rate: z.string().optional() });
export type VoiceChoice = z.infer<typeof voiceChoiceSchema>;

/** One read phrase: its takes, the one in use, and what Whisper heard of it. */
export type PhraseVoice = {
  text: string;
  takes: string[];
  take: number;
  heard: string | null;
  /** Why the take needs a listen: "sai chữ" (words differ) or "sai thanh" (same letters, other tones). */
  flag: string | null;
};

// ───────────── J5: sound ─────────────

export const soundChoiceSchema = z.object({
  track: z.string().nullable(),
  /** Seconds into the track the video starts from. */
  from: z.number().min(0).default(0),
  /** Emoji for the hook's reaction sticker, or null for none. */
  sticker: z.string().nullable().default(null),
});
export type SoundChoice = z.infer<typeof soundChoiceSchema>;

// ───────────── J6 ─────────────

export const captionSchema = z.object({ caption: z.string(), hashtags: z.array(z.string()).max(8) });
export type Caption = z.infer<typeof captionSchema>;

export const qcAnswerSchema = z.object({
  score: z.number().min(0).max(10),
  summary: z.string(),
  issues: z.array(z.object({ scene: z.string(), problem: z.string(), fix: z.string() })),
});
export type QcAnswer = z.infer<typeof qcAnswerSchema>;

/** Everything decided so far for an app-made video, kept in products/<id>/pipeline.json. */
export type Pipeline = {
  picks: MediaPick[];
  assets: Asset[];
  hook: number | null;
  researchFeedback: string | null;
  scriptFeedback: string | null;
  voice: VoiceChoice | null;
  phrases: Record<string, PhraseVoice>;
  sound: SoundChoice | null;
  preview: string | null;
  caption: Caption | null;
  /** LUFS of the latest draft, measured on the mix. */
  loudness: string | null;
  /** Ids of the reviews research read deeply, and when. */
  researchRead: { ids: string[]; at: number } | null;
  /** The checks run before the latest draft. */
  preflight: Preflight | null;
};

/** One finding of the checks before a draft: `error` should be fixed first, `warn` needs a look. */
export type PreflightItem = { level: "error" | "warn"; area: string; scene: string | null; message: string };
export type Preflight = { at: number; items: PreflightItem[]; voiceSec: number };

export const emptyPipeline = (): Pipeline => ({
  picks: [],
  assets: [],
  hook: null,
  researchFeedback: null,
  scriptFeedback: null,
  voice: null,
  phrases: {},
  sound: null,
  preview: null,
  caption: null,
  loudness: null,
  researchRead: null,
  preflight: null,
});

export const phraseKey = (scene: string, index: number) => `${scene}:${index}`;

/** What the workspace page needs beyond BuyersDetail for an app-made video. */
export type BuyersWork = {
  listings: CleanListing[];
  research: StoredResearch | null;
  sample: SampleStats;
  pipeline: Pipeline;
  /** Last step jobs of this video, newest first. */
  jobs: (Job & { payload: Record<string, string> })[];
  rounds: BuyersRound[];
  /** buyers.json as it is now (the versions keep copies). */
  spec: EditableSpec | null;
  /** The script's self-check (script-notes.md): length, checklist, where each number comes from, what needs verifying. */
  scriptNotes: string | null;
};

/** The parts of buyers.json the script and voice pages edit; everything else rides along untouched. */
export type EditablePhrase = { say: string; show?: string; pause?: number; tempo?: number; start?: number; end?: number };
export type EditableScene = { id: string; kind: string; chapter?: string; voiceFile?: string; voiceSec?: number; sfx?: { file: string; at: unknown[]; volume?: number }[]; phrases: EditablePhrase[]; data: Record<string, unknown> };
export type EditableSpec = { id: string; music?: string; scenes: EditableScene[]; [key: string]: unknown };

/** The reaction stickers the studio's kit can show (copy of src/stickers.ts CATS): emoji → file in MEME_DIR. */
export const STICKERS: Record<string, string> = {
  "😾": "cat-black-cry",
  "🤨": "cat-side-eye",
  "😳": "cat-shocked",
  "😱": "cat-scream",
  "🤯": "cat-pop",
  "💀": "cat-sad-cry",
  "😤": "cat-drama",
  "🥳": "cat-yippee",
  "🐶": "dog",
};

/** One draft or render of an app-made video, read from its version folder. */
export type BuyersRound = {
  n: number;
  draft: string | null;
  sheets: string[];
  /** One labelled frame per beat, and what moves in each scene, for approving motion and graphics. */
  storyboard: string | null;
  storyboardNotes: string | null;
  qc: QcAnswer | null;
  loudness: string | null;
  video: string | null;
  feedback: string | null;
};
