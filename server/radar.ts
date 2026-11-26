import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  keywordIdeasSchema,
  leadTag,
  MIN_LEAD_SCORE,
  scoreSchema,
  SOURCE_IDS,
  SOURCE_LABELS,
  type DemandGap,
  type FollowReply,
  type FollowUp,
  type JobStatus,
  type KeywordIdea,
  type Lead,
  type LeadStat,
  type RadarOverview,
  type RadarSource,
  type ScanDetail,
  type ScanSource,
  type ScanSummary,
  type SourceId,
  type VozPost,
} from "../shared/contract.ts";
import { accountState } from "./accounts.ts";
import { askClaude } from "./claude.ts";
import { config } from "./config.ts";
import { db, getPreference, schema, setPreference } from "./db/index.ts";
import { crawlForum, threadRepliesSince } from "./forum.ts";
import { enqueue, toJob, type JobContext } from "./jobs/queue.ts";
import { scansKey, searchSocial, SOCIAL_LIMITS } from "./social.ts";
import { listProducts } from "./studio.ts";

const { jobs, keywords, leads, posts, scans, videos } = schema;

export const RADAR_ID = "radar";
const SCORING_MODEL = "haiku";
const BATCH_SIZE = 30;
const MAX_BATCHES = 3;
const VIDEOS_PER_KEYWORD = 5;
const COMMENT_MAX_AGE_DAYS = 60;
const VIDEO_WINDOW_DAYS = 90;
const SEARCH_LIMIT = 100;
const DEFAULT_DAILY_LIMIT = 10;
const LIMIT_KEY = "radarDailyLimit";
const SEARCH_WARNING_AT = 80;
const WEB_RESULTS = 10;
const WEB_CREDITS = 1000;
const WEB_WARNING_AT = 900;
const DOMAINS_KEY = "webDomains";
const DEFAULT_DOMAINS = ["voz.vn", "tinhte.vn", "webtretho.com"];
const VOZ_MAX_AGE_DAYS = 60;
const BODY_LIMIT = 1200;
const FOLLOW_DAYS = 14;
const FOLLOW_MAX = 10;
const SELLER_TOPIC = "Bài bán hàng";
const GAP_TOPICS = 8;
const IDEAS_LIMIT = 8;
const IDEA_SAMPLES = 15;

// Loose on purpose: it only decides what Haiku gets to see. Broken gear and gifts are needs too, not just "nên mua".
const INTENT =
  /\?|mua|tư vấn|nên|loại nào|ở đâu|link|giá|bao nhiêu|shop|có .* không|sạc|pin|quạt|hỏng|hư|chết|thay|quà|tặng|so sánh|hay là|setup|góc làm việc|recommend|gợi ý|ai biết|cần tìm|xin review/i;

// Sellers are scored 0 without spending Haiku on them. A price alone is weak because buyers state budgets ("tầm 300k").
const SELLER = [
  /(?<![\d.,])(?:\+?84|0)(?:[\s.-]?\d){9}(?!\d)/u,
  /shopee\.vn|shp\.ee|lazada\.vn|tiktok\.com\/@[^\s]+\/product/iu,
  /(?<!\p{L})(?:bán sỉ|giá sỉ|tổng kho|nhận order|chốt đơn|link mua|đặt hàng (?:ở|tại) đây|mua (?:chính hãng )?tại đây|thanh l[ýí]|lh|liên hệ)(?!\p{L})/iu,
];
const SELLER_HINTS = [
  /\d+(?:[.,]\d+)*\s*(?:k|đ|vnđ|vnd|tr|triệu|củ)(?!\p{L})/iu,
  /(?<!\p{L})(?:sỉ|order|zalo|inbox|ib|freeship|sẵn hàng|ship cod)(?!\p{L})/iu,
];
const isSeller = (text: string) => SELLER.some((re) => re.test(text)) || SELLER_HINTS.every((re) => re.test(text));

type SearchResponse = {
  items: { id: { videoId?: string }; snippet: { title: string; channelTitle: string; publishedAt: string } }[];
};
type VideosResponse = { items: { id: string; statistics: { viewCount?: string; commentCount?: string } }[] };
type CommentsResponse = {
  items: {
    id: string;
    snippet: {
      topLevelComment: { snippet: { textDisplay: string; authorDisplayName: string; publishedAt: string } };
    };
  }[];
};

type TavilyResponse = { results: { title: string; url: string; content: string; published_date?: string | null }[] };

class QuotaReached extends Error {}
class WebLimitReached extends Error {
  constructor(
    message: string,
    readonly monthly: boolean,
  ) {
    super(message);
  }
}

class YouTubeError extends Error {
  constructor(
    message: string,
    readonly reason: string | undefined,
  ) {
    super(message);
  }
}

async function youtube<T>(resource: string, params: Record<string, string>, signal: AbortSignal) {
  const query = new URLSearchParams({ ...params, key: config.youtubeKey });
  const res = await fetch(`${config.youtubeApi}/${resource}?${query}`, { signal });
  const body = (await res.json()) as T & { error?: { message: string; errors?: { reason: string }[] } };
  if (!res.ok) {
    const reason = body.error?.errors?.[0]?.reason ?? "";
    if (res.status === 429 || /quota|ratelimit/i.test(reason)) throw new QuotaReached("YouTube báo đã chạm giới hạn miễn phí");
    throw new YouTubeError(body.error?.message ?? `YouTube HTTP ${res.status}`, body.error?.errors?.[0]?.reason);
  }
  return body;
}

// Search has its own budget of 100 calls a day; the reset is on Pacific time.
const pacificDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const searchKey = () => `ytSearches:${pacificDay()}`;
const blockedKey = () => `ytBlocked:${pacificDay()}`;

export const setDailyLimit = (limit: number) => setPreference(LIMIT_KEY, Math.max(1, Math.round(limit)));

const webDomains = () => getPreference<string[]>(DOMAINS_KEY, DEFAULT_DOMAINS);
export function setWebDomains(domains: string[]) {
  const clean = domains
    .map((d) => d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0])
    .filter(Boolean);
  setPreference(DOMAINS_KEY, [...new Set(clean)]);
}

// Free credits are counted per calendar month here; Tavily's own 432 response is still the real stop.
const month = () => new Date().toISOString().slice(0, 7);
const creditsKey = () => `tavilyCredits:${month()}`;
const webBlockedKey = () => `tavilyBlocked:${month()}`;

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

const SOURCES_KEY = "radarSources";
const errorKey = (id: SourceId) => `sourceError:${id}`;
const toggles = () => getPreference<Partial<Record<SourceId, boolean>>>(SOURCES_KEY, {});
// Account sources are opt-in because they carry a ban risk.
const isEnabled = (id: SourceId) => toggles()[id] ?? !(id === "facebook" || id === "threads");
export const setSourceEnabled = (id: SourceId, enabled: boolean) => setPreference(SOURCES_KEY, { ...toggles(), [id]: enabled });

function isReady(id: SourceId) {
  if (id === "youtube") return !!config.youtubeKey;
  if (id === "web") return !!config.tavilyKey;
  if (id === "facebook" || id === "threads") return accountState(id).state === "ok";
  return true;
}

const SCAN_HISTORY = 30;

// voz is read by the extension in the user's Chrome and posted back, see addVozPosts.
type ServerSource = Exclude<SourceId, "voz">;

export function startScan() {
  const words = db.select().from(keywords).all().map((k) => k.keyword);
  if (words.length === 0) throw new Error("Thêm ít nhất một từ khoá trước khi quét");
  const { id } = db.insert(scans).values({ keywords: words, createdAt: Date.now() }).returning({ id: scans.id }).get();
  const payload = { scanId: String(id) };
  enqueue(RADAR_ID, null, "ai", [{ step: "radar-scan", payload }, { step: "radar-score", payload }]);
  return id;
}

export async function radarScan(ctx: JobContext) {
  const scanId = Number(ctx.job.payload.scanId);
  const scan = db.select().from(scans).where(eq(scans.id, scanId)).get();
  if (!scan) throw new Error("Không tìm thấy lần quét này trong lịch sử");
  const words = scan.keywords;
  if (words.length === 0) throw new Error("Lần quét này không ghi lại từ khoá, hãy bấm Quét để tạo lần mới");
  const active = SOURCE_IDS.filter((id): id is ServerSource => id !== "voz" && isEnabled(id) && isReady(id));
  if (active.length === 0) {
    if (isEnabled("voz")) {
      ctx.log("Chỉ có voz, extension trong Chrome sẽ gửi kết quả lên");
      return;
    }
    throw new Error("Chưa có nguồn nào vừa bật vừa sẵn sàng");
  }
  const results: ScanSource[] = active.map((source) => ({ source, error: null }));
  const record = () => recordSources(scanId, results);
  record();

  const runners: Record<ServerSource, (share: (fraction: number) => number) => Promise<number>> = {
    tinhte: (share) => crawlForum(ctx, words, INTENT, share),
    youtube: (share) => scanYoutube(ctx, words, share),
    web: (share) => scanWeb(ctx, words, share),
    facebook: (share) => searchSocial(ctx, "facebook", words, share),
    threads: (share) => searchSocial(ctx, "threads", words, share),
  };
  // One source failing must not stop the others; its error is shown on its own row.
  let failed = 0;
  for (const [n, id] of active.entries()) {
    try {
      const added = await runners[id]((fraction) => Math.round(((n + fraction) / active.length) * 100));
      setPreference(errorKey(id), "");
      ctx.log(`${SOURCE_LABELS[id]}: thêm ${added} mục mới`);
    } catch (err) {
      if (ctx.signal.aborted) throw err;
      failed++;
      const message = err instanceof Error ? err.message : String(err);
      setPreference(errorKey(id), message);
      results[n] = { source: id, error: message };
      record();
      ctx.log(`${SOURCE_LABELS[id]} lỗi: ${message}`);
    }
  }
  if (failed === active.length) throw new Error("Tất cả nguồn đều lỗi, xem chi tiết ở từng nguồn");
  await checkFollowUps(ctx);
}

// voz reports from the browser while the server sources are still running, so each writer keeps the other's rows.
function recordSources(scanId: number, rows: ScanSource[]) {
  const current = db.select({ sources: scans.sources }).from(scans).where(eq(scans.id, scanId)).get()?.sources ?? [];
  const kept = current.filter((s) => !rows.some((r) => r.source === s.source));
  db.update(scans).set({ sources: [...kept, ...rows] }).where(eq(scans.id, scanId)).run();
}

export function addVozPosts(scanId: number, found: VozPost[], error: string | null) {
  if (!db.select({ id: scans.id }).from(scans).where(eq(scans.id, scanId)).get()) throw new Error("Không có lần quét này");
  const cutoff = daysAgo(VOZ_MAX_AGE_DAYS);
  let added = 0;
  for (const post of found) {
    if (post.publishedAt && new Date(post.publishedAt) < cutoff) continue;
    if (!INTENT.test(`${post.title} ${post.text}`)) continue;
    const { changes } = db
      .insert(leads)
      .values({
        source: "voz",
        externalId: `voz:${post.url}`,
        url: post.url,
        author: post.author,
        context: post.title,
        body: post.text.trim().slice(0, BODY_LIMIT),
        publishedAt: post.publishedAt,
        createdAt: Date.now(),
        scanId,
        keyword: post.keyword,
      })
      .onConflictDoNothing()
      .run();
    added += changes;
  }
  recordSources(scanId, [{ source: "voz", error }]);
  setPreference(errorKey("voz"), error ?? "");
  if (added > 0) enqueue(RADAR_ID, null, "ai", [{ step: "radar-score", payload: { scanId: String(scanId) } }]);
  return added;
}

type RepliesResponse = { items: { snippet: { textDisplay: string; authorDisplayName: string; publishedAt: string } }[] };

// Only sources that can be re-read without an account; anything said after our reply is shown, ours included.
async function checkFollowUps(ctx: JobContext) {
  const due = db
    .select()
    .from(leads)
    .where(and(eq(leads.status, "replied"), gte(leads.repliedAt, daysAgo(FOLLOW_DAYS).getTime()), inArray(leads.source, ["youtube", "tinhte"])))
    .orderBy(desc(leads.repliedAt))
    .limit(FOLLOW_MAX)
    .all()
    .filter((lead) => (lead.source === "youtube" ? !!config.youtubeKey : !!lead.threadUrl));
  if (due.length === 0) return;
  ctx.progress(100, "Đọc lại các bài đã trả lời");
  let fresh = 0;
  for (const lead of due) {
    const since = Math.max(lead.repliedAt ?? 0, lead.followSeenAt ?? 0);
    let replies: FollowReply[];
    try {
      if (lead.source === "youtube") {
        const body = await youtube<RepliesResponse>(
          "comments",
          { part: "snippet", parentId: lead.externalId.replace(/^youtube:/, ""), maxResults: "50", textFormat: "plainText" },
          ctx.signal,
        );
        replies = body.items
          .filter((c) => new Date(c.snippet.publishedAt).getTime() > since)
          .map((c) => ({ author: c.snippet.authorDisplayName, text: c.snippet.textDisplay, at: c.snippet.publishedAt }));
      } else {
        replies = await threadRepliesSince(lead.threadUrl ?? "", since, ctx.signal);
      }
    } catch (err) {
      if (ctx.signal.aborted) throw err;
      ctx.log(`Không đọc lại được ${lead.url ?? lead.externalId}: ${err instanceof Error ? err.message : String(err)}`);
      if (err instanceof QuotaReached) break;
      continue;
    }
    if (replies.length > lead.followReplies.length) fresh++;
    db.update(leads).set({ followReplies: replies }).where(eq(leads.id, lead.id)).run();
  }
  ctx.log(`Đọc lại ${due.length} bài đã trả lời, ${fresh} bài có phản hồi mới`);
}

// A quota ends the source quietly: what was found before it is still worth scoring.
async function scanYoutube(ctx: JobContext, words: string[], share: (fraction: number) => number) {
  let added = 0;
  try {
    for (const [i, keyword] of words.entries()) added += await scanKeyword(ctx, keyword, share(i / words.length));
  } catch (err) {
    if (!(err instanceof QuotaReached)) throw err;
    setPreference(blockedKey(), true);
    ctx.log(`Dừng quét YouTube: ${err.message}`);
  }
  return added;
}

async function scanWeb(ctx: JobContext, words: string[], share: (fraction: number) => number) {
  let added = 0;
  try {
    for (const [i, keyword] of words.entries()) added += await searchWeb(ctx, keyword, share(i / words.length));
  } catch (err) {
    if (!(err instanceof WebLimitReached)) throw err;
    if (err.monthly) setPreference(webBlockedKey(), true);
    ctx.log(`Dừng quét web: ${err.message}`);
  }
  return added;
}

async function searchWeb(ctx: JobContext, keyword: string, percent: number) {
  const used = getPreference(creditsKey(), 0);
  if (used >= WEB_CREDITS || getPreference(webBlockedKey(), false)) throw new WebLimitReached("đã hết credit Tavily tháng này", true);
  ctx.progress(percent, `Tavily: ${keyword}`);
  const domains = webDomains();
  const res = await fetch(`${config.tavilyApi}/search`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.tavilyKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      query: keyword,
      search_depth: "basic",
      max_results: WEB_RESULTS,
      time_range: "month",
      country: "vietnam",
      language: "vi",
      include_published_date: true,
      ...(domains.length > 0 ? { include_domains: domains } : {}),
    }),
    signal: ctx.signal,
  });
  if (res.status === 429) throw new WebLimitReached("Tavily báo gọi quá nhanh, thử lại sau ít phút", false);
  if (res.status === 432 || res.status === 433) throw new WebLimitReached("Tavily báo đã hết credit của gói", true);
  if (res.status === 401) throw new Error("TAVILY_API_KEY không hợp lệ");
  const body = (await res.json()) as TavilyResponse & { detail?: { error?: string } };
  if (!res.ok) throw new Error(body.detail?.error ?? `Tavily HTTP ${res.status}`);
  setPreference(creditsKey(), used + 1);

  let added = 0;
  for (const result of body.results) {
    const text = result.content.trim();
    if (text.length < 20) continue;
    const published = result.published_date ? new Date(result.published_date) : null;
    const { changes } = db
      .insert(leads)
      .values({
        source: "web",
        externalId: `web:${result.url}`,
        url: result.url,
        context: result.title,
        body: text,
        publishedAt: published && !Number.isNaN(published.getTime()) ? published.toISOString() : null,
        createdAt: Date.now(),
        scanId: Number(ctx.job.payload.scanId),
        keyword,
      })
      .onConflictDoNothing()
      .run();
    added += changes;
  }
  return added;
}

async function scanKeyword(ctx: JobContext, keyword: string, percent: number) {
  let added = 0;
  const used = getPreference(searchKey(), 0);
  if (used >= SEARCH_LIMIT) throw new QuotaReached("đã dùng hết 100 lượt search hôm nay");
  ctx.progress(percent, `YouTube: ${keyword}`);
  const search = await youtube<SearchResponse>(
    "search",
    {
      part: "snippet",
      q: keyword,
      type: "video",
      regionCode: "VN",
      relevanceLanguage: "vi",
      maxResults: "10",
      publishedAfter: daysAgo(VIDEO_WINDOW_DAYS).toISOString(),
    },
    ctx.signal,
  );
  setPreference(searchKey(), used + 1);

  const found = search.items.filter((item) => item.id.videoId);
  if (found.length === 0) return 0;
  const stats = await youtube<VideosResponse>(
    "videos",
    { part: "statistics", id: found.map((item) => item.id.videoId).join(",") },
    ctx.signal,
  );
  const statsById = new Map(stats.items.map((item) => [item.id, item.statistics]));
  const rows = found.map((item) => {
    const videoId = item.id.videoId ?? "";
    const s = statsById.get(videoId);
    return {
      keyword,
      videoId,
      title: item.snippet.title,
      channel: item.snippet.channelTitle,
      publishedAt: item.snippet.publishedAt,
      views: Number(s?.viewCount ?? 0),
      comments: Number(s?.commentCount ?? 0),
    };
  });
  for (const row of rows) {
    db.insert(videos)
      .values(row)
      .onConflictDoUpdate({ target: [videos.keyword, videos.videoId], set: { views: row.views, comments: row.comments } })
      .run();
  }

  const busiest = rows.filter((r) => r.comments > 0).sort((a, b) => b.comments - a.comments).slice(0, VIDEOS_PER_KEYWORD);
  for (const video of busiest) {
    let thread: CommentsResponse;
    try {
      thread = await youtube<CommentsResponse>(
        "commentThreads",
        { part: "snippet", videoId: video.videoId, order: "time", maxResults: "50", textFormat: "plainText" },
        ctx.signal,
      );
    } catch (err) {
      if (err instanceof YouTubeError && err.reason === "commentsDisabled") continue;
      throw err;
    }
    for (const item of thread.items) {
      const comment = item.snippet.topLevelComment.snippet;
      if (comment.textDisplay.length < 8 || !INTENT.test(comment.textDisplay)) continue;
      if (new Date(comment.publishedAt) < daysAgo(COMMENT_MAX_AGE_DAYS)) continue;
      const { changes } = db
        .insert(leads)
        .values({
          source: "youtube",
          externalId: `youtube:${item.id}`,
          url: `https://www.youtube.com/watch?v=${video.videoId}&lc=${item.id}`,
          author: comment.authorDisplayName,
          context: video.title,
          body: comment.textDisplay,
          publishedAt: comment.publishedAt,
          createdAt: Date.now(),
          scanId: Number(ctx.job.payload.scanId),
          keyword,
        })
        .onConflictDoNothing()
        .run();
      added += changes;
    }
  }
  return added;
}

function catalog() {
  return listProducts()
    .filter((p) => p.variants.length > 0)
    .map((p) => {
      const lines = p.variants[0]?.scenes.map((s) => s.caption ?? s.voice ?? s.text).filter(Boolean) ?? [];
      return `- ${p.id}: ${lines.join(" ").slice(0, 300)}`;
    })
    .join("\n");
}

export async function radarScore(ctx: JobContext) {
  const template = fs.readFileSync(path.join(config.root, "prompts", "radar.md"), "utf-8");
  const products = catalog();
  const productIds = new Set(listProducts().map((p) => p.id));
  const jsonSchema: Record<string, unknown> = { ...z.toJSONSchema(scoreSchema) };
  delete jsonSchema.$schema;

  const sellers = db
    .select({ id: leads.id, body: leads.body })
    .from(leads)
    .where(isNull(leads.score))
    .all()
    .filter((lead) => isSeller(lead.body))
    .map((lead) => lead.id);
  if (sellers.length > 0) {
    db.update(leads).set({ score: 0, topic: SELLER_TOPIC }).where(inArray(leads.id, sellers)).run();
    ctx.log(`Bỏ qua ${sellers.length} bài bán hàng (SĐT, link shop, giá sỉ…) không gửi cho Haiku`);
  }

  let scored = 0;
  let qualified = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const pending = db.select().from(leads).where(isNull(leads.score)).orderBy(desc(leads.id)).limit(BATCH_SIZE).all();
    if (pending.length === 0) break;
    ctx.progress(Math.round((batch / MAX_BATCHES) * 100), `${pending.length} mục`);
    const items = JSON.stringify(pending.map((l) => ({ id: l.id, source: l.source, title: l.context, text: l.body })));
    const prompt = template.replace("{{products}}", () => products).replace("{{items}}", () => items);
    const answer = await askClaude({ prompt, tools: [], model: SCORING_MODEL, jsonSchema, signal: ctx.signal, onLine: ctx.log });
    const { results } = scoreSchema.parse(answer.structured);
    const byId = new Map(results.map((r) => [r.id, r]));
    scored += pending.length;
    qualified += pending.filter((lead) => (byId.get(lead.id)?.score ?? 0) >= MIN_LEAD_SCORE).length;
    db.transaction((tx) => {
      for (const lead of pending) {
        const result = byId.get(lead.id);
        tx.update(leads)
          .set({
            score: result?.score ?? 0,
            productId: result?.productId && productIds.has(result.productId) ? result.productId : null,
            topic: result?.topic ?? null,
            intent: result?.intent ?? null,
            draft: result?.draft || null,
          })
          .where(eq(leads.id, lead.id))
          .run();
      }
    });
  }
  ctx.log(`Đã chấm ${scored} mục, ${qualified} mục từ ${MIN_LEAD_SCORE} điểm trở lên`);
}

const startOfDay = () => new Date(new Date().setHours(0, 0, 0, 0)).getTime();

// YouTube resets at midnight Pacific, which is 14:00 or 15:00 in Vietnam depending on daylight saving.
function limitWarning() {
  const used = getPreference(searchKey(), 0);
  const reset = "Quota miễn phí hồi lại vào khoảng 14–15 giờ chiều.";
  if (getPreference(blockedKey(), false) || used >= SEARCH_LIMIT) {
    return `YouTube đã chạm giới hạn miễn phí hôm nay nên lần quét vừa rồi có thể chưa hết từ khoá. ${reset}`;
  }
  if (used >= SEARCH_WARNING_AT) return `Đã dùng ${used}/${SEARCH_LIMIT} lượt search hôm nay. ${reset}`;
  return null;
}

function webWarning() {
  const used = getPreference(creditsKey(), 0);
  if (getPreference(webBlockedKey(), false) || used >= WEB_CREDITS) {
    return "Tavily đã hết credit miễn phí tháng này nên phần quét web tạm dừng tới đầu tháng sau.";
  }
  if (used >= WEB_WARNING_AT) return `Đã dùng ${used}/${WEB_CREDITS} credit Tavily tháng này.`;
  return null;
}

const shortDate = (time: number) => new Date(time).toLocaleDateString("vi-VN", { day: "numeric", month: "numeric" });

function accountRow(id: "facebook" | "threads"): Pick<RadarSource, "status" | "warning" | "account" | "ready"> {
  const { state, until } = accountState(id);
  const label = SOURCE_LABELS[id];
  const { scansPerDay } = SOCIAL_LIMITS[id];
  const rows: Record<typeof state, Pick<RadarSource, "status" | "warning">> = {
    none: { status: "Chưa đăng nhập", warning: null },
    login: { status: "Đang chờ bạn đăng nhập trong cửa sổ Chrome", warning: null },
    ok: { status: `Đã đăng nhập · ${getPreference(scansKey(id), 0)}/${scansPerDay} lần quét hôm nay`, warning: null },
    checkpoint: {
      status: "Bị yêu cầu xác minh",
      warning: `${label} đang bắt xác minh tài khoản. Mở ${label} trên điện thoại để xác minh, nghỉ quét 2–3 ngày rồi mới đăng nhập lại ở đây.`,
    },
    limited: {
      status: `Đang nghỉ đến ${until ? shortDate(until) : "khi hết hạn chế"}`,
      warning: `${label} báo bạn đang thao tác quá nhiều. App tự dừng quét nguồn này đến ${until ? shortDate(until) : "khi hết hạn chế"}. Đừng thử quét sớm hơn: bị chặn lần nữa thì thời gian khoá sẽ dài hơn.`,
    },
    expired: { status: "Phiên đăng nhập đã hết", warning: "Đăng nhập lại để tiếp tục quét nguồn này." },
  };
  return { ...rows[state], account: state, ready: state === "ok" };
}

function sourceRows(): RadarSource[] {
  return SOURCE_IDS.map((id) => {
    const error = getPreference(errorKey(id), "") || null;
    const base = { id, label: SOURCE_LABELS[id], enabled: isEnabled(id) };
    if (id === "facebook" || id === "threads") {
      const row = accountRow(id);
      return { ...base, ...row, warning: row.warning ?? error };
    }
    if (id === "youtube") {
      return {
        ...base,
        account: null,
        ready: !!config.youtubeKey,
        status: config.youtubeKey ? `${getPreference(searchKey(), 0)}/${SEARCH_LIMIT} lượt tìm hôm nay` : "Cần YOUTUBE_API_KEY trong .env",
        warning: (config.youtubeKey && limitWarning()) || error,
      };
    }
    if (id === "web") {
      return {
        ...base,
        account: null,
        ready: !!config.tavilyKey,
        status: config.tavilyKey ? `${getPreference(creditsKey(), 0)}/${WEB_CREDITS} credit tháng này` : "Cần TAVILY_API_KEY trong .env",
        warning: (config.tavilyKey && webWarning()) || error,
      };
    }
    if (id === "voz") {
      return { ...base, account: null, ready: true, status: "Extension đọc kết quả tìm kiếm trong Chrome của bạn lúc bấm Quét", warning: error };
    }
    return { ...base, account: null, ready: true, status: "Đọc diễn đàn công khai, không cần đăng nhập", warning: error };
  });
}

type JobRow = typeof jobs.$inferSelect;
type LeadRow = typeof leads.$inferSelect;
type ScanRow = typeof scans.$inferSelect;

function affiliateLinks() {
  return new Map(
    db
      .select({ productId: posts.productId, link: posts.affiliateLink, tag: posts.tag })
      .from(posts)
      .where(and(eq(posts.platform, "comment"), isNotNull(posts.affiliateLink)))
      .all()
      .map((p) => [p.productId, p]),
  );
}

const toLead = (lead: LeadRow, links: ReturnType<typeof affiliateLinks>): Lead => ({
  id: lead.id,
  source: lead.source,
  url: lead.url,
  author: lead.author,
  context: lead.context,
  body: lead.body,
  publishedAt: lead.publishedAt,
  foundAt: lead.createdAt,
  score: lead.score,
  productId: lead.productId,
  topic: lead.topic,
  draft: lead.draft,
  intent: lead.intent,
  keyword: lead.keyword,
  link: lead.productId ? (links.get(lead.productId)?.link ?? null) : null,
  ownLink: lead.ownLink,
  status: lead.status,
});

type LeadPatch = { status?: "replied" | "dismissed"; draft?: string; ownLink?: string; followSeen?: boolean };

export function updateLead(id: number, patch: LeadPatch) {
  const lead = db.select().from(leads).where(eq(leads.id, id)).get();
  if (!lead) throw new Error("Không có mục này");
  const ownLink = patch.ownLink === undefined ? lead.ownLink : patch.ownLink.trim() || null;
  // The Sub_id is taken from whichever link the reply was copied with, so orders can later be traced back.
  const shared = lead.productId ? affiliateLinks().get(lead.productId)?.tag : undefined;
  db.update(leads)
    .set({
      ...(patch.draft === undefined ? {} : { draft: patch.draft }),
      ...(patch.ownLink === undefined ? {} : { ownLink }),
      ...(patch.status === "replied" ? { status: "replied", repliedAt: Date.now(), replyTag: ownLink ? leadTag(id) : (shared ?? null) } : {}),
      ...(patch.status === "dismissed" ? { status: "dismissed", repliedAt: null, replyTag: null } : {}),
      ...(patch.followSeen ? { followReplies: [], followSeenAt: Date.now() } : {}),
    })
    .where(eq(leads.id, id))
    .run();
}

const STAT_COLUMNS = { source: "source", intent: "intent", keyword: "keyword" } as const;

function leadStats(by: keyof typeof STAT_COLUMNS): LeadStat[] {
  const column = sql.raw(STAT_COLUMNS[by]);
  return db.all<LeadStat>(sql`
    select l.${column} as key,
      count(*) as found,
      sum(case when l.score >= ${MIN_LEAD_SCORE} then 1 else 0 end) as qualified,
      sum(case when l.status = 'replied' then 1 else 0 end) as replied,
      sum(case when l.status = 'replied' and l.reply_tag like 'radar%' then 1 else 0 end) as tracked,
      coalesce(sum(o.orders), 0) as orders,
      coalesce(sum(o.commission), 0) as commission
    from leads l
    left join (
      select tag, count(*) as orders, sum(commission) as commission from orders where status != 'cancelled' and tag like 'radar%' group by tag
    ) o on o.tag = l.reply_tag
    where l.${column} is not null
    group by l.${column}
    order by commission desc, replied desc, qualified desc, found desc
  `);
}

function demandGaps(): DemandGap[] {
  const rows = db
    .select({ topic: leads.topic, source: leads.source, body: leads.body, createdAt: leads.createdAt })
    .from(leads)
    .where(and(gte(leads.score, MIN_LEAD_SCORE), isNull(leads.productId), isNotNull(leads.topic)))
    .orderBy(desc(leads.createdAt))
    .all();
  const groups = new Map<string, DemandGap>();
  for (const row of rows) {
    if (!row.topic || row.topic === SELLER_TOPIC) continue;
    const gap = groups.get(row.topic) ?? { topic: row.topic, count: 0, sources: [], samples: [], lastAt: row.createdAt };
    gap.count++;
    if (!gap.sources.includes(row.source)) gap.sources.push(row.source);
    if (gap.samples.length < 2) gap.samples.push(row.body.slice(0, 240));
    groups.set(row.topic, gap);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || b.lastAt - a.lastAt).slice(0, GAP_TOPICS);
}

function followUps(links: ReturnType<typeof affiliateLinks>): FollowUp[] {
  return db
    .select()
    .from(leads)
    .where(and(eq(leads.status, "replied"), sql`json_array_length(${leads.followReplies}) > 0`))
    .orderBy(desc(leads.repliedAt))
    .all()
    .map((lead) => ({ lead: toLead(lead, links), repliedAt: lead.repliedAt ?? 0, replies: lead.followReplies }));
}

export async function suggestKeywords(): Promise<KeywordIdea[]> {
  const existing = db.select().from(keywords).all().map((k) => k.keyword);
  const stats = leadStats("keyword");
  const sample = db
    .select({ topic: leads.topic, intent: leads.intent, body: leads.body })
    .from(leads)
    .where(gte(leads.score, MIN_LEAD_SCORE))
    .orderBy(desc(leads.createdAt))
    .limit(IDEA_SAMPLES)
    .all();
  const line = (keyword: string) => {
    const s = stats.find((row) => row.key === keyword);
    return `- "${keyword}": ${s?.found ?? 0} mục, ${s?.qualified ?? 0} đạt điểm, ${s?.replied ?? 0} đã trả lời, ${s?.orders ?? 0} đơn`;
  };
  const prompt = fs
    .readFileSync(path.join(config.root, "prompts", "radar-keywords.md"), "utf-8")
    .replace("{{limit}}", String(IDEAS_LIMIT))
    .replace("{{products}}", () => catalog() || "(chưa có)")
    .replace("{{keywords}}", () => existing.map(line).join("\n") || "(chưa có)")
    .replace("{{gaps}}", () => demandGaps().map((g) => `- ${g.topic} (${g.count} lần)`).join("\n") || "(chưa có)")
    .replace("{{leads}}", () => JSON.stringify(sample.map((l) => ({ topic: l.topic, intent: l.intent, text: l.body.slice(0, 300) }))));
  const jsonSchema: Record<string, unknown> = { ...z.toJSONSchema(keywordIdeasSchema) };
  delete jsonSchema.$schema;
  const answer = await askClaude({ prompt, tools: [], model: SCORING_MODEL, jsonSchema });
  const taken = new Set(existing.map((k) => k.toLowerCase()));
  const ideas: KeywordIdea[] = [];
  for (const idea of keywordIdeasSchema.parse(answer.structured).ideas) {
    const keyword = idea.keyword.trim();
    if (!keyword || taken.has(keyword.toLowerCase())) continue;
    taken.add(keyword.toLowerCase());
    ideas.push({ keyword, reason: idea.reason });
  }
  return ideas.slice(0, IDEAS_LIMIT);
}

const scanJobs = (ids: number[]) =>
  db
    .select()
    .from(jobs)
    .where(and(eq(jobs.productId, RADAR_ID), inArray(sql`json_extract(${jobs.payload}, '$.scanId')`, ids.map(String))))
    .orderBy(asc(jobs.id))
    .all();

// A scan is its two jobs; the first problem among them is what the scan shows.
function scanStatus(own: JobRow[]): JobStatus {
  const has = (status: JobStatus) => own.some((j) => j.status === status);
  if (has("running")) return "running";
  if (has("failed")) return "failed";
  if (has("interrupted")) return "interrupted";
  if (has("queued")) return has("done") ? "running" : "queued";
  if (has("cancelled")) return "cancelled";
  return "done";
}

function summarize(rows: ScanRow[]): ScanSummary[] {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const allJobs = scanJobs(ids);
  const counts = db
    .select({
      scanId: leads.scanId,
      source: leads.source,
      found: sql<number>`count(*)`,
      qualified: sql<number>`sum(case when ${leads.score} >= ${MIN_LEAD_SCORE} then 1 else 0 end)`,
      unscored: sql<number>`sum(case when ${leads.score} is null then 1 else 0 end)`,
    })
    .from(leads)
    .where(inArray(leads.scanId, ids))
    .groupBy(leads.scanId, leads.source)
    .all();

  return rows.map((scan) => {
    const own = allJobs.filter((j) => j.payload.scanId === String(scan.id));
    const mine = counts.filter((c) => c.scanId === scan.id);
    const status = scanStatus(own);
    // Scans from before sources were recorded still list whatever their leads came from.
    const sources = [
      ...scan.sources,
      ...mine.filter((c) => !scan.sources.some((s) => s.source === c.source)).map((c) => ({ source: c.source, error: null })),
    ].map((s) => ({ ...s, found: mine.find((c) => c.source === s.source)?.found ?? 0 }));
    const total = (key: "found" | "qualified" | "unscored") => mine.reduce((sum, c) => sum + c[key], 0);
    const ended = own.map((j) => j.finishedAt ?? 0);
    return {
      id: scan.id,
      createdAt: scan.createdAt,
      finishedAt: status === "running" || status === "queued" || ended.length === 0 ? null : Math.max(...ended),
      status,
      keywords: scan.keywords,
      sources,
      found: total("found"),
      qualified: total("qualified"),
      unscored: total("unscored"),
    };
  });
}

export function scanDetail(id: number): ScanDetail | null {
  const scan = db.select().from(scans).where(eq(scans.id, id)).get();
  const [summary] = scan ? summarize([scan]) : [];
  if (!summary) return null;
  const links = affiliateLinks();
  const found = db
    .select()
    .from(leads)
    .where(eq(leads.scanId, id))
    .orderBy(sql`${leads.score} is null`, desc(leads.score), desc(leads.id))
    .all();
  return { ...summary, jobs: scanJobs([id]).map(toJob), leads: found.map((l) => toLead(l, links)) };
}

export function radarOverview(): RadarOverview {
  const links = affiliateLinks();
  const open = db
    .select()
    .from(leads)
    .where(and(eq(leads.status, "new"), gte(leads.score, MIN_LEAD_SCORE)))
    .orderBy(desc(leads.score))
    .limit(50)
    .all();
  const recentCut = daysAgo(7).toISOString();
  const history = summarize(db.select().from(scans).orderBy(desc(scans.id)).limit(SCAN_HISTORY).all());
  const latest = history[0];

  return {
    sources: sourceRows(),
    webDomains: webDomains(),
    keywords: db.select().from(keywords).all(),
    trends: db
      .select({
        keyword: videos.keyword,
        videos: sql<number>`count(*)`,
        recent: sql<number>`sum(case when ${videos.publishedAt} >= ${recentCut} then 1 else 0 end)`,
        views: sql<number>`sum(${videos.views})`,
      })
      .from(videos)
      .groupBy(videos.keyword)
      .orderBy(sql`sum(${videos.views}) desc`)
      .all(),
    topics: db
      .select({ topic: sql<string>`${leads.topic}`, count: sql<number>`count(*)` })
      .from(leads)
      .where(and(isNotNull(leads.topic), gte(leads.score, MIN_LEAD_SCORE)))
      .groupBy(leads.topic)
      .orderBy(sql`count(*) desc`)
      .limit(10)
      .all(),
    leads: open.map((lead) => toLead(lead, links)),
    followUps: followUps(links),
    gaps: demandGaps(),
    stats: { source: leadStats("source"), intent: leadStats("intent"), keyword: leadStats("keyword") },
    dailyLimit: getPreference(LIMIT_KEY, DEFAULT_DAILY_LIMIT),
    repliedToday:
      db
        .select({ count: sql<number>`count(*)` })
        .from(leads)
        .where(and(eq(leads.status, "replied"), gte(leads.repliedAt, startOfDay())))
        .get()?.count ?? 0,
    jobs: latest ? scanJobs([latest.id]).map(toJob) : [],
    scans: history,
  };
}
