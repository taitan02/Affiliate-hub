import type { Listing } from "@shared/buyers";
import type { PageInfo } from "@shared/carousel";
import type { PixabayTrack, ShopeePage, VozPost } from "@shared/contract";

/** The Affiliate Hub Chrome extension (`extension/`), reached through the bridge script it injects into this page. */
type Reply = { from?: string; id?: string; result?: unknown; error?: string };

let seq = 0;

function call<T>(type: string, payload: unknown, timeoutMs: number, timeoutError: string) {
  const id = `${Date.now()}-${++seq}`;
  return new Promise<T>((resolve, reject) => {
    const onMessage = (e: MessageEvent<Reply>) => {
      if (e.source !== window || e.data?.from !== "affiliate-hub-ext" || e.data.id !== id) return;
      stop();
      if (e.data.error) reject(new Error(e.data.error));
      else resolve(e.data.result as T);
    };
    const timer = setTimeout(() => {
      stop();
      reject(new Error(timeoutError));
    }, timeoutMs);
    const stop = () => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
    };
    window.addEventListener("message", onMessage);
    window.postMessage({ to: "affiliate-hub-ext", id, type, payload }, location.origin);
  });
}

// Pixabay and Shopee may stop to ask the user to verify or log in, which the extension waits up to two minutes for.
const SLOW_MS = 5 * 60_000;
const SLOW_ERROR = "Extension không trả lời. Thử tải lại trang.";

export const extension = {
  // The worker may need a few seconds to wake; no reply also happens in a tab opened before the extension was reloaded.
  ping: () => call<{ version: string }>("ping", {}, 5000, "Extension không trả lời: tải lại trang. Nếu vẫn lỗi, kiểm tra extension TECH AFF đã bật ở chrome://extensions."),
  search: (keywords: string[]) => call<{ keyword: string; tracks: PixabayTrack[] }[]>("search", { keywords }, SLOW_MS, SLOW_ERROR),
  shopee: (url: string) => call<ShopeePage>("shopee", { url }, SLOW_MS, SLOW_ERROR),
  // Opens every star filter and each review video, so a listing with many reviews takes a few minutes.
  reviews: (url: string) => call<Listing>("reviews", { url }, 2 * SLOW_MS, SLOW_ERROR),
  shopeeInfo: (url: string) => call<PageInfo>("shopeeInfo", { url }, SLOW_MS, SLOW_ERROR),
  // Up to ten keywords ten seconds apart, plus any check the user has to answer.
  voz: (keywords: string[]) => call<{ posts: VozPost[]; error: string | null }>("voz", { keywords }, 2 * SLOW_MS, SLOW_ERROR),
  tracks: (pages: string[]) => call<{ page: string; mp3: string | null; contentId: boolean }[]>("tracks", { pages }, SLOW_MS, SLOW_ERROR),
  async download(mp3: string, name: string) {
    const { base64, type } = await call<{ base64: string; type: string }>("download", { mp3 }, SLOW_MS, SLOW_ERROR);
    return new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], name, { type });
  },
};
