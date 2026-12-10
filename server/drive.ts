import { and, desc, eq, gte, inArray, isNotNull, or } from "drizzle-orm";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import type { DriveActivity, DriveFolder, DriveStatus, DriveUpload, JobStatus, SheetFile } from "../shared/contract.ts";
import { config } from "./config.ts";
import { db, getPreference, schema, setPreference } from "./db/index.ts";
import { events, type JobContext } from "./jobs/queue.ts";
import { listTracks } from "./music.ts";
import { folderUrl, listProducts } from "./studio.ts";

const { jobs, products, runs, uploads } = schema;
// Full Drive access: the parent folder belongs to someone else and its subfolders may have been made by hand,
// which drive.file can never see. The app only touches the folder chosen in Settings or in the upload dialog.
const SCOPE = "https://www.googleapis.com/auth/drive";
export const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
export const ALL_DRIVES = "supportsAllDrives=true";
export const FOLDER = "application/vnd.google-apps.folder";
// Resumable chunks must be multiples of 256 KiB.
const CHUNK = 32 * 256 * 1024;
const NOTE = "nhac-ban-quyen.txt";
const PIXABAY_LICENSE =
  "Pixabay Content License: dùng miễn phí, kể cả thương mại, không bắt buộc ghi nguồn (https://pixabay.com/service/license-summary/)";
const ACTIVITY_WINDOW = 30 * 60_000;

type Auth = { refreshToken: string; email: string | null; scope?: string };
type RemoteFile = { id: string; name: string; md5Checksum?: string };

const redirectUri = () => `http://127.0.0.1:${config.port}/api/drive/callback`;
const getAuth = () => getPreference<Auth | null>("drive:auth", null);
const hasScope = (auth: Auth | null) => !!auth?.scope?.split(" ").includes(SCOPE);
let access: { token: string; expires: number } | null = null;
const pending = new Map<string, string>();

export function driveStatus(): DriveStatus {
  const auth = getAuth();
  return {
    configured: !!config.googleClientId,
    connected: hasScope(auth),
    reconnect: !!auth && !hasScope(auth),
    email: auth?.email ?? null,
    parent: getPreference<DriveFolder | null>("drive:parent", null),
  };
}

export function authUrl() {
  if (!config.googleClientId) throw new Error("Chưa có GOOGLE_CLIENT_ID trong .env");
  const state = crypto.randomBytes(16).toString("hex");
  const verifier = crypto.randomBytes(32).toString("base64url");
  pending.set(state, verifier);
  const params = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPE,
    state,
    code_challenge: crypto.createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    // Without both, Google only returns a refresh token on the very first consent.
    access_type: "offline",
    prompt: "consent",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: config.googleClientId, client_secret: config.googleClientSecret, ...body }),
  });
  const json = (await res.json()) as { access_token?: string; expires_in?: number; refresh_token?: string; scope?: string; error?: string; error_description?: string };
  if (!res.ok || !json.access_token) {
    if (json.error === "invalid_grant") {
      setPreference("drive:auth", null);
      events.emit("change");
      throw new Error("Google Drive đã ngắt kết nối (token hết hạn hoặc bị thu hồi). Vào Cài đặt kết nối lại rồi chạy lại.");
    }
    throw new Error(`Google từ chối: ${json.error_description ?? json.error ?? res.status}`);
  }
  access = { token: json.access_token, expires: Date.now() + ((json.expires_in ?? 3600) - 60) * 1000 };
  return json;
}

export async function finishAuth(code: string, state: string) {
  const verifier = pending.get(state);
  if (!verifier) throw new Error("Phiên đăng nhập không hợp lệ hoặc đã dùng, bấm Kết nối lại");
  pending.delete(state);
  const json = await tokenRequest({ code, code_verifier: verifier, grant_type: "authorization_code", redirect_uri: redirectUri() });
  if (!json.refresh_token) throw new Error("Google không trả refresh token, bấm Kết nối lại");
  // The consent screen lets the user untick a scope; without full Drive the parent folder is invisible.
  if (!json.scope?.split(" ").includes(SCOPE)) throw new Error("Cần tick quyền xem, sửa, tạo và xoá file trên Google Drive. Bấm Kết nối lại.");
  setPreference("drive:auth", { refreshToken: json.refresh_token, email: null, scope: json.scope } satisfies Auth);
  const about = (await gjson(`${API}/about?fields=user(emailAddress)`)) as { user: { emailAddress: string } };
  setPreference("drive:auth", { ...getAuth()!, email: about.user.emailAddress });
  events.emit("change");
}

export async function disconnect() {
  const auth = getAuth();
  setPreference("drive:auth", null);
  access = null;
  if (auth) await fetch(`https://oauth2.googleapis.com/revoke?token=${auth.refreshToken}`, { method: "POST" }).catch(() => undefined);
}

async function token() {
  if (access && access.expires > Date.now()) return access.token;
  const auth = getAuth();
  if (!hasScope(auth)) throw new Error("Chưa kết nối Google Drive (Cài đặt)");
  await tokenRequest({ refresh_token: auth!.refreshToken, grant_type: "refresh_token" });
  return access!.token;
}

export class DriveError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function gfetch(url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${await token()}` } });
  if (!res.ok && res.status !== 308) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new DriveError(`Google Drive: ${body?.error?.message ?? res.statusText} (${res.status})`, res.status);
  }
  return res;
}
export const gjson = async (url: string, init?: RequestInit) => (await gfetch(url, init)).json() as Promise<unknown>;

/** Accepts a folder link as copied from Drive (…/folders/<id>, ?id=<id>) or a bare id. */
export async function resolveFolder(link: string): Promise<DriveFolder & { driveId: string | null }> {
  const id = (/\/folders\/([\w-]+)/.exec(link) ?? /[?&]id=([\w-]+)/.exec(link) ?? /^([\w-]{10,})$/.exec(link.trim()))?.[1];
  if (!id) throw new Error("Không đọc được id thư mục từ link này");
  const email = getAuth()?.email ?? "tài khoản đang kết nối";
  let file: { id: string; name: string; mimeType: string; trashed: boolean; driveId?: string; capabilities: { canAddChildren: boolean } };
  try {
    file = (await gjson(`${API}/files/${id}?fields=id,name,mimeType,trashed,driveId,capabilities(canAddChildren)&${ALL_DRIVES}`)) as typeof file;
  } catch (err) {
    if (err instanceof DriveError && err.status === 404) throw new Error(`Không thấy thư mục: link sai hoặc chưa share cho ${email}`);
    throw err;
  }
  if (file.mimeType !== FOLDER) throw new Error("Link này là file, không phải thư mục");
  if (file.trashed) throw new Error(`Thư mục "${file.name}" đang ở thùng rác`);
  if (!file.capabilities.canAddChildren) throw new Error(`${email} chỉ có quyền xem "${file.name}", cần quyền Người chỉnh sửa`);
  return { id: file.id, name: file.name, url: folderUrl(file.id), driveId: file.driveId ?? null };
}

export async function setParent(link: string) {
  const { id, name, url } = await resolveFolder(link);
  const parent: DriveFolder = { id, name, url };
  setPreference("drive:parent", parent);
  return parent;
}

async function children(parent: { id: string; driveId: string | null }, filter: string): Promise<RemoteFile[]> {
  const params = new URLSearchParams({
    q: `'${parent.id}' in parents and trashed = false and ${filter}`,
    fields: "files(id,name,md5Checksum)",
    orderBy: "createdTime",
    pageSize: "1000",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
    ...(parent.driveId ? { corpora: "drive", driveId: parent.driveId } : {}),
  });
  return ((await gjson(`${API}/files?${params}`)) as { files: RemoteFile[] }).files;
}

export type Source = { name: string; size: number; mime: string; md5: string; read: (start: number, length: number) => Buffer };

export async function upload(source: Source, parent: string, existing: string | undefined, signal: AbortSignal, onBytes: (sent: number) => void) {
  const start = await gfetch(existing ? `${UPLOAD}/files/${existing}?uploadType=resumable&${ALL_DRIVES}` : `${UPLOAD}/files?uploadType=resumable&${ALL_DRIVES}`, {
    method: existing ? "PATCH" : "POST",
    headers: { "Content-Type": "application/json", "X-Upload-Content-Type": source.mime, "X-Upload-Content-Length": String(source.size) },
    body: JSON.stringify(existing ? {} : { name: source.name, parents: [parent] }),
    signal,
  });
  const session = start.headers.get("location");
  if (!session) throw new Error("Google Drive không trả phiên upload");
  let offset = 0;
  for (;;) {
    const length = Math.min(CHUNK, source.size - offset);
    const res = await gfetch(session, {
      method: "PUT",
      headers: { "Content-Range": source.size === 0 ? "bytes */0" : `bytes ${offset}-${offset + length - 1}/${source.size}` },
      body: new Uint8Array(source.read(offset, length)),
      signal,
    });
    if (res.status !== 308) return ((await res.json()) as { id: string }).id;
    // Google may keep less than it was sent; Range says how much it really has.
    const range = res.headers.get("range");
    offset = range ? Number(range.split("-")[1]) + 1 : 0;
    onBytes(offset);
  }
}

export function fileSource(file: string): Source {
  const size = fs.statSync(file).size;
  const read = (start: number, length: number) => {
    const buffer = Buffer.alloc(length);
    const fd = fs.openSync(file, "r");
    try {
      fs.readSync(fd, buffer, 0, length, start);
    } finally {
      fs.closeSync(fd);
    }
    return buffer;
  };
  const hash = crypto.createHash("md5");
  for (let at = 0; at < size; at += CHUNK) hash.update(read(at, Math.min(CHUNK, size - at)));
  return { name: path.basename(file), size, mime: file.endsWith(".mp4") ? "video/mp4" : file.endsWith(".txt") ? "text/plain" : "image/png", md5: hash.digest("hex"), read };
}

// One block per video. `existing` is the note already on Drive: blocks for videos whose local mp4 is gone
// are carried over, so a later upload never wipes older videos' music credits.
function musicNote(name: string, variantFiles: { id: string; file: string }[], existing?: string) {
  const library = new Map(listTracks().map((t) => [path.parse(t.file).name, t]));
  const newIds = new Set(variantFiles.map((v) => v.id));
  const blocks = variantFiles.map((v) => {
    const music = (JSON.parse(fs.readFileSync(v.file, "utf-8")) as { music?: { file?: string } }).music?.file;
    const key = music ? path.parse(music).name : "";
    if (!key) return `Video ${v.id}: không có nhạc nền.`;
    const track = library.get(key);
    const url = track?.sourceUrl ?? null;
    const lines = [`Video ${v.id}`, `  Bài: ${track?.title ?? key}`, `  Nguồn: ${url ?? "chưa ghi nguồn"}`];
    if (url && new URL(url).hostname.endsWith("pixabay.com")) lines.push(`  Giấy phép: ${PIXABAY_LICENSE}`);
    return lines.join("\n");
  });
  if (existing) {
    for (const block of existing.split("\n\n").slice(1)) {
      const ids = (/^Video ([^\n:]+)/.exec(block)?.[1] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      if (ids.length && ids.some((id) => !newIds.has(id))) blocks.push(block.trim());
    }
  }
  return `Nhạc nền trong video của ${name}\n\n${blocks.join("\n\n")}\n`;
}

const payloadSchema = z.object({ parentId: z.string(), folderName: z.string(), itemId: z.string() });
const quote = (value: string) => `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

/** `only` uploads exactly these files (a buyers video has no variants); otherwise every rendered variant plus the music note. */
export async function driveUpload(ctx: JobContext, only?: string[]) {
  const { parentId, folderName, itemId } = payloadSchema.parse(ctx.job.payload);
  const id = ctx.job.productId;
  const card = only ? undefined : listProducts().find((p) => p.id === id);
  const rendered = card?.variants.filter((v) => v.video) ?? [];
  if (only ? only.length === 0 : !card || rendered.length === 0) throw new Error("Chưa có video nào render xong");

  const parent = await resolveFolder(parentId);
  let [folder] = await children(parent, `mimeType = '${FOLDER}' and name = ${quote(folderName)}`);
  if (folder) {
    ctx.log(`Đã có thư mục "${folderName}" trong "${parent.name}", đẩy vào đó`);
  } else {
    folder = (await gjson(`${API}/files?fields=id,name&${ALL_DRIVES}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: folderName, mimeType: FOLDER, parents: [parent.id] }),
    })) as RemoteFile;
    ctx.log(`Tạo thư mục "${folderName}" trong "${parent.name}"`);
  }
  const target = { id: folder.id, driveId: parent.driveId };
  const remote = new Map((await children(target, `mimeType != '${FOLDER}'`)).map((f) => [f.name, f]));

  const files: DriveUpload["files"] = [];
  const row = db
    .insert(uploads)
    .values({ productId: id, jobId: ctx.job.id, itemId, parentId: parent.id, parentName: parent.name, folderId: folder.id, folderName, createdAt: Date.now() })
    .returning({ id: uploads.id })
    .get();
  const record = (finishedAt: number | null = null) => db.update(uploads).set({ files, finishedAt }).where(eq(uploads.id, row.id)).run();

  const noteRemote = remote.get(NOTE);
  const existingNote = noteRemote && card
    ? await gfetch(`${API}/files/${noteRemote.id}?alt=media&${ALL_DRIVES}`).then((r) => r.text()).catch(() => undefined)
    : undefined;
  const note = card ? Buffer.from(musicNote(card.name ?? id, rendered, existingNote)) : null;
  const sources: Source[] = only
    ? only.map(fileSource)
    : [
        ...rendered.flatMap((v) => [v.video!, ...(v.cover ? [v.cover] : [])]).map(fileSource),
        { name: NOTE, size: note!.length, mime: "text/plain", md5: crypto.createHash("md5").update(note!).digest("hex"), read: (s, l) => note!.subarray(s, s + l) },
      ];
  const todo = sources.filter((s) => remote.get(s.name)?.md5Checksum !== s.md5);
  for (const s of sources.filter((s) => !todo.includes(s))) {
    files.push({ name: s.name, id: remote.get(s.name)!.id, size: s.size, skipped: true });
    ctx.log(`${s.name}: đã có trên Drive, giống hệt, bỏ qua`);
  }
  record();

  const total = todo.reduce((sum, s) => sum + s.size, 0);
  let done = 0;
  for (const source of todo) {
    const existing = remote.get(source.name)?.id;
    const report = (sent: number) =>
      ctx.progress(total ? Math.round(((done + sent) / total) * 100) : null, `${Math.round((done + sent) / 1e6)}/${Math.round(total / 1e6)} MB · ${source.name}`);
    report(0);
    const fileId = await upload(source, folder.id, existing, ctx.signal, report);
    done += source.size;
    files.push({ name: source.name, id: fileId, size: source.size, skipped: false });
    record();
    ctx.log(`${source.name}: ${existing ? "ghi đè bản cũ" : "đã tải lên"} (${(source.size / 1e6).toFixed(1)} MB)`);
  }
  record(Date.now());
  ctx.log(`Thư mục: ${folderUrl(folder.id)}`);
  return { itemId, folderId: folder.id };
}

const toUpload = (u: typeof uploads.$inferSelect): DriveUpload => ({
  id: u.id,
  productId: u.productId,
  jobId: u.jobId,
  itemId: u.itemId,
  parent: { id: u.parentId, name: u.parentName, url: folderUrl(u.parentId) },
  folder: { id: u.folderId, name: u.folderName, url: folderUrl(u.folderId) },
  files: u.files,
  createdAt: u.createdAt,
  finishedAt: u.finishedAt,
});

export const productUploads = (productId: string) =>
  db.select().from(uploads).where(eq(uploads.productId, productId)).orderBy(desc(uploads.id)).all().map(toUpload);

/** Drive id of a file (by basename) in the latest finished upload of a product, for serving media once local files are gone. */
export function driveFileId(productId: string, name: string): string | null {
  const rows = db
    .select()
    .from(uploads)
    .where(and(eq(uploads.productId, productId), isNotNull(uploads.finishedAt)))
    .orderBy(desc(uploads.id))
    .all();
  for (const u of rows) {
    const file = u.files.find((f) => f.name === name);
    if (file) return file.id;
  }
  return null;
}

/** Streams a Drive file (`alt=media`), passing the client's Range through so <video>/<img> can seek. */
export const driveStream = (fileId: string, range?: string) =>
  gfetch(`${API}/files/${fileId}?alt=media&${ALL_DRIVES}`, { headers: range ? { Range: range } : {} });

/** Drive jobs still open or finished recently, for the floating progress panel. */
export function driveActivity(): DriveActivity[] {
  const since = Date.now() - ACTIVITY_WINDOW;
  const open: JobStatus[] = ["queued", "running"];
  const rows = db
    .select()
    .from(jobs)
    .where(and(eq(jobs.step, "drive"), or(inArray(jobs.status, open), gte(jobs.finishedAt, since))))
    .orderBy(desc(jobs.id))
    .limit(10)
    .all();
  if (rows.length === 0) return [];
  const ids = [...new Set(rows.map((r) => r.productId))];
  const names = new Map(db.select().from(products).where(inArray(products.id, ids)).all().map((p) => [p.id, p.name]));
  for (const r of db.select().from(runs).where(inArray(runs.productId, ids)).orderBy(runs.id).all()) {
    if (!names.get(r.productId)) names.set(r.productId, r.settings.name);
  }
  const folders = new Map(db.select().from(uploads).where(inArray(uploads.jobId, rows.map((r) => r.id))).all().map((u) => [u.jobId, u.folderId]));
  return rows.map((job) => {
    const folder = folders.get(job.id);
    return {
      jobId: job.id,
      productId: job.productId,
      productName: names.get(job.productId) ?? null,
      folderName: job.payload.folderName ?? "",
      status: job.status,
      progress: job.progress,
      detail: job.detail,
      error: job.error,
      folderUrl: folder ? folderUrl(folder) : null,
      finishedAt: job.finishedAt,
    };
  });
}

/** Files directly inside a Drive folder, without Google Docs/Sheets (they have no bytes to download). */
export async function listFolderFiles(id: string): Promise<SheetFile[]> {
  const params = new URLSearchParams({
    q: `'${id}' in parents and trashed = false and mimeType != '${FOLDER}'`,
    fields: "files(id,name,size,md5Checksum,mimeType)",
    orderBy: "name",
    pageSize: "1000",
    corpora: "allDrives",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });
  const found = ((await gjson(`${API}/files?${params}`)) as { files: { id: string; name: string; size?: string; md5Checksum?: string; mimeType: string }[] }).files;
  return found
    .filter((f) => !f.mimeType.startsWith("application/vnd.google-apps."))
    .map((f) => ({ id: f.id, name: f.name, size: Number(f.size ?? 0), md5: f.md5Checksum ?? null }));
}

async function md5Of(file: string) {
  const hash = crypto.createHash("md5");
  await pipeline(fs.createReadStream(file), hash);
  return hash.digest("hex");
}

/** Downloads into `dir`, skipping files already there and identical; each file lands under its name only once complete. */
export async function downloadFiles(ctx: JobContext, files: SheetFile[], dir: string) {
  fs.mkdirSync(dir, { recursive: true });
  ctx.log(`Thư mục: ${dir}`);
  const todo: SheetFile[] = [];
  for (const f of files) {
    const target = path.join(dir, f.name);
    if (fs.existsSync(target) && fs.statSync(target).size === f.size && (!f.md5 || (await md5Of(target)) === f.md5)) {
      ctx.log(`${f.name}: đã có, giống hệt, bỏ qua`);
      continue;
    }
    todo.push(f);
  }
  const total = todo.reduce((sum, f) => sum + f.size, 0);
  let done = 0;
  for (const f of todo) {
    const target = path.join(dir, f.name);
    const part = `${target}.part`;
    const res = await gfetch(`${API}/files/${f.id}?alt=media&${ALL_DRIVES}`, { signal: ctx.signal });
    if (!res.body) throw new Error(`Google Drive không trả nội dung ${f.name}`);
    const hash = crypto.createHash("md5");
    let got = 0;
    let reported = 0;
    const body = Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]);
    body.on("data", (chunk: Buffer) => {
      got += chunk.length;
      hash.update(chunk);
      // Each report is a DB write; chunks arrive every few KB.
      if (Date.now() - reported < 500) return;
      reported = Date.now();
      ctx.progress(total ? Math.round(((done + got) / total) * 100) : null, `${Math.round((done + got) / 1e6)}/${Math.round(total / 1e6)} MB · ${f.name}`);
    });
    try {
      await pipeline(body, fs.createWriteStream(part), { signal: ctx.signal });
      if (f.md5 && hash.digest("hex") !== f.md5) throw new Error(`${f.name}: tải về bị hỏng (md5 không khớp), chạy lại`);
    } catch (err) {
      fs.rmSync(part, { force: true });
      throw err;
    }
    fs.renameSync(part, target);
    done += f.size;
    ctx.log(`${f.name}: đã tải (${(f.size / 1e6).toFixed(1)} MB)`);
  }
  ctx.log(todo.length ? `Xong ${todo.length} file, ${(total / 1e6).toFixed(0)} MB` : "Đủ file, không phải tải gì");
}
