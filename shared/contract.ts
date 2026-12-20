import { z } from "zod";

export const RULES = [
  { key: "no-faces", label: "Không mặt người" },
  { key: "real-speed", label: "Clip 1x" },
  { key: "always-motion", label: "Luôn chuyển động" },
  { key: "no-transition-sfx", label: "Không SFX chuyển cảnh" },
  { key: "no-competitors", label: "Không so sánh hãng khác" },
  { key: "foley", label: "Âm thanh sản phẩm" },
  { key: "no-old-phones", label: "Không nhắc dòng điện thoại cũ" },
] as const;

/** Whole-video length the analysis aims for, end screen included; absent means Claude picks by content. */
export const TARGET_LENGTHS = {
  short: { label: "Ngắn 15–20s", min: 15, max: 20 },
  medium: { label: "Vừa 25–35s", min: 25, max: 35 },
  long: { label: "Dài 40–60s", min: 40, max: 60 },
} as const;
export type TargetLength = keyof typeof TARGET_LENGTHS;

export const settingsSchema = z.object({
  inputDir: z.string().min(1),
  id: z.string().regex(/^[a-z0-9-]+$/, "Id chỉ gồm chữ thường, số và dấu gạch ngang"),
  name: z.string().min(1, "Nhập tên sản phẩm"),
  shopeeUrl: z.string().optional(),
  price: z.string().optional(),
  notes: z.string().optional(),
  disabledRules: z.array(z.string()),
  length: z.enum(["short", "medium", "long"]).optional(),
  /** What the user wants this variant to lean towards ("vui hơn", "nhắm dân văn phòng"). */
  direction: z.string().optional(),
  /** Drive folder id when the footage comes from a Drive link; inputDir is where it is downloaded first. */
  driveFolder: z.string().optional(),
});
export type Settings = z.infer<typeof settingsSchema>;

export type InputClip = {
  path: string;
  slug: string;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
};
export type InputScan = { clips: InputClip[]; images: string[]; html: string[] };

export const SHOPEE_IMAGE = /^https:\/\/down-[a-z]+\.img\.susercontent\.com\/file\/[\w-]+$/;
// What the extension reads off a Shopee product page.
export const shopeePageSchema = z.object({
  images: z.array(z.string().regex(SHOPEE_IMAGE, "Chỉ nhận ảnh từ CDN Shopee")),
  variants: z.array(z.object({ name: z.string(), image: z.string().regex(SHOPEE_IMAGE), soldOut: z.boolean() })),
  reviews: z.object({
    score: z.number().nullable(),
    items: z.array(z.object({ name: z.string(), stars: z.number(), meta: z.string(), text: z.string() })),
  }),
});
export type ShopeePage = z.infer<typeof shopeePageSchema>;

// Scene bodies stay open here: the studio's own zod schema validates them after Claude answers.
const scene = z.object({ id: z.string() }).catchall(z.unknown());
const zoom = z.object({ scale: z.number(), x: z.number(), y: z.number() });

export const OPENING_KINDS = ["footage", "checklist", "chat", "search"] as const;
export type OpeningKind = (typeof OPENING_KINDS)[number];

/** Editing concepts a hook's scenes are built around; described for Claude in the studio skill ("Khung dựng"). */
export const CONCEPTS = {
  thread: "Một mạch xuyên suốt",
  macro: "Cận cảnh từng chi tiết",
  fix: "Rối → gọn",
  "before-after": "Trước / sau",
  demo: "Một tính năng, demo trọn",
  number: "Con số dẫn chuyện",
  answer: "Hỏi → sản phẩm trả lời",
  rhythm: "Dựng nhịp nhanh",
} as const;
export type ConceptId = keyof typeof CONCEPTS;
const CONCEPT_IDS = Object.keys(CONCEPTS) as [ConceptId, ...ConceptId[]];

export const analysisSchema = z.object({
  product: z.object({
    name: z.string(),
    brand: z.string(),
    facts: z.array(z.string()),
    missing: z.array(z.string()),
  }),
  clips: z.array(z.object({ footage: z.string(), usable: z.string(), avoid: z.string() })),
  hooks: z
    .array(
      z.object({
        id: z.string(),
        angle: z.string(),
        line: z.string(),
        summary: z.string(),
        recommended: z.boolean(),
        // Optional only because analyses made before it lack it; validateAnalysis requires it on new ones.
        concept: z
          .object({
            kind: z.enum(CONCEPT_IDS),
            thread: z.string(),
            signature: z.string(),
            moment: z.string(),
          })
          .optional(),
        openings: z.array(
          z.object({
            kind: z.enum(OPENING_KINDS),
            label: z.string(),
            draft: z.string(),
            scene: scene,
          }),
        ),
        scenes: z.array(scene),
        cover: z.object({
          footage: z.string(),
          at: z.number(),
          zoom: zoom.optional(),
          title: z.string(),
          subtitle: z.string(),
        }),
        foley: z.array(
          z.object({
            name: z.string(),
            footage: z.string(),
            from: z.number(),
            to: z.number(),
            scene: z.string(),
            at: z.number(),
          }),
        ),
      }),
    )
    .min(2),
  musicScenes: z.array(scene),
  musicEnd: z.object({ title: z.string(), sub: z.string() }),
});
export type Analysis = z.infer<typeof analysisSchema>;
export type Hook = Analysis["hooks"][number];
export type Scene = z.infer<typeof scene>;

export const VOICE_PROVIDERS = ["edge", "vieneu", "kokoro"] as const;
export type VoiceOption = { provider: (typeof VOICE_PROVIDERS)[number]; name: string; rate?: string; label: string; sample?: string };

export const selectionSchema = z.object({
  hookId: z.string(),
  opening: z.enum(OPENING_KINDS),
  audio: z.enum(["voice", "music"]),
  voice: z.object({ provider: z.enum(VOICE_PROVIDERS), name: z.string(), rate: z.string().optional() }).optional(),
  trackFile: z.string().optional(),
  style: z.enum(["cinematic", "sale", "minimal", "unbox"]),
  titleFont: z.enum(["inter", "bevietnam"]),
  captionMode: z.enum(["chunk", "karaoke", "none"]),
  // Old runs only: AI upscale was dropped once the raw footage was shot sharp.
  upscale: z.boolean().optional(),
  brighten: z.enum(["auto", "off", "strong"]).optional(),
  // Absent means on: runs chosen before the option existed got the end screen.
  outro: z.boolean().optional(),
  scenes: z.array(scene).optional(),
});
export type Selection = z.infer<typeof selectionSchema>;

export type Stage = "analyzing" | "choosing" | "producing" | "review" | "rendering" | "done";
export type JobStatus = "queued" | "running" | "done" | "failed" | "interrupted" | "cancelled";

export const STEP_LABELS: Record<string, string> = {
  inspect: "Đọc input và trích frame",
  transcribe: "Chép lời footage",
  analyze: "Claude phân tích",
  samples: "Sinh giọng nghe thử",
  enhance: "Enhance footage",
  brighten: "Tăng sáng",
  "write-json": "Ghi product.json",
  matte: "Tách nền (chữ sau chủ thể, ảnh biến thể)",
  voice: "Sinh giọng",
  music: "Chuẩn bị nhạc nền",
  check: "Dò màn hình, kiểm tra độ dài clip",
  draft: "Render nháp để soát",
  qc: "Claude soát và chấm bản nháp",
  revise: "Claude sửa theo yêu cầu",
  render: "Render",
  drive: "Đưa lên Google Drive",
  "sheet-download": "Tải raw từ Google Drive",
  "drive-input": "Tải footage từ Google Drive",
  "radar-scan": "Quét các nguồn",
  "radar-score": "Claude chấm điểm và soạn trả lời",
  "carousel-ideas": "Claude lên ý tưởng carousel",
  "carousel-images": "Tìm ảnh và tách nền sản phẩm",
  "carousel-research": "Tìm hiểu sản phẩm trên mạng",
  "carousel-score": "Chấm điểm Tech Tiện",
  "carousel-hooks": "Viết hook",
  "carousel-slides": "Viết nội dung slide",
  "carousel-revise": "Sửa nội dung theo góp ý",
  "buyers-media": "Tải ảnh, video review và tách nền sản phẩm",
  "buyers-research": "Claude gom chủ đề khen/chê",
  "buyers-script": "Claude viết kịch bản",
  "buyers-voice": "Sinh giọng từng cụm, nghe lại bằng Whisper",
  "buyers-reread": "Đọc lại một cụm",
  "buyers-assemble": "Ghép giọng cảnh",
  "buyers-preview": "Ghép thử nhạc với hook",
  "buyers-sound": "Nhạc nền, SFX và sticker",
  "buyers-draft": "Render nháp và contact sheet",
  "buyers-qc": "Claude soát bản nháp",
  "buyers-revise": "Claude sửa theo góp ý",
  "buyers-render": "Render bản đăng",
  "buyers-caption": "Claude soạn caption",
  "buyers-drive": "Đưa lên Google Drive",
};

/** Uploads get their own lane so a long transfer never holds up a render. */
export const LANES = ["ai", "cpu", "net"] as const;
export type Lane = (typeof LANES)[number];

export type DriveFolder = { id: string; name: string; url: string };
export type DriveStatus = {
  configured: boolean;
  connected: boolean;
  /** Connected with an older, narrower permission; uploads need a fresh consent. */
  reconnect: boolean;
  email: string | null;
  /** Default parent folder for uploads, set in Settings. */
  parent: DriveFolder | null;
};
export type DriveUpload = {
  id: number;
  productId: string;
  jobId: number;
  itemId: string;
  parent: DriveFolder;
  folder: DriveFolder;
  files: { name: string; id: string; size: number; skipped: boolean }[];
  createdAt: number;
  finishedAt: number | null;
};
export type DriveActivity = {
  jobId: number;
  productId: string;
  productName: string | null;
  folderName: string;
  status: JobStatus;
  progress: number | null;
  detail: string | null;
  error: string | null;
  folderUrl: string | null;
  finishedAt: number | null;
};

/** Item id from a Shopee product link (`/product/<shop>/<item>` or `…-i.<shop>.<item>`); short affiliate links carry none. */
export function shopeeItemId(url: string | null) {
  const match = url && (/\/product\/\d+\/(\d+)/.exec(url) ?? /-i\.\d+\.(\d+)/.exec(url));
  return match?.[1] ?? null;
}

/** One finished execution of a job; a retried job keeps every earlier one. */
export type JobAttempt = { startedAt: number; finishedAt: number | null; status: JobStatus; error: string | null; waitedMs?: number };

/** Claude asking to use a tool its allow rules do not cover; the job pauses until the user answers. */
export type JobAsk = {
  id: string;
  tool: string;
  title: string;
  /** The command, file path or raw input the tool would run with. */
  detail: string;
  reason: string | null;
  /** What "always allow" would save; empty when that choice is not offered. */
  rules: string[];
  since: number;
};

export const askAnswerSchema = z.object({ decision: z.enum(["allow", "always", "deny"]), message: z.string().max(2000).optional() });
export type AskAnswer = z.infer<typeof askAnswerSchema>;

export type PendingAsk = { jobId: number; productId: string; step: string; ask: JobAsk };

/** Time a job spent working, without the time it sat waiting for the user to answer a permission ask. */
export function workedMs(job: Pick<Job, "startedAt" | "finishedAt" | "waitedMs" | "ask">, now: number) {
  if (!job.startedAt) return null;
  const end = job.finishedAt ?? now;
  return end - job.startedAt - job.waitedMs - (job.ask && !job.finishedAt ? now - job.ask.since : 0);
}

export type Job = {
  id: number;
  productId: string;
  runId: number | null;
  step: string;
  status: JobStatus;
  progress: number | null;
  detail: string | null;
  log: string;
  error: string | null;
  /** When it was queued; null for jobs from before this was recorded. */
  createdAt: number | null;
  startedAt: number | null;
  finishedAt: number | null;
  attempts: JobAttempt[];
  /** Open permission ask; while set the job is running but paused on the user. */
  ask: JobAsk | null;
  /** Time spent on answered asks in the current attempt. */
  waitedMs: number;
};

/** How long a step usually takes, from its recent successful runs, and how often it has gone wrong. */
export type StepStat = { step: string; done: number; typicalMs: number | null; maxMs: number | null; failures: number };

export type Run = {
  id: number;
  productId: string;
  /** Null on runs from before variants; those made the product's first video. */
  variantId: string | null;
  stage: Stage;
  settings: Settings;
  inputs: InputScan | null;
  analysis: Analysis | null;
  voices: VoiceOption[];
  selection: Selection | null;
  music: MusicSuggestions | null;
  createdAt: number;
};

export const variantRequestSchema = z.object({
  /** `fast` reuses the earlier run's frames and transcripts and only asks Claude again. */
  mode: z.enum(["fast", "full"]),
  note: z.string().max(500).optional(),
  count: z.number().int().min(1).max(3),
});
export type VariantRequest = z.infer<typeof variantRequestSchema>;

/** What an earlier variant went with, so a new one can steer clear of it. */
export type VariantUse = {
  variantId: string;
  /** False while that variant is still being chosen: `hooks` then lists every hook it was offered. */
  chosen: boolean;
  hooks: { angle: string; line: string; concept?: ConceptId }[];
  opening: OpeningKind | null;
  audio: Selection["audio"] | null;
  voice: string | null;
  track: string | null;
};

/** V1 is the product's first video (`product.json`); later ones made here are `<productId>-v<N>`; studio-made ones keep their suffix. */
export function variantLabel(productId: string, variantId: string) {
  if (variantId === productId) return "V1";
  const suffix = variantId.startsWith(`${productId}-`) ? variantId.slice(productId.length + 1) : variantId;
  return /^v\d+$/.test(suffix) ? suffix.toUpperCase() : suffix;
}

export type Variant = {
  id: string;
  file: string;
  composition: "ProductAd" | "MusicAd";
  hasVoice: boolean;
  video: string | null;
  cover: string | null;
  /** The video/cover exist in a finished Google Drive upload, so the UI can load them from Drive once the local files are deleted. */
  onDrive: boolean;
  scenes: { id: string; voice?: string; caption?: string; text?: string }[];
};

export type ProductCard = {
  id: string;
  name: string | null;
  /** From the studio's product JSON, else the latest analysis; spelling as written there. */
  brand: string | null;
  column: "choosing" | "running" | "review" | "rendered";
  note: string | null;
  failed: boolean;
  variants: Variant[];
  extraVideos: string[];
  activeRunId: number | null;
  /** Runs not yet at review; each will become a variant. */
  openRuns: { id: number; variantId: string; stage: Stage }[];
  shopeeUrl: string | null;
  /** Hidden from the board until restored; nothing on disk changes. */
  archived: boolean;
  /** Latest finished upload to Google Drive. */
  drive: { url: string; at: number; folderName: string } | null;
  /** First run in the app, else when the folder was made. */
  createdAt: number | null;
  /** Latest job, run, product JSON or video change. */
  activityAt: number | null;
  /** The board shows footage videos only; buyers ones live under /buyers, versus ones under /versus. */
  kind: VideoKind;
};

export type VideoKind = "footage" | "buyers" | "versus";
/** Kinds made from review/spec scenes in the studio; they share one table and one set of steps. */
export type SeriesKind = Exclude<VideoKind, "footage">;

export const BUYERS_STEPS = [
  { key: "sources", label: "Nguồn" },
  { key: "research", label: "Nghiên cứu" },
  { key: "script", label: "Kịch bản" },
  { key: "voice", label: "Giọng" },
  { key: "sound", label: "Âm thanh" },
  { key: "versions", label: "Bản" },
  { key: "publish", label: "Đăng" },
] as const;
export type BuyersStep = (typeof BUYERS_STEPS)[number]["key"];

export type BuyersPhrase = { say: string; pause?: number; tempo?: number; punch?: string; show?: string; start?: number; end?: number };
/** `kind`/`chapter` exist on data-driven specs (renderer "kit", schema in buyersSpec.ts); older pilots lack them. */
export type BuyersScene = { id: string; kind?: string; chapter?: string; phrases: BuyersPhrase[]; voiceFile?: string; voiceSec?: number };
/** The parts of a studio buyers.json (or versus.json) the app reads. A versus video has music beds in place of `music`. */
export type BuyersSpec = { voiceName?: string; voiceProvider?: string; music?: string; beds?: { file: string; from: string }[]; source?: string; scenes: BuyersScene[] };

export type BuyersVersion = {
  n: number;
  spec: string;
  video: string | null;
  contactSheet: string | null;
  /** QC notes as Markdown text. */
  qc: string | null;
  feedback: string | null;
  createdAt: number;
};

export type BuyersCard = {
  id: string;
  kind: SeriesKind;
  name: string | null;
  stage: BuyersStep;
  itemId: string | null;
  links: string[];
  imported: boolean;
  archived: boolean;
  version: number | null;
  video: string | null;
  scenes: number;
  /** Seconds of voice across scenes, from buyers.json. */
  voiceSec: number | null;
  createdAt: number;
};

export type RelatedVideo = { id: string; name: string | null; kind: VideoKind };

export type BuyersDetail = BuyersCard & {
  /** Absolute studio folder, where buyers.json and public/ sit. */
  dir: string;
  research: string | null;
  spec: BuyersSpec | null;
  versions: BuyersVersion[];
  related: RelatedVideo[];
};

export const buyersCreateSchema = z.object({
  name: z.string().trim().min(1, "Cần tên sản phẩm"),
  links: z.array(z.url("Link không hợp lệ")).min(1, "Cần ít nhất một link Shopee hoặc Lazada"),
});

export const musicAnswerSchema = z.object({
  picks: z.array(z.object({ track: z.number(), reason: z.string() })),
  keywords: z.array(z.string()),
});
/** One result row read off a Pixabay music search page by the browser extension. */
export const pixabayTrackSchema = z.object({
  page: z.url(),
  title: z.string(),
  artist: z.string(),
  duration: z.number().nullable(),
  genre: z.array(z.string()),
  tags: z.array(z.string()),
});
export type PixabayTrack = z.infer<typeof pixabayTrackSchema>;
export const discoverRequestSchema = z.object({
  results: z.array(z.object({ keyword: z.string(), tracks: z.array(pixabayTrackSchema) })),
});
export const discoverAnswerSchema = z.object({ picks: z.array(z.object({ track: z.number(), reason: z.string() })) });
/** What the extension reads off one Pixabay track page. */
export const trackPageSchema = z.object({ page: z.url(), mp3: z.url(), contentId: z.boolean() });
export type TrackPage = z.infer<typeof trackPageSchema>;

/** A Pixabay track Claude picked for this run; `mp3` stays null and `contentId` absent until the extension opens its page. */
export type DiscoveredTrack = PixabayTrack & { keyword: string; reason: string; mp3: string | null; contentId?: boolean };

/** Claude's pick of library tracks for one run; `ranked` is the library it saw, so later additions show as unranked. */
export type MusicSuggestions = {
  picks: { file: string; reason: string }[];
  keywords: string[];
  ranked: string[];
  /** New tracks found on Pixabay, best first; searching again appends. */
  discovered?: DiscoveredTrack[];
};

/** `contentId`: the Pixabay page says "Content ID Registered" (YouTube claims it); null when never checked. */
export type Track = { file: string; title: string; source: "library" | "product"; sourceUrl: string | null; contentId: boolean | null };

// Measured voiceovers run 4.1–4.4 words/s; the slower rate and the longest outro (ENGAGE_FRAMES) keep the estimate on the long side.
const WORDS_PER_SEC = 3.5;
const OUTRO_SEC = 6;
const voiceSec = (scenes: Scene[]) => scenes.reduce((sum, sc) => sum + (typeof sc.voice === "string" ? sc.voice.split(/\s+/).length / WORDS_PER_SEC + 0.2 : 0), 0);

/** YouTube only blocks Content ID tracks on Shorts over a minute. The hook isn't picked yet, so the longest cut decides. */
export function contentIdBlocks(analysis: Analysis | null) {
  if (!analysis) return true;
  const music = analysis.musicScenes.reduce((sum, sc) => sum + (typeof sc.duration === "number" ? sc.duration : 0), 0);
  const voice = analysis.hooks.map((h) => voiceSec(h.scenes) + Math.max(0, ...h.openings.map((o) => voiceSec([o.scene]))));
  return Math.max(music, ...voice) + OUTRO_SEC >= 60;
}

export const PLATFORMS = [
  { key: "tiktok", code: "tt", label: "TikTok" },
  { key: "shopee", code: "sv", label: "Shopee Video" },
  { key: "facebook", code: "fb", label: "Facebook" },
  { key: "youtube", code: "yt", label: "YouTube" },
  { key: "threads", code: "th", label: "Threads" },
  { key: "comment", code: "cm", label: "Comment trả lời" },
  { key: "other", code: "kh", label: "Khác" },
] as const;

export type Post = {
  id: number;
  productId: string;
  variantId: string;
  platform: string;
  tag: string;
  affiliateLink: string | null;
  postUrl: string | null;
  postedAt: number | null;
  orders: number;
  cancelled: number;
  amount: number;
  commissionPending: number;
  commissionCompleted: number;
};

export const CSV_FIELDS = [
  { key: "orderId", label: "Mã đơn hàng" },
  { key: "status", label: "Trạng thái" },
  { key: "amount", label: "Giá trị đơn" },
  { key: "commission", label: "Hoa hồng" },
  { key: "orderedAt", label: "Thời gian đặt" },
  { key: "itemId", label: "Mã sản phẩm trong đơn (tuỳ chọn)" },
] as const;
export type CsvField = (typeof CSV_FIELDS)[number]["key"];
export type CsvMapping = Partial<Record<CsvField, string>>;

export type LinksOverview = {
  posts: Post[];
  totals: { orders: number; cancelled: number; commissionPending: number; commissionCompleted: number };
  unmatched: { orders: number; commission: number };
  /** Orders on a Radar lead's own Sub_id; already counted in `totals`. */
  radar: { orders: number; commission: number };
  mapping: CsvMapping | null;
};

export const MIN_LEAD_SCORE = 60;

export const LEAD_INTENTS = ["buy", "compare", "replace", "gift", "setup", "other"] as const;
export type LeadIntent = (typeof LEAD_INTENTS)[number];
export const INTENT_LABELS: Record<LeadIntent, string> = {
  buy: "Hỏi mua",
  compare: "Nhờ so sánh",
  replace: "Đồ cũ hỏng",
  gift: "Mua quà",
  setup: "Setup mới",
  other: "Khác",
};

export const scoreSchema = z.object({
  results: z.array(
    z.object({
      id: z.number(),
      productId: z.string().nullable(),
      score: z.number(),
      intent: z.enum(LEAD_INTENTS),
      topic: z.string(),
      draft: z.string(),
    }),
  ),
});

export const keywordIdeasSchema = z.object({
  ideas: z.array(z.object({ keyword: z.string(), reason: z.string() })),
});
export type KeywordIdea = z.infer<typeof keywordIdeasSchema>["ideas"][number];

/** Radar leads are tagged `radar<id>` so their orders can be told apart from the per-video Sub_ids. */
export const leadTag = (id: number) => `radar${id}`;

export const SOURCE_IDS = ["tinhte", "voz", "youtube", "web", "facebook", "threads"] as const;
export type SourceId = (typeof SOURCE_IDS)[number];
export const SOURCE_LABELS: Record<SourceId, string> = {
  tinhte: "Tinhte",
  voz: "voz",
  youtube: "YouTube",
  web: "Web qua Tavily",
  facebook: "Facebook",
  threads: "Threads",
};
export type AccountId = Extract<SourceId, "facebook" | "threads">;
export type AccountState = "none" | "login" | "ok" | "checkpoint" | "limited" | "expired";

export type RadarSource = {
  id: SourceId;
  label: string;
  enabled: boolean;
  ready: boolean;
  status: string;
  warning: string | null;
  account: AccountState | null;
};

export type Lead = {
  id: number;
  source: SourceId;
  url: string | null;
  author: string | null;
  context: string | null;
  body: string;
  /** When the post or comment was written, as the source reports it; null when it doesn't say. */
  publishedAt: string | null;
  /** When a scan first saw it. */
  foundAt: number;
  score: number | null;
  productId: string | null;
  topic: string | null;
  draft: string | null;
  intent: LeadIntent | null;
  keyword: string | null;
  /** The product's "Comment trả lời" link, shared by every reply about it. */
  link: string | null;
  ownLink: string | null;
  status: "new" | "replied" | "dismissed";
};

export type FollowReply = { author: string; text: string; at: string };
export type FollowUp = { lead: Lead; repliedAt: number; replies: FollowReply[] };

/** One row of the "what pays off" table; `tracked` are replies sent with the lead's own Sub_id, the only ones orders can be tied to. */
export type LeadStat = {
  key: string;
  found: number;
  qualified: number;
  replied: number;
  tracked: number;
  orders: number;
  commission: number;
};

/** Qualified leads that no product in the catalogue answers, grouped by topic. */
export type DemandGap = { topic: string; count: number; sources: SourceId[]; samples: string[]; lastAt: number };

/** A voz search result read by the extension in the user's Chrome. */
export type VozPost = { url: string; title: string; author: string | null; text: string; publishedAt: string | null; keyword: string };

export type ScanSource = { source: SourceId; error: string | null };

export type ScanSummary = {
  id: number;
  createdAt: number;
  finishedAt: number | null;
  status: JobStatus;
  keywords: string[];
  /** Sources that took part; `found` counts the new items each one added in this scan. */
  sources: (ScanSource & { found: number })[];
  found: number;
  qualified: number;
  unscored: number;
};

export type ScanDetail = ScanSummary & { jobs: Job[]; leads: Lead[] };

export type RadarOverview = {
  sources: RadarSource[];
  webDomains: string[];
  keywords: { id: number; keyword: string }[];
  trends: { keyword: string; videos: number; recent: number; views: number }[];
  topics: { topic: string; count: number }[];
  leads: Lead[];
  followUps: FollowUp[];
  gaps: DemandGap[];
  stats: { source: LeadStat[]; intent: LeadStat[]; keyword: LeadStat[] };
  dailyLimit: number;
  repliedToday: number;
  /** Jobs of the latest scan. */
  jobs: Job[];
  scans: ScanSummary[];
};

/** Settings for pulling work from the team's Google Sheet; `autoScan` is in minutes, 0 = only when pressed. */
export const sheetSettingsSchema = z.object({
  url: z.string().trim().min(1, "Dán link Google Sheet"),
  folder: z.string().trim().min(1, "Chọn thư mục lưu raw"),
  autoScan: z.number().int().min(0).max(24 * 60),
  autoDownload: z.boolean(),
  writeBack: z.boolean(),
});
export type SheetSettings = z.infer<typeof sheetSettingsSchema> & { spreadsheetId: string; gid: number; title: string; tab: string };

/** The columns the app reads off one sheet row, found by header name. */
export type SheetRow = {
  brand: string;
  /** `Shorten name`, else `Item name`. */
  name: string;
  fullName: string;
  itemLink: string;
  affLink: string;
  caption: string;
  price: string;
  videoStatus: string;
  status: string;
  rawUrl: string;
};

export type SheetFile = { id: string; name: string; size: number; md5: string | null };

/** app.db copies: daily, kept on the iMac and in a folder of the connected Drive account. */
export type BackupStatus = { running: boolean; last: { at: number; file: string; error: string | null } | null; folder: DriveFolder | null; every: number };

/** A footage folder on Drive read for the New video form, before anything is downloaded. */
export type DriveInput = { folderId: string; name: string; url: string; inputDir: string; files: SheetFile[]; suggestedId: string };

/**
 * Derived on every read, in this order: skipped, then the app's own product (choosing/making/review/rendered),
 * then an open download, an error, the sheet saying it is not shot yet or already handled elsewhere, ready, new.
 */
export const SHEET_STATES = ["new", "downloading", "ready", "error", "making", "choosing", "review", "rendered", "unshot", "outside", "skipped"] as const;
export type SheetState = (typeof SHEET_STATES)[number];

export type SheetItem = SheetRow & {
  itemId: string;
  /** 1-based row in the sheet when last read. */
  row: number;
  inSheet: boolean;
  firstSeenAt: number;
  changedAt: number;
  state: SheetState;
  error: string | null;
  /** Files in the raw Drive folder as of the last scan or download; null until listed. */
  remote: SheetFile[] | null;
  /** How many of `remote` are already on disk with the same size. */
  local: number;
  localDir: string;
  /** The product the app made or will make for this row. */
  productId: string;
  hasProduct: boolean;
  runId: number | null;
  job: Job | null;
};

export type SheetScan = {
  id: number;
  auto: boolean;
  createdAt: number;
  finishedAt: number | null;
  error: string | null;
  rows: number;
  added: string[];
  changed: { itemId: string; from: string; to: string }[];
  removed: string[];
  queued: number;
};

export type SheetOverview = {
  connected: boolean;
  settings: SheetSettings | null;
  items: SheetItem[];
  scans: SheetScan[];
};
