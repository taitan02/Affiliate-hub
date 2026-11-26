import { setTimeout as sleep } from "node:timers/promises";
import type { FollowReply } from "../shared/contract.ts";
import { db, getPreference, schema, setPreference } from "./db/index.ts";
import type { JobContext } from "./jobs/queue.ts";

const { leads } = schema;

// Tinhte is the one Vietnamese tech forum that serves public pages to a plain crawler: voz sits behind a
// Cloudflare challenge, and Facebook, TikTok and Threads need a login or an anti-bot bypass.
const BASE = "https://tinhte.vn";
const BOXES = ["smartphone-tablet.796", "dien-tu-tieu-dung.293", "may-tinh-may-choi-game.797"];
const USER_AGENT = "affiliate-hub/0.1 (personal research crawler)";
const DELAY_MS = 3000;
const MAX_THREADS = 8;
const THREAD_MAX_AGE_DAYS = 30;
const POST_MAX_AGE_DAYS = 60;
const POSTS_PER_PAGE = 20;
const BODY_LIMIT = 1200;

type Post = {
  post_id: number;
  poster_username: string;
  post_create_date: number;
  post_is_first_post: boolean;
  post_body_plain_text: string;
  links: { permalink: string };
};
type PostsJob = { posts: Post[]; posts_total: number; thread: { thread_title: string } };
type Thread = { id: string; title: string; url: string; text: string; published: Date; comments: number; keyword: string };

class ForumBlocked extends Error {}

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .toLowerCase();

const decode = (text: string) =>
  text
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();

let lastRequest = 0;
async function get(url: string, signal: AbortSignal) {
  const wait = lastRequest + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait, undefined, { signal });
  lastRequest = Date.now();
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal });
  const body = await res.text();
  if (res.status === 403 || res.status === 429 || /Just a moment|captcha/i.test(body.slice(0, 5000))) {
    throw new ForumBlocked(`tinhte chặn hoặc hỏi CAPTCHA (HTTP ${res.status}), dừng để không vượt rào`);
  }
  if (!res.ok) throw new Error(`tinhte HTTP ${res.status} ở ${url}`);
  return body;
}

function parseFeed(xml: string): Omit<Thread, "keyword">[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].flatMap((match) => {
    const item = match[1] ?? "";
    const field = (tag: string) => item.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? "";
    const url = field("link");
    const id = url.match(/\.(\d+)\/?$/)?.[1];
    if (!id) return [];
    return [
      {
        id,
        url,
        title: decode(field("title")),
        text: decode(field("content:encoded")),
        published: new Date(field("pubDate")),
        comments: Number(field("slash:comments") || 0),
      },
    ];
  });
}

function pagePosts(html: string) {
  const json = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!json) throw new Error("tinhte đổi cấu trúc trang, không thấy dữ liệu bài");
  const data = JSON.parse(json) as { props: { pageProps: { apiData: { jobs: Record<string, Partial<PostsJob>> } } } };
  const job = Object.values(data.props.pageProps.apiData.jobs).find((j) => Array.isArray(j.posts) && j.thread);
  if (!job) throw new Error("tinhte đổi cấu trúc trang, không thấy danh sách bình luận");
  return job as PostsJob;
}

// A keyword matches when its first two words appear together, so "pin dự phòng nào tốt" still finds "pin dự phòng".
function matcher(keywords: string[]) {
  const heads = keywords.map((k) => ({ keyword: k, head: plain(k).split(/\s+/).slice(0, 2).join(" ") })).filter((h) => h.head);
  return (text: string) => {
    const t = plain(text);
    return heads.find((h) => t.includes(h.head))?.keyword ?? null;
  };
}

async function threadPosts(url: string, signal: AbortSignal) {
  const first = pagePosts(await get(url, signal));
  const pages = Math.ceil(first.posts_total / POSTS_PER_PAGE);
  const posts = pages > 1 ? [...first.posts, ...pagePosts(await get(`${url}page-${pages}`, signal)).posts] : first.posts;
  return { title: first.thread.thread_title, posts };
}

/** Posts in a thread after `since`; only the first and last page are read, like the crawl. */
export async function threadRepliesSince(url: string, since: number, signal: AbortSignal): Promise<FollowReply[]> {
  const { posts } = await threadPosts(url, signal);
  return posts
    .filter((p) => p.post_create_date * 1000 > since)
    .map((p) => ({ author: p.poster_username, text: p.post_body_plain_text.trim().slice(0, BODY_LIMIT), at: new Date(p.post_create_date * 1000).toISOString() }));
}

export async function crawlForum(ctx: JobContext, keywords: string[], intent: RegExp, percent: (i: number) => number) {
  const matches = matcher(keywords);
  const cutoff = Date.now() - THREAD_MAX_AGE_DAYS * 86_400_000;
  const threads: Thread[] = [];
  for (const [i, box] of BOXES.entries()) {
    ctx.progress(percent(i / (BOXES.length + MAX_THREADS)), `tinhte: ${box}`);
    const feed = parseFeed(await get(`${BASE}/forums/${box}/index.rss`, ctx.signal));
    for (const t of feed) {
      const keyword = t.published.getTime() >= cutoff ? matches(`${t.title} ${t.text}`) : null;
      if (keyword) threads.push({ ...t, keyword });
    }
  }

  // Only threads with new replies since the last crawl are fetched again.
  const fresh = threads
    .filter((t) => getPreference(`tinhte:${t.id}`, -1) !== t.comments)
    .sort((a, b) => b.comments - a.comments)
    .slice(0, MAX_THREADS);
  ctx.log(`tinhte: ${threads.length} thread khớp từ khoá, đọc ${fresh.length} thread có bình luận mới`);

  const postCutoff = Date.now() / 1000 - POST_MAX_AGE_DAYS * 86_400;
  let added = 0;
  for (const [i, thread] of fresh.entries()) {
    ctx.progress(percent((BOXES.length + i) / (BOXES.length + MAX_THREADS)), thread.title.slice(0, 60));
    const { title, posts } = await threadPosts(thread.url, ctx.signal);
    for (const post of posts) {
      const text = post.post_body_plain_text.trim();
      if (text.length < 8 || post.post_create_date < postCutoff) continue;
      // The opening post of a news article is long and never a question; a short one from a member can be.
      if (post.post_is_first_post && text.length > BODY_LIMIT) continue;
      if (!post.post_is_first_post && !intent.test(text)) continue;
      const { changes } = db
        .insert(leads)
        .values({
          source: "tinhte",
          externalId: `tinhte:${post.post_id}`,
          url: post.links.permalink,
          author: post.poster_username,
          context: title,
          body: text.slice(0, BODY_LIMIT),
          publishedAt: new Date(post.post_create_date * 1000).toISOString(),
          createdAt: Date.now(),
          scanId: Number(ctx.job.payload.scanId),
          keyword: thread.keyword,
          threadUrl: thread.url,
        })
        .onConflictDoNothing()
        .run();
      added += changes;
    }
    setPreference(`tinhte:${thread.id}`, thread.comments);
  }
  return added;
}
