import { and, desc, eq, gte, isNotNull, isNull, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { MIN_LEAD_SCORE, scoreSchema, type Job, type Lead, type RadarOverview } from "../shared/contract.ts";
import { askClaude } from "./claude.ts";
import { config } from "./config.ts";
import { db, schema } from "./db/index.ts";
import type { JobContext } from "./jobs/queue.ts";
import { listProducts } from "./studio.ts";

const { jobs, keywords, leads, posts, preferences, videos } = schema;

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

const INTENT = /\?|mua|tư vấn|nên|loại nào|ở đâu|link|giá|bao nhiêu|shop|có .* không|sạc|pin|quạt/i;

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

class QuotaReached extends Error {}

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

function getPreference<T>(key: string, fallback: T) {
  return (db.select().from(preferences).where(eq(preferences.key, key)).get()?.value as T | undefined) ?? fallback;
}
function setPreference(key: string, value: unknown) {
  db.insert(preferences).values({ key, value }).onConflictDoUpdate({ target: preferences.key, set: { value } }).run();
}
export const setDailyLimit = (limit: number) => setPreference(LIMIT_KEY, Math.max(1, Math.round(limit)));

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

export async function radarScan(ctx: JobContext) {
  if (!config.youtubeKey) throw new Error("Chưa có YOUTUBE_API_KEY trong .env");
  const list = db.select().from(keywords).all();
  if (list.length === 0) throw new Error("Thêm ít nhất một từ khoá trước khi quét");

  let added = 0;
  try {
    for (const [i, { keyword }] of list.entries()) {
      added += await scanKeyword(ctx, keyword, Math.round((i / list.length) * 100));
    }
  } catch (err) {
    if (!(err instanceof QuotaReached)) throw err;
    // What was found so far is still worth scoring, so this ends the scan without failing the job.
    setPreference(blockedKey(), true);
    ctx.log(`Dừng quét: ${err.message}`);
  }
  ctx.log(`Thêm ${added} bình luận mới`);
}

async function scanKeyword(ctx: JobContext, keyword: string, percent: number) {
  let added = 0;
  const used = getPreference(searchKey(), 0);
  if (used >= SEARCH_LIMIT) throw new QuotaReached("đã dùng hết 100 lượt search hôm nay");
  ctx.progress(percent, keyword);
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
        })
        .onConflictDoNothing()
        .run();
      added += changes;
    }
  }
  return added;
}

export function addManualLead(body: string, url: string | null) {
  const externalId = `manual:${createHash("sha256").update(body).digest("hex").slice(0, 32)}`;
  db.insert(leads)
    .values({ source: "manual", externalId, url, body, createdAt: Date.now() })
    .onConflictDoUpdate({ target: leads.externalId, set: { url, score: null, status: "new" } })
    .run();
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

  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const pending = db.select().from(leads).where(isNull(leads.score)).orderBy(desc(leads.id)).limit(BATCH_SIZE).all();
    if (pending.length === 0) return;
    ctx.progress(Math.round((batch / MAX_BATCHES) * 100), `${pending.length} mục`);
    const items = JSON.stringify(pending.map((l) => ({ id: l.id, video: l.context, text: l.body })));
    const prompt = template.replace("{{products}}", () => products).replace("{{items}}", () => items);
    const answer = await askClaude({ prompt, tools: [], model: SCORING_MODEL, jsonSchema, signal: ctx.signal, onLine: ctx.log });
    const { results } = scoreSchema.parse(answer.structured);
    const byId = new Map(results.map((r) => [r.id, r]));
    db.transaction((tx) => {
      for (const lead of pending) {
        const result = byId.get(lead.id);
        tx.update(leads)
          .set({
            score: result?.score ?? 0,
            productId: result?.productId && productIds.has(result.productId) ? result.productId : null,
            topic: result?.topic ?? null,
            draft: result?.draft || null,
          })
          .where(eq(leads.id, lead.id))
          .run();
      }
    });
  }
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

export function radarOverview(): RadarOverview {
  const links = new Map(
    db
      .select({ productId: posts.productId, link: posts.affiliateLink })
      .from(posts)
      .where(and(eq(posts.platform, "comment"), isNotNull(posts.affiliateLink)))
      .all()
      .map((p) => [p.productId, p.link]),
  );
  const open = db
    .select()
    .from(leads)
    .where(and(eq(leads.status, "new"), gte(leads.score, MIN_LEAD_SCORE)))
    .orderBy(desc(leads.score))
    .limit(50)
    .all();
  const recentCut = daysAgo(7).toISOString();
  const history = db.select().from(jobs).where(eq(jobs.productId, RADAR_ID)).orderBy(desc(jobs.id)).limit(4).all();

  return {
    hasKey: !!config.youtubeKey,
    limitWarning: limitWarning(),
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
    leads: open.map(
      (lead): Lead => ({
        id: lead.id,
        source: lead.source,
        url: lead.url,
        author: lead.author,
        context: lead.context,
        body: lead.body,
        score: lead.score,
        productId: lead.productId,
        topic: lead.topic,
        draft: lead.draft,
        link: lead.productId ? (links.get(lead.productId) ?? null) : null,
      }),
    ),
    dailyLimit: getPreference(LIMIT_KEY, DEFAULT_DAILY_LIMIT),
    repliedToday:
      db
        .select({ count: sql<number>`count(*)` })
        .from(leads)
        .where(and(eq(leads.status, "replied"), gte(leads.repliedAt, startOfDay())))
        .get()?.count ?? 0,
    searchesToday: getPreference(searchKey(), 0),
    jobs: history.reverse().map(
      (j): Job => ({
        id: j.id,
        productId: j.productId,
        runId: j.runId,
        step: j.step,
        status: j.status,
        progress: j.progress,
        detail: j.detail,
        log: j.log,
        error: j.error,
        startedAt: j.startedAt,
        finishedAt: j.finishedAt,
      }),
    ),
  };
}
