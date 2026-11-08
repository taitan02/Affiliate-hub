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

export const settingsSchema = z.object({
  inputDir: z.string().min(1),
  id: z.string().regex(/^[a-z0-9-]+$/, "Id chỉ gồm chữ thường, số và dấu gạch ngang"),
  name: z.string().min(1, "Nhập tên sản phẩm"),
  shopeeUrl: z.string().optional(),
  price: z.string().optional(),
  notes: z.string().optional(),
  disabledRules: z.array(z.string()),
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

// Scene bodies stay open here: the studio's own zod schema validates them after Claude answers.
const scene = z.object({ id: z.string() }).catchall(z.unknown());
const zoom = z.object({ scale: z.number(), x: z.number(), y: z.number() });

export const OPENING_KINDS = ["footage", "checklist", "chat", "search"] as const;
export type OpeningKind = (typeof OPENING_KINDS)[number];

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

export type VoiceOption = { provider: "edge" | "vieneu"; name: string; rate?: string; label: string; sample?: string };

export const selectionSchema = z.object({
  hookId: z.string(),
  opening: z.enum(OPENING_KINDS),
  audio: z.enum(["voice", "music"]),
  voice: z.object({ provider: z.enum(["edge", "vieneu"]), name: z.string(), rate: z.string().optional() }).optional(),
  trackFile: z.string().optional(),
  style: z.enum(["cinematic", "sale", "minimal", "unbox"]),
  titleFont: z.enum(["inter", "bevietnam"]),
  captionMode: z.enum(["chunk", "karaoke"]),
  upscale: z.boolean(),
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
  matte: "Tách nền cho chữ sau chủ thể",
  voice: "Sinh giọng",
  music: "Chuẩn bị nhạc nền",
  check: "Kiểm tra độ dài clip",
  revise: "Claude sửa theo yêu cầu",
  render: "Render",
  "radar-scan": "Quét các nguồn",
  "radar-score": "Claude chấm điểm và soạn trả lời",
};

/** One finished execution of a job; a retried job keeps every earlier one. */
export type JobAttempt = { startedAt: number; finishedAt: number | null; status: JobStatus; error: string | null };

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
};

/** How long a step usually takes, from its recent successful runs, and how often it has gone wrong. */
export type StepStat = { step: string; done: number; typicalMs: number | null; maxMs: number | null; failures: number };

export type Run = {
  id: number;
  productId: string;
  stage: Stage;
  settings: Settings;
  inputs: InputScan | null;
  analysis: Analysis | null;
  voices: VoiceOption[];
  selection: Selection | null;
  music: MusicSuggestions | null;
  createdAt: number;
};

export type Variant = {
  id: string;
  file: string;
  composition: "ProductAd" | "MusicAd";
  hasVoice: boolean;
  video: string | null;
  cover: string | null;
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
  shopeeUrl: string | null;
  /** Hidden from the board until restored; nothing on disk changes. */
  archived: boolean;
};

export const musicAnswerSchema = z.object({
  picks: z.array(z.object({ track: z.number(), reason: z.string() })),
  keywords: z.array(z.string()),
});
/** Claude's pick of library tracks for one run; `ranked` is the library it saw, so later additions show as unranked. */
export type MusicSuggestions = { picks: { file: string; reason: string }[]; keywords: string[]; ranked: string[] };

export type Track = { file: string; title: string; source: "library" | "product"; sourceUrl: string | null };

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
  mapping: CsvMapping | null;
};

export const MIN_LEAD_SCORE = 60;

export const scoreSchema = z.object({
  results: z.array(
    z.object({
      id: z.number(),
      productId: z.string().nullable(),
      score: z.number(),
      topic: z.string(),
      draft: z.string(),
    }),
  ),
});

export const SOURCE_IDS = ["tinhte", "youtube", "web", "facebook", "threads"] as const;
export type SourceId = (typeof SOURCE_IDS)[number];
export const SOURCE_LABELS: Record<SourceId, string> = {
  tinhte: "Tinhte",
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
  score: number | null;
  productId: string | null;
  topic: string | null;
  draft: string | null;
  link: string | null;
  status: "new" | "replied" | "dismissed";
};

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
  dailyLimit: number;
  repliedToday: number;
  /** Jobs of the latest scan. */
  jobs: Job[];
  scans: ScanSummary[];
};
