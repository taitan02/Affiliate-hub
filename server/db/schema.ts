import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Analysis, BuyersStep, SeriesKind, DriveUpload, FollowReply, LeadIntent, SheetFile, SheetRow, SheetScan, InputScan, Lane, JobAsk, JobAttempt, MusicSuggestions, ScanSource, Selection, Settings, SourceId, Stage, JobStatus, VoiceOption } from "../../shared/contract.ts";
import type { CarouselStage, CriterionKey, Hook, Idea, IdeaRequest, PageInfo, Research, ScoreAnswer, Spec } from "../../shared/carousel.ts";

export const products = sqliteTable("products", {
  id: text("id").primaryKey(),
  /** Overrides the name typed when creating a run; the only name for products made before the app. */
  name: text("name"),
  shopeeUrl: text("shopee_url"),
  claudeSession: text("claude_session"),
  archivedAt: integer("archived_at"),
});

export const runs = sqliteTable("runs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  productId: text("product_id").notNull(),
  /** Null on runs from before variants: they made `<productId>` in product.json. */
  variantId: text("variant_id"),
  stage: text("stage").$type<Stage>().notNull(),
  settings: text("settings", { mode: "json" }).$type<Settings>().notNull(),
  inputs: text("inputs", { mode: "json" }).$type<InputScan>(),
  analysis: text("analysis", { mode: "json" }).$type<Analysis>(),
  voices: text("voices", { mode: "json" }).$type<VoiceOption[]>().notNull().default([]),
  selection: text("selection", { mode: "json" }).$type<Selection>(),
  music: text("music", { mode: "json" }).$type<MusicSuggestions>(),
  createdAt: integer("created_at").notNull(),
});

export const jobs = sqliteTable("jobs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  productId: text("product_id").notNull(),
  runId: integer("run_id"),
  step: text("step").notNull(),
  lane: text("lane").$type<Lane>().notNull(),
  status: text("status").$type<JobStatus>().notNull(),
  payload: text("payload", { mode: "json" }).$type<Record<string, string>>().notNull().default({}),
  progress: integer("progress"),
  detail: text("detail"),
  log: text("log").notNull().default(""),
  error: text("error"),
  createdAt: integer("created_at"),
  startedAt: integer("started_at"),
  finishedAt: integer("finished_at"),
  attempts: text("attempts", { mode: "json" }).$type<JobAttempt[]>().notNull().default([]),
  ask: text("ask", { mode: "json" }).$type<JobAsk>(),
  waitedMs: integer("waited_ms").notNull().default(0),
});

export const posts = sqliteTable("posts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  productId: text("product_id").notNull(),
  variantId: text("variant_id").notNull(),
  platform: text("platform").notNull(),
  tag: text("tag").notNull().unique(),
  affiliateLink: text("affiliate_link"),
  postUrl: text("post_url"),
  postedAt: integer("posted_at"),
  createdAt: integer("created_at").notNull(),
});

export const orders = sqliteTable("orders", {
  key: text("key").primaryKey(),
  orderId: text("order_id").notNull(),
  tag: text("tag"),
  status: text("status").$type<"pending" | "completed" | "cancelled">().notNull(),
  statusRaw: text("status_raw").notNull(),
  amount: integer("amount").notNull(),
  commission: integer("commission").notNull(),
  orderedAt: text("ordered_at"),
  importedAt: integer("imported_at").notNull(),
});

export const preferences = sqliteTable("preferences", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).notNull(),
});

export const keywords = sqliteTable("keywords", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  keyword: text("keyword").notNull().unique(),
});

export const videos = sqliteTable(
  "videos",
  {
    keyword: text("keyword").notNull(),
    videoId: text("video_id").notNull(),
    title: text("title").notNull(),
    channel: text("channel").notNull(),
    publishedAt: text("published_at").notNull(),
    views: integer("views").notNull(),
    comments: integer("comments").notNull(),
  },
  (t) => [primaryKey({ columns: [t.keyword, t.videoId] })],
);

export const leads = sqliteTable("leads", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  source: text("source").$type<SourceId>().notNull(),
  externalId: text("external_id").notNull().unique(),
  url: text("url"),
  author: text("author"),
  context: text("context"),
  body: text("body").notNull(),
  publishedAt: text("published_at"),
  status: text("status").$type<"new" | "replied" | "dismissed">().notNull().default("new"),
  score: integer("score"),
  productId: text("product_id"),
  topic: text("topic"),
  draft: text("draft"),
  createdAt: integer("created_at").notNull(),
  repliedAt: integer("replied_at"),
  scanId: integer("scan_id"),
  intent: text("intent").$type<LeadIntent>(),
  keyword: text("keyword"),
  /** Tinhte thread the post sits in, so replies after ours can be read again. */
  threadUrl: text("thread_url"),
  /** Affiliate link made on Shopee with this lead's own Sub_id (`radar<id>`). */
  ownLink: text("own_link"),
  /** Sub_id of the link that went out with the reply. */
  replyTag: text("reply_tag"),
  followReplies: text("follow_replies", { mode: "json" }).$type<FollowReply[]>().notNull().default([]),
  followSeenAt: integer("follow_seen_at"),
});

// One row per press of "Quét"; its jobs carry the id in payload.scanId.
export const scans = sqliteTable("scans", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  keywords: text("keywords", { mode: "json" }).$type<string[]>().notNull(),
  sources: text("sources", { mode: "json" }).$type<ScanSource[]>().notNull().default([]),
  createdAt: integer("created_at").notNull(),
});

export const tracks = sqliteTable("tracks", {
  file: text("file").primaryKey(),
  title: text("title").notNull(),
  sourceUrl: text("source_url"),
  contentId: integer("content_id", { mode: "boolean" }),
});

// One row per press of "Đưa lên Drive"; files fill in as each one finishes, finishedAt stays null if the job stopped.
export const uploads = sqliteTable("uploads", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  productId: text("product_id").notNull(),
  jobId: integer("job_id").notNull(),
  itemId: text("item_id").notNull(),
  parentId: text("parent_id").notNull(),
  parentName: text("parent_name").notNull(),
  folderId: text("folder_id").notNull(),
  folderName: text("folder_name").notNull(),
  files: text("files", { mode: "json" }).$type<DriveUpload["files"]>().notNull().default([]),
  createdAt: integer("created_at").notNull(),
  finishedAt: integer("finished_at"),
});

// One row per Itemid ever seen in the team sheet; state is derived on read, see SheetItem.
export const sheetItems = sqliteTable("sheet_items", {
  itemId: text("item_id").primaryKey(),
  row: integer("row").notNull(),
  data: text("data", { mode: "json" }).$type<SheetRow>().notNull(),
  inSheet: integer("in_sheet", { mode: "boolean" }).notNull().default(true),
  firstSeenAt: integer("first_seen_at").notNull(),
  changedAt: integer("changed_at").notNull(),
  skippedAt: integer("skipped_at"),
  remote: text("remote", { mode: "json" }).$type<SheetFile[]>(),
  error: text("error"),
});

export const sheetScans = sqliteTable("sheet_scans", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  auto: integer("auto", { mode: "boolean" }).notNull(),
  rows: integer("rows").notNull().default(0),
  added: text("added", { mode: "json" }).$type<string[]>().notNull().default([]),
  changed: text("changed", { mode: "json" }).$type<SheetScan["changed"]>().notNull().default([]),
  removed: text("removed", { mode: "json" }).$type<string[]>().notNull().default([]),
  queued: integer("queued").notNull().default(0),
  error: text("error"),
  createdAt: integer("created_at").notNull(),
  finishedAt: integer("finished_at"),
});

// A product with a row here is a "Người mua nói gì" or a versus video (`kind`); every other product is a footage video.
export const buyers = sqliteTable("buyers", {
  productId: text("product_id").primaryKey(),
  kind: text("kind").$type<SeriesKind>().notNull().default("buyers"),
  stage: text("stage").$type<BuyersStep>().notNull(),
  /** Shopee item the video is about, so it can point at a footage video of the same item. */
  itemId: text("item_id"),
  links: text("links", { mode: "json" }).$type<string[]>().notNull().default([]),
  /** Made in the studio before the app; picked up at startup from its buyers.json or versus.json. */
  imported: integer("imported", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at").notNull(),
});

export const buyersVersions = sqliteTable("buyers_versions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  productId: text("product_id").notNull(),
  n: integer("n").notNull(),
  spec: text("spec").notNull(),
  video: text("video"),
  contactSheet: text("contact_sheet"),
  qc: text("qc"),
  feedback: text("feedback"),
  createdAt: integer("created_at").notNull(),
});

// ───────────── Carousel (TikTok photo posts) ─────────────

// One row per Shopee item ever seen in the reference sheet; inSheet goes false when a reload no longer finds it.
export const marketItems = sqliteTable("market_items", {
  itemId: text("item_id").primaryKey(),
  rank: integer("rank").notNull(),
  name: text("name").notNull(),
  l1: text("l1").notNull().default(""),
  l2: text("l2").notNull().default(""),
  l3: text("l3").notNull().default(""),
  shop: text("shop").notNull().default(""),
  shopId: text("shop_id").notNull().default(""),
  price: integer("price"),
  url: text("url").notNull().default(""),
  affUrl: text("aff_url").notNull().default(""),
  period: text("period").notNull().default(""),
  inSheet: integer("in_sheet", { mode: "boolean" }).notNull().default(true),
  firstSeenAt: integer("first_seen_at").notNull(),
  changedAt: integer("changed_at").notNull(),
});

export const marketLoads = sqliteTable("market_loads", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  rows: integer("rows").notNull().default(0),
  added: integer("added").notNull().default(0),
  changed: integer("changed").notNull().default(0),
  removed: integer("removed").notNull().default(0),
  error: text("error"),
  createdAt: integer("created_at").notNull(),
});

// One row per press of "Lên ý tưởng" or "Lên danh sách khác" (parentId points at the list it replaces).
export const ideaBatches = sqliteTable("idea_batches", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  parentId: integer("parent_id"),
  request: text("request", { mode: "json" }).$type<IdeaRequest>().notNull(),
  feedback: text("feedback"),
  ideas: text("ideas", { mode: "json" }).$type<Idea[]>(),
  createdAt: integer("created_at").notNull(),
});

// Shared by every carousel that uses the item, so a product is read and researched once.
export const productProfiles = sqliteTable("product_profiles", {
  itemId: text("item_id").primaryKey(),
  page: text("page", { mode: "json" }).$type<PageInfo>(),
  pageAt: integer("page_at"),
  images: text("images", { mode: "json" }).$type<string[]>().notNull().default([]),
  research: text("research", { mode: "json" }).$type<Research>(),
  researchAt: integer("research_at"),
  score: text("score", { mode: "json" }).$type<ScoreAnswer>(),
  scoreAt: integer("score_at"),
  overrides: text("overrides", { mode: "json" }).$type<Partial<Record<CriterionKey, number>>>().notNull().default({}),
});

export const carousels = sqliteTable("carousels", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  batchId: integer("batch_id"),
  idea: text("idea", { mode: "json" }).$type<Idea>().notNull(),
  itemIds: text("item_ids", { mode: "json" }).$type<string[]>().notNull(),
  stage: text("stage").$type<CarouselStage>().notNull(),
  hooks: text("hooks", { mode: "json" }).$type<Hook[]>().notNull().default([]),
  hook: integer("hook"),
  spec: text("spec", { mode: "json" }).$type<Spec>(),
  ignored: text("ignored", { mode: "json" }).$type<string[]>().notNull().default([]),
  exportedAt: integer("exported_at"),
  createdAt: integer("created_at").notNull(),
});

export const carouselVersions = sqliteTable("carousel_versions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  carouselId: integer("carousel_id").notNull(),
  n: integer("n").notNull(),
  spec: text("spec", { mode: "json" }).$type<Spec>().notNull(),
  feedback: text("feedback"),
  createdAt: integer("created_at").notNull(),
});
