import { setTimeout as sleep } from "node:timers/promises";
import type { Page } from "playwright-core";
import type { AccountId } from "../shared/contract.ts";
import { ACCOUNTS, isLoggedIn, markAccount, withAccount } from "./accounts.ts";
import { db, getPreference, schema, setPreference } from "./db/index.ts";
import type { JobContext } from "./jobs/queue.ts";

const { leads } = schema;

// Kept low on purpose: these platforms ban for volume, and a banned account is also the one used to reply.
export const SOCIAL_LIMITS: Record<AccountId, { scansPerDay: number; keywordsPerScan: number; restDays: number }> = {
  facebook: { scansPerDay: 3, keywordsPerScan: 5, restDays: 3 },
  threads: { scansPerDay: 4, keywordsPerScan: 5, restDays: 2 },
};
const SEARCH_PAUSE: [number, number] = [15_000, 30_000];
const SCROLL_PAUSE: [number, number] = [2_500, 5_000];
const SCROLLS = 3;
const BODY_LIMIT = 1200;

const LIMIT_TEXT = /temporarily blocked|tạm thời bị chặn|going too fast|quá nhanh|try again later|thử lại sau/i;

export class AccountProblem extends Error {}

const between = ([min, max]: [number, number]) => min + Math.random() * (max - min);
const today = () => new Date().toLocaleDateString("en-CA");
export const scansKey = (id: AccountId) => `scans:${id}:${today()}`;

const FACEBOOK_RECENT = Buffer.from(JSON.stringify({ "recent_posts:0": JSON.stringify({ name: "recent_posts", args: "" }) })).toString(
  "base64",
);
const searchUrl: Record<AccountId, (q: string) => string> = {
  facebook: (q) => `https://www.facebook.com/search/posts/?q=${encodeURIComponent(q)}&filters=${FACEBOOK_RECENT}`,
  threads: (q) => `https://www.threads.com/search?q=${encodeURIComponent(q)}&serp_type=default&filter=recent`,
};

type Found = { url: string; author: string | null; text: string; publishedAt: string | null };

type FacebookStory = {
  __typename: "Story";
  post_id: string;
  permalink_url: string;
  creation_time: number;
  actors?: { name: string }[];
  comet_sections: { content: { story: { message?: { text: string } | null } } };
};

// Facebook keeps post links out of the markup until hover, so posts are read from the page's own data instead:
// the JSON in the first load, then the GraphQL responses that arrive while scrolling.
function facebookStories(value: unknown, out: Map<string, Found>) {
  if (Array.isArray(value)) {
    for (const item of value) facebookStories(item, out);
    return;
  }
  if (!value || typeof value !== "object") return;
  const node = value as Partial<FacebookStory>;
  if (node.__typename === "Story" && node.post_id && node.permalink_url && !out.has(node.post_id)) {
    const text = node.comet_sections?.content.story.message?.text;
    if (text) {
      out.set(node.post_id, {
        url: node.permalink_url,
        author: node.actors?.[0]?.name ?? null,
        text,
        publishedAt: node.creation_time ? new Date(node.creation_time * 1000).toISOString() : null,
      });
    }
  }
  for (const child of Object.values(value)) facebookStories(child, out);
}

function parseJsonLines(body: string) {
  return body.split("\n").flatMap((line) => {
    try {
      return [JSON.parse(line) as unknown];
    } catch {
      return [];
    }
  });
}

// Runs in the page. Threads uses generated class names, so this keys off the post link and <time> only.
const threadsPosts = () => {
  const found = new Map<string, Found>();
  for (const box of document.querySelectorAll<HTMLElement>('[data-pressable-container="true"]')) {
    const link = [...box.querySelectorAll<HTMLAnchorElement>("a[href]")]
      .map((a) => a.getAttribute("href")?.match(/^\/@([^/]+)\/post\/([^/?#]+)/))
      .find(Boolean);
    const [, user, code] = link ?? [];
    if (!user || !code || found.has(code)) continue;
    const labels = new Set([user, ...[...box.querySelectorAll<HTMLAnchorElement>("a")].map((a) => a.innerText.trim())]);
    const text = [...box.querySelectorAll<HTMLElement>('span[dir="auto"]')]
      .map((span) => span.innerText.replace(/\s*Translate[\s\S]*$/, "").trim())
      .filter((t) => t && !labels.has(t) && !/^[\d.,]+[KMkmshdw]?$/.test(t))
      .sort((a, b) => b.length - a.length)[0];
    if (!text) continue;
    found.set(code, {
      url: `https://www.threads.com/@${user}/post/${code}`,
      author: user,
      text,
      publishedAt: box.querySelector("time")?.getAttribute("datetime") ?? null,
    });
  }
  return [...found.values()];
};

async function guard(page: Page, id: AccountId) {
  if (/\/checkpoint\//.test(page.url())) {
    markAccount(id, "checkpoint");
    throw new AccountProblem(`${ACCOUNTS[id].label} bắt xác minh tài khoản`);
  }
  if (!(await isLoggedIn(page, id))) {
    markAccount(id, "expired");
    throw new AccountProblem(`${ACCOUNTS[id].label} đã đăng xuất, cần đăng nhập lại`);
  }
  const notice = await page
    .locator('[role="dialog"], [role="alertdialog"], [role="alert"]')
    .allInnerTexts()
    .then((texts) => texts.join(" "));
  if (LIMIT_TEXT.test(notice)) {
    const { restDays } = SOCIAL_LIMITS[id];
    markAccount(id, "limited", Date.now() + restDays * 86_400_000);
    throw new AccountProblem(`${ACCOUNTS[id].label} báo đang bị giới hạn: "${notice.slice(0, 120)}"`);
  }
}

export async function searchSocial(ctx: JobContext, id: AccountId, keywords: string[], share: (fraction: number) => number) {
  const { scansPerDay, keywordsPerScan } = SOCIAL_LIMITS[id];
  const used = getPreference(scansKey(id), 0);
  if (used >= scansPerDay) {
    ctx.log(`${ACCOUNTS[id].label}: đã quét ${used}/${scansPerDay} lần hôm nay, bỏ qua để tránh bị khoá`);
    return 0;
  }
  setPreference(scansKey(id), used + 1);

  // The least recently searched keywords go first, so a long list is covered across scans.
  const picked = [...keywords]
    .sort((a, b) => getPreference(`searched:${id}:${a}`, 0) - getPreference(`searched:${id}:${b}`, 0))
    .slice(0, keywordsPerScan);

  return withAccount(id, ctx.signal, async (page) => {
    let added = 0;
    const responses: Promise<string>[] = [];
    if (id === "facebook") {
      page.on("response", (res) => {
        if (res.url().includes("/api/graphql/")) responses.push(res.text().catch(() => ""));
      });
    }
    for (const [i, keyword] of picked.entries()) {
      if (i > 0) await sleep(between(SEARCH_PAUSE), undefined, { signal: ctx.signal });
      ctx.progress(share(i / picked.length), `${ACCOUNTS[id].label}: ${keyword}`);
      responses.length = 0;
      await page.goto(searchUrl[id](keyword), { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(between(SCROLL_PAUSE));
      await guard(page, id);
      for (let s = 0; s < SCROLLS; s++) {
        await page.mouse.wheel(0, 1500 + Math.random() * 1000);
        await page.waitForTimeout(between(SCROLL_PAUSE));
      }
      await guard(page, id);

      let found: Found[];
      if (id === "facebook") {
        const stories = new Map<string, Found>();
        const blobs = await page.locator('script[type="application/json"]').allTextContents();
        for (const blob of [...blobs, ...(await Promise.all(responses))]) {
          for (const value of parseJsonLines(blob)) facebookStories(value, stories);
        }
        found = [...stories.values()];
      } else {
        found = await page.evaluate(threadsPosts);
      }
      for (const post of found) {
        const { changes } = db
          .insert(leads)
          .values({
            source: id,
            externalId: `${id}:${post.url}`,
            url: post.url,
            author: post.author,
            context: `Tìm "${keyword}"`,
            keyword,
            body: post.text.trim().slice(0, BODY_LIMIT),
            publishedAt: post.publishedAt,
            createdAt: Date.now(),
            scanId: Number(ctx.job.payload.scanId),
          })
          .onConflictDoNothing()
          .run();
        added += changes;
      }
      setPreference(`searched:${id}:${keyword}`, Date.now());
      ctx.log(`${ACCOUNTS[id].label} "${keyword}": thấy ${found.length} bài`);
    }
    return added;
  });
}
