import { chromium, type BrowserContext, type Page } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import type { AccountId, AccountState } from "../shared/contract.ts";
import { config } from "./config.ts";
import { getPreference, setPreference } from "./db/index.ts";
import { events } from "./jobs/queue.ts";

export const ACCOUNTS: Record<AccountId, { label: string; host: string; loginUrl: string; home: string }> = {
  facebook: {
    label: "Facebook",
    host: "www.facebook.com",
    loginUrl: "https://www.facebook.com/login/",
    home: "https://www.facebook.com/",
  },
  threads: {
    label: "Threads",
    host: "www.threads.com",
    loginUrl: "https://www.threads.com/login",
    home: "https://www.threads.com/",
  },
};

type Stored = { state: AccountState; until?: number };

// The session lives only in this Chrome profile; the app never sees the password.
const profileDir = (id: AccountId) => path.join(config.dataDir, "browser", id);
const contexts = new Map<AccountId, BrowserContext>();
const loginWindows = new Set<AccountId>();

export function accountState(id: AccountId): Stored {
  if (loginWindows.has(id)) return { state: "login" };
  if (!fs.existsSync(profileDir(id))) return { state: "none" };
  const stored = getPreference<Stored>(`account:${id}`, { state: "none" });
  if (stored.state === "limited" && stored.until && stored.until < Date.now()) return { state: "ok" };
  return stored;
}

export function markAccount(id: AccountId, state: AccountState, until?: number) {
  setPreference(`account:${id}`, { state, until });
  events.emit("change");
}

async function launch(id: AccountId) {
  if (contexts.has(id)) throw new Error(`${ACCOUNTS[id].label} đang mở ở cửa sổ khác, đóng nó trước`);
  fs.mkdirSync(profileDir(id), { recursive: true, mode: 0o700 });
  // A visible window rather than headless: the user can see what the app does with their account.
  const context = await chromium.launchPersistentContext(profileDir(id), { channel: "chrome", headless: false, viewport: null });
  contexts.set(id, context);
  context.on("close", () => contexts.delete(id));
  return context;
}

const BLOCKED_PATH = /\/(login|checkpoint|two_step_verification|recover|challenge|accounts\/login)/;

export async function isLoggedIn(page: Page, id: AccountId) {
  const url = new URL(page.url());
  if (url.host !== ACCOUNTS[id].host || BLOCKED_PATH.test(url.pathname)) return false;
  return (await page.locator('input[type="password"]').count()) === 0;
}

export async function openLogin(id: AccountId) {
  const context = await launch(id);
  loginWindows.add(id);
  events.emit("change");
  const page = context.pages()[0] ?? (await context.newPage());
  context.on("close", () => {
    loginWindows.delete(id);
    events.emit("change");
  });
  await page.goto(ACCOUNTS[id].loginUrl);

  // Watches the window until the user finishes logging in (2FA included), then closes it.
  const timer = setInterval(() => {
    void (async () => {
      const current = context.pages()[0];
      if (!current || !(await isLoggedIn(current, id).catch(() => false))) return;
      clearInterval(timer);
      markAccount(id, "ok");
      await current.waitForTimeout(1500);
      await context.close();
    })();
  }, 2000);
  context.on("close", () => clearInterval(timer));
}

export async function logout(id: AccountId) {
  await contexts.get(id)?.close();
  fs.rmSync(profileDir(id), { recursive: true, force: true });
  setPreference(`account:${id}`, { state: "none" });
  events.emit("change");
}

export async function withAccount<T>(id: AccountId, signal: AbortSignal, work: (page: Page) => Promise<T>) {
  const context = await launch(id);
  const stop = () => void context.close();
  signal.addEventListener("abort", stop);
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    // Still a real, headful Chrome (headless is easier to flag), just kept in the Dock while scanning.
    // Playwright's default flags stop Chrome from throttling the minimized window, so scrolling still loads posts.
    const cdp = await context.newCDPSession(page);
    const { windowId } = await cdp.send("Browser.getWindowForTarget");
    await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "minimized" } });
    await cdp.detach();
    return await work(page);
  } finally {
    signal.removeEventListener("abort", stop);
    await context.close();
  }
}

export async function closeAll() {
  await Promise.all([...contexts.values()].map((c) => c.close()));
}
