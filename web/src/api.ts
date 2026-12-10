import type { AccountId, AskAnswer, BackupStatus, BuyersCard, BuyersDetail, CsvMapping, PixabayTrack, DriveActivity, DriveFolder, DriveInput, DriveStatus, DriveUpload, Job, LinksOverview, MusicSuggestions, PendingAsk, Post, ProductCard, RadarOverview, RelatedVideo, Run, ScanDetail, SeriesKind, SheetOverview, SheetSettings, ShopeePage, StepStat, Track, TrackPage, InputScan, KeywordIdea, Selection, Settings, SourceId, Variant, VariantRequest, VariantUse, VoiceOption, VozPost } from "@shared/contract";

import type { BuyersWork, Caption, Listing, MediaPick, Preflight, SoundChoice, VoiceChoice } from "@shared/buyers";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body;
}

const post = <T>(url: string, body?: unknown) =>
  request<T>(url, {
    method: "POST",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });

const send = (method: string, url: string, body: unknown) =>
  request(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export type RunDetail = Run & { jobs: Job[]; used: VariantUse[] };
/** `used` covers every variant, including ones still being chosen. */
export type ProductDetail = ProductCard & { run: Run | null; used: VariantUse[]; jobs: Job[]; posts: Post[]; uploads: DriveUpload[]; related: RelatedVideo[] };
export type CsvPreview = { headers: string[]; count: number; sample: Record<string, string>[]; mapping: CsvMapping };

export const media = (p: string) => `/api/media?p=${encodeURIComponent(p)}`;
// Pixabay's CDN ignores Range; proxy the preview so the <audio> scrubber can seek.
export const audioProxy = (url: string) => `/api/audio?u=${encodeURIComponent(url)}`;
const driveMedia = (productId: string, name: string) => `/api/drive/media?productId=${encodeURIComponent(productId)}&name=${encodeURIComponent(name)}`;
// Prefer the local file; fall back to the Drive copy once it has been deleted to save space.
export const variantVideo = (productId: string, v: Variant) => (v.video ? media(v.video) : v.onDrive ? driveMedia(productId, `${v.id}.mp4`) : null);
export const variantCover = (productId: string, v: Variant) => (v.cover ? media(v.cover) : v.onDrive ? driveMedia(productId, `${v.id}-cover.png`) : null);

const B = (id: string, rest: string) => `/api/buyers/${encodeURIComponent(id)}/${rest}`;
/** The app-made "Người mua nói gì" pipeline (J2–J6). */
const buyersApi = {
  work: (id: string) => request<BuyersWork>(B(id, "work")),
  saveListing: (id: string, listing: Listing) => post<{ reviews: number }>(B(id, "listings"), listing),
  removeListing: (id: string, url: string) => send("DELETE", B(id, "listings"), { url }),
  setPicks: (id: string, picks: MediaPick[]) => send("PUT", B(id, "picks"), picks),
  sources: (id: string) => post(B(id, "sources")),
  research: (id: string, feedback: string) => post(B(id, "research"), { feedback }),
  script: (id: string, hook: number, feedback: string) => post(B(id, "script"), { hook, feedback }),
  saveSpec: (id: string, spec: unknown) => send("PUT", B(id, "spec"), spec),
  revise: (id: string, notes: string, through = false) => post(B(id, "revise"), { notes, through }),
  voice: (id: string, voice?: VoiceChoice) => post(B(id, "voice"), voice ?? null),
  reread: (id: string, key: string, count = 3) => post(B(id, "reread"), { key, count }),
  takes: (id: string, key: string) => request<Record<string, string | null>>(`${B(id, "takes")}?key=${encodeURIComponent(key)}`),
  take: (id: string, key: string, take: number) => post(B(id, "take"), { key, take }),
  preview: (id: string, sound: SoundChoice) => post(B(id, "preview"), sound),
  sound: (id: string, sound: SoundChoice) => post(B(id, "sound"), sound),
  draft: (id: string) => post(B(id, "draft")),
  preflight: (id: string) => post<Preflight>(B(id, "preflight")),
  feedback: (id: string, n: number, notes: Record<string, string>) => post(B(id, "feedback"), { n, notes }),
  render: (id: string) => post(B(id, "render")),
  caption: (id: string) => post(B(id, "caption")),
  saveCaption: (id: string, caption: Caption) => send("PUT", B(id, "caption"), caption),
  drive: (id: string, body: { parentId: string; folderName: string; itemId: string }) => post(B(id, "drive"), body),
};

export const api = {
  products: () => request<ProductCard[]>("/api/products"),
  product: (id: string) => request<ProductDetail>(`/api/products/${id}`),
  series: (kind: SeriesKind) => request<BuyersCard[]>(`/api/${kind}`),
  seriesOne: (kind: SeriesKind, id: string) => request<BuyersDetail>(`/api/${kind}/${id}`),
  createBuyers: (body: { name: string; links: string[] }) => post<{ id: string }>("/api/buyers", body),
  buyers: buyersApi,
  run: (id: string) => request<RunDetail>(`/api/runs/${id}`),
  stepStats: () => request<StepStat[]>("/api/stats/steps"),
  tracks: () => request<Track[]>("/api/tracks"),
  pickFolder: () => post<{ path: string | null }>("/api/system/pick-folder"),
  backup: () => request<BackupStatus>("/api/backup"),
  backupNow: () => post<BackupStatus>("/api/backup"),
  driveInput: (link: string) => post<DriveInput>("/api/inputs/drive", { link }),
  scanInput: (inputDir: string) => post<{ inputs: InputScan; suggestedId: string }>("/api/inputs/scan", { inputDir }),
  createRun: (settings: Settings) => post<Run>("/api/runs", settings),
  saveShopee: (inputDir: string, page: ShopeePage) => post<{ images: number; variants: number; reviews: number }>("/api/inputs/shopee", { inputDir, page }),
  submit: (runId: number, selection: Selection) => post(`/api/runs/${runId}/submit`, selection),
  reanalyze: (runId: number, feedback: string) => post(`/api/runs/${runId}/reanalyze`, { feedback }),
  voices: () => request<VoiceOption[]>("/api/voices"),
  addVoice: (runId: number, voice: Pick<VoiceOption, "provider" | "name">) =>
    post<VoiceOption>(`/api/runs/${runId}/voices`, { provider: voice.provider, name: voice.name }),
  retry: (jobId: number) => post(`/api/jobs/${jobId}/retry`),
  cancel: (jobId: number) => post(`/api/jobs/${jobId}/cancel`),
  answer: (jobId: number, answer: AskAnswer) => post(`/api/jobs/${jobId}/answer`, answer),
  asks: () => request<PendingAsk[]>("/api/asks"),
  claudeRules: () => request<string[]>("/api/claude/rules"),
  setClaudeRules: (rules: string[]) => send("PUT", "/api/claude/rules", rules),
  revise: (id: string, body: { file: string; variantId: string; request: string }) =>
    post(`/api/products/${id}/revise`, body),
  render: (id: string, file: string, variantId: string) => post(`/api/products/${id}/render`, { file, variantId }),
  createVariants: (id: string, body: VariantRequest) => post<Run[]>(`/api/products/${id}/variants`, body),
  studio: () => post<{ url: string }>("/api/system/studio"),
  addTrack: (form: FormData) => request<{ file: string }>("/api/tracks", { method: "POST", body: form }),
  suggestMusic: (runId: number) => post<MusicSuggestions>(`/api/runs/${runId}/music`),
  discoverMusic: (runId: number, results: { keyword: string; tracks: PixabayTrack[] }[]) =>
    post<MusicSuggestions>(`/api/runs/${runId}/music/discover`, { results }),
  saveMp3: (runId: number, links: TrackPage[]) => post<MusicSuggestions>(`/api/runs/${runId}/music/mp3`, links),
  links: () => request<LinksOverview>("/api/links"),
  radar: () => request<RadarOverview>("/api/radar"),
  addKeyword: (keyword: string) => post("/api/radar/keywords", { keyword }),
  deleteKeyword: (id: number) => request(`/api/radar/keywords/${id}`, { method: "DELETE" }),
  scan: () => post<{ id: number }>("/api/radar/scan"),
  scanDetail: (id: string) => request<ScanDetail>(`/api/radar/scans/${id}`),
  updateLead: (id: number, body: { status?: "replied" | "dismissed"; draft?: string; ownLink?: string; followSeen?: boolean }) =>
    send("PATCH", `/api/leads/${id}`, body),
  vozPosts: (scanId: number, body: { posts: VozPost[]; error: string | null }) => post<{ added: number }>(`/api/radar/scans/${scanId}/voz`, body),
  suggestKeywords: () => post<{ ideas: KeywordIdea[] }>("/api/radar/keywords/suggest"),
  setDailyLimit: (dailyLimit: number) => send("PATCH", "/api/radar/settings", { dailyLimit }),
  setSource: (id: SourceId, enabled: boolean) => send("PATCH", `/api/radar/sources/${id}`, { enabled }),
  account: (id: AccountId, action: "login" | "logout") => post(`/api/accounts/${id}/${action}`),
  setWebDomains: (webDomains: string[]) => send("PATCH", "/api/radar/settings", { webDomains }),
  archive: (id: string, archived: boolean) => post(`/api/products/${id}/archive`, { archived }),
  deleteProduct: (id: string) => request(`/api/products/${id}`, { method: "DELETE" }),
  abandonRun: (id: number) => request<{ removed: "run" | "product" }>(`/api/runs/${id}`, { method: "DELETE" }),
  setShopeeUrl: (id: string, shopeeUrl: string) => send("PATCH", `/api/products/${id}`, { shopeeUrl }),
  rename: (id: string, name: string) => send("PATCH", `/api/products/${id}`, { name }),
  drive: () => request<DriveStatus>("/api/drive"),
  driveActivity: () => request<DriveActivity[]>("/api/drive/activity"),
  connectDrive: () => post<{ url: string }>("/api/drive/connect"),
  disconnectDrive: () => request("/api/drive", { method: "DELETE" }),
  driveFolder: (link: string, save = false) => post<DriveFolder>("/api/drive/folder", { link, save }),
  uploadToDrive: (id: string, body: { parentId: string; folderName: string; itemId: string }) => post(`/api/products/${id}/drive`, body),
  sheet: () => request<SheetOverview>("/api/sheet"),
  saveSheetSettings: (body: Pick<SheetSettings, "url" | "folder" | "autoScan" | "autoDownload" | "writeBack">) => send("PUT", "/api/sheet/settings", body),
  scanSheet: () => post<{ id: number }>("/api/sheet/scan"),
  downloadSheetItems: (itemIds: string[]) => post<{ queued: number }>("/api/sheet/download", { itemIds }),
  makeSheetVideo: (itemId: string, settings: Settings) => post<Run>(`/api/sheet/items/${itemId}/run`, settings),
  skipSheetItem: (itemId: string, skipped: boolean) => send("PATCH", `/api/sheet/items/${itemId}`, { skipped }),
  addPost: (id: string, body: { variantId: string; platform: string }) => post(`/api/products/${id}/posts`, body),
  updatePost: (id: number, body: { affiliateLink?: string; postUrl?: string; posted?: boolean }) => send("PATCH", `/api/posts/${id}`, body),
  deletePost: (id: number) => request(`/api/posts/${id}`, { method: "DELETE" }),
  previewOrders: (csv: string) => post<CsvPreview>("/api/orders/preview", { csv }),
  importOrders: (csv: string, mapping: CsvMapping) =>
    post<{ imported: number; matched: number; unmatched: number }>("/api/orders/import", { csv, mapping }),
};
