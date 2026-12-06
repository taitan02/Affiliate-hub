import { desc, eq } from "drizzle-orm";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  sheetSettingsSchema,
  shopeeItemId,
  type ProductCard,
  type Settings,
  type SheetFile,
  type SheetItem,
  type SheetOverview,
  type SheetRow,
  type SheetScan,
  type SheetSettings,
  type SheetState,
} from "../shared/contract.ts";
import { db, getPreference, schema, setPreference } from "./db/index.ts";
import { DriveError, downloadFiles, driveStatus, gfetch, gjson, listFolderFiles } from "./drive.ts";
import { enqueue, events, toJob, type JobContext } from "./jobs/queue.ts";
import { createRun, startAnalysis } from "./jobs/steps.ts";
import { folderUrl, listProducts, productDir, slugify } from "./studio.ts";

const { jobs, products, sheetItems, sheetScans } = schema;
const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";
const SHOT = "Shot";
const SCAN_HISTORY = 20;

// Header names as the team writes them; matched ignoring case and surrounding spaces.
const COLUMNS = {
  itemId: "Itemid",
  videoStatus: "Video status",
  rawUrl: "Raw Video link",
  finalLink: "Final Video link 1",
  brand: "Brand",
  fullName: "Item name",
  shortName: "Shorten name",
  itemLink: "Item link",
  affLink: "Link Aff",
  caption: "Tiêu đề",
  price: "Promotion Price",
  status: "Status",
} as const;
const REQUIRED = ["itemId", "videoStatus", "rawUrl"] as const;

type Header = Partial<Record<keyof typeof COLUMNS, number>>;

export const sheetSettings = () => getPreference<SheetSettings | null>("sheet:settings", null);

const expandHome = (p: string) => (p === "~" || p.startsWith("~/") ? path.join(os.homedir(), p.slice(1)) : p);
const range = (tab: string, cells = "") => encodeURIComponent(`'${tab.replace(/'/g, "''")}'${cells ? `!${cells}` : ""}`);
const column = (index: number): string => (index < 26 ? "" : column(Math.floor(index / 26) - 1)) + String.fromCharCode(65 + (index % 26));

async function readValues(settings: Pick<SheetSettings, "spreadsheetId" | "tab">, cells = "") {
  const json = (await gjson(`${SHEETS}/${settings.spreadsheetId}/values/${range(settings.tab, cells)}`)) as { values?: string[][] };
  return json.values ?? [];
}

function headerOf(first: string[]): Header {
  const names = first.map((h) => h.trim().toLowerCase());
  const header: Header = {};
  for (const [key, name] of Object.entries(COLUMNS)) {
    const at = names.indexOf(name.toLowerCase());
    if (at >= 0) header[key as keyof typeof COLUMNS] = at;
  }
  const missing = REQUIRED.filter((key) => header[key] === undefined).map((key) => `"${COLUMNS[key]}"`);
  if (missing.length) throw new Error(`Dòng đầu của sheet thiếu cột ${missing.join(", ")}`);
  return header;
}

export async function saveSheetSettings(input: unknown) {
  const parsed = sheetSettingsSchema.parse(input);
  const spreadsheetId = /\/spreadsheets\/d\/([\w-]+)/.exec(parsed.url)?.[1];
  if (!spreadsheetId) throw new Error("Không đọc được id từ link Google Sheet");
  const gid = Number(/[#&?]gid=(\d+)/.exec(parsed.url)?.[1] ?? 0);
  let meta: { properties: { title: string }; sheets: { properties: { sheetId: number; title: string } }[] };
  try {
    meta = (await gjson(`${SHEETS}/${spreadsheetId}?fields=properties.title,sheets.properties(sheetId,title)`)) as typeof meta;
  } catch (err) {
    if (err instanceof DriveError && err.status === 404) {
      throw new Error(`${driveStatus().email ?? "Tài khoản đang kết nối"} không mở được sheet này. Share sheet cho tài khoản đó (quyền xem là đủ, ghi ngược cần quyền chỉnh sửa).`);
    }
    // The Drive connection's project may never have had the Sheets API switched on; Google's message carries the link.
    const enable = err instanceof DriveError && err.status === 403 ? /https:\/\/console\.developers\.google\.com\/\S+/.exec(err.message)?.[0] : undefined;
    if (enable) throw new Error(`Chưa bật Google Sheets API cho OAuth client của app. Mở ${enable}, bấm Enable, chờ vài phút rồi lưu lại.`);
    throw err;
  }
  const tab = meta.sheets.find((s) => s.properties.sheetId === gid)?.properties.title;
  if (!tab) throw new Error("Không thấy tab trong link. Mở đúng tab rồi copy link lại (link có gid=…).");
  const folder = path.resolve(expandHome(parsed.folder));
  headerOf((await readValues({ spreadsheetId, tab }, "1:1"))[0] ?? []);
  const settings: SheetSettings = { ...parsed, folder, spreadsheetId, gid, title: meta.properties.title, tab };
  setPreference("sheet:settings", settings);
  events.emit("change");
  return settings;
}

const cell = (row: string[], at: number | undefined) => (at === undefined ? "" : (row[at] ?? "").trim());

function rowData(row: string[], header: Header): SheetRow {
  const fullName = cell(row, header.fullName);
  return {
    brand: cell(row, header.brand),
    name: cell(row, header.shortName) || fullName,
    fullName,
    itemLink: cell(row, header.itemLink),
    affLink: cell(row, header.affLink),
    caption: cell(row, header.caption),
    price: cell(row, header.price),
    videoStatus: cell(row, header.videoStatus),
    status: cell(row, header.status),
    rawUrl: cell(row, header.rawUrl),
  };
}

const folderId = (url: string) => /\/folders\/([\w-]+)/.exec(url)?.[1] ?? null;

async function listRaw(rawUrl: string): Promise<SheetFile[]> {
  const id = folderId(rawUrl);
  if (!rawUrl) throw new Error("Chưa có link raw trên sheet");
  if (!id) throw new Error("Link raw không phải thư mục Google Drive");
  let files: SheetFile[];
  try {
    files = await listFolderFiles(id);
  } catch (err) {
    // A mangled folder id comes back as 400, an unshared one as 404.
    if (err instanceof DriveError && (err.status === 400 || err.status === 404)) throw new Error(`Không mở được thư mục raw: link sai hoặc chưa share cho ${driveStatus().email}`);
    throw err;
  }
  if (files.length === 0) throw new Error("Thư mục raw trống");
  return files;
}

/** A folder already named `… - <itemId>` (made by hand earlier) is reused, so nothing downloads twice. */
function localDirOf(itemId: string, name: string, base: string, existing: string[]) {
  const found = existing.find((d) => d === itemId || d.endsWith(` - ${itemId}`));
  const safe = name.replace(/[/:\\]/g, "-").replace(/\s+/g, " ").trim().slice(0, 80).trim();
  return path.join(base, found ?? (safe ? `${safe} - ${itemId}` : itemId));
}

const listDirs = (base: string) => (fs.existsSync(base) ? fs.readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name) : []);

const productFor = (itemId: string, plannedId: string, cards: ProductCard[]) =>
  cards.find((c) => c.id === plannedId || c.id.endsWith(`-${itemId}`) || shopeeItemId(c.shopeeUrl) === itemId);

const COLUMN_STATE: Record<ProductCard["column"], SheetState> = { choosing: "choosing", running: "making", review: "review", rendered: "rendered" };

function buildItems(settings: SheetSettings): SheetItem[] {
  const rows = db.select().from(sheetItems).all();
  const cards = listProducts();
  const dirs = listDirs(settings.folder);
  const downloads = new Map<string, typeof jobs.$inferSelect>();
  for (const j of db.select().from(jobs).where(eq(jobs.step, "sheet-download")).orderBy(jobs.id).all()) downloads.set(j.payload.itemId ?? "", j);

  return rows
    .map((r): SheetItem => {
      const localDir = localDirOf(r.itemId, r.data.name, settings.folder, dirs);
      const plannedId = slugify(path.basename(localDir));
      const card = productFor(r.itemId, plannedId, cards);
      const job = downloads.get(r.itemId) ?? null;
      const local = (r.remote ?? []).filter((f) => {
        const file = path.join(localDir, f.name);
        return fs.existsSync(file) && fs.statSync(file).size === f.size;
      }).length;
      const jobOpen = job?.status === "queued" || job?.status === "running";
      const jobFailed = job?.status === "failed" || job?.status === "interrupted";
      const error = jobFailed ? job.error : r.error;
      const state: SheetState =
        r.skippedAt ? "skipped"
        : card ? COLUMN_STATE[card.column]
        : jobOpen ? "downloading"
        : r.data.videoStatus === "" ? "unshot"
        : r.data.videoStatus !== SHOT ? "outside"
        : error ? "error"
        : r.remote && local === r.remote.length ? "ready"
        : "new";
      return {
        ...r.data,
        itemId: r.itemId,
        row: r.row,
        inSheet: r.inSheet,
        firstSeenAt: r.firstSeenAt,
        changedAt: r.changedAt,
        state,
        error: state === "error" ? error : null,
        remote: r.remote,
        local,
        localDir,
        productId: card?.id ?? plannedId,
        hasProduct: !!card,
        runId: card?.openRuns[0]?.id ?? card?.activeRunId ?? null,
        job: job ? toJob(job) : null,
      };
    })
    .sort((a, b) => Number(b.inSheet) - Number(a.inSheet) || a.row - b.row);
}

export function sheetOverview(): SheetOverview {
  const settings = sheetSettings();
  const scans = db.select().from(sheetScans).orderBy(desc(sheetScans.id)).limit(SCAN_HISTORY).all();
  return { connected: driveStatus().connected, settings, items: settings ? buildItems(settings) : [], scans };
}

function queueDownload(item: SheetItem) {
  enqueue(item.productId, null, "net", [{ step: "sheet-download", payload: { itemId: item.itemId } }]);
}

let scanning = false;

export function startSheetScan(auto: boolean) {
  const settings = sheetSettings();
  if (!settings) throw new Error("Chưa đặt link Google Sheet");
  if (!driveStatus().connected) throw new Error("Chưa kết nối Google Drive (Cài đặt)");
  if (scanning) throw new Error("Đang quét, chờ lần này xong");
  scanning = true;
  const scan = db.insert(sheetScans).values({ auto, createdAt: Date.now() }).returning().get();
  events.emit("change");
  void scanSheet(settings, scan)
    .catch((err: unknown) => db.update(sheetScans).set({ error: err instanceof Error ? err.message : String(err) }).where(eq(sheetScans.id, scan.id)).run())
    .finally(() => {
      db.update(sheetScans).set({ finishedAt: Date.now() }).where(eq(sheetScans.id, scan.id)).run();
      scanning = false;
      events.emit("change");
    });
  return scan.id;
}

async function scanSheet(settings: SheetSettings, scan: typeof sheetScans.$inferSelect) {
  const [first = [], ...body] = await readValues(settings);
  const header = headerOf(first);
  const read = new Map<string, { row: number; data: SheetRow }>();
  body.forEach((values, i) => {
    const itemId = cell(values, header.itemId);
    if (/^\d+$/.test(itemId) && !read.has(itemId)) read.set(itemId, { row: i + 2, data: rowData(values, header) });
  });

  const now = Date.now();
  const before = new Map(db.select().from(sheetItems).all().map((r) => [r.itemId, r]));
  const added: string[] = [];
  const changed: SheetScan["changed"] = [];
  const removed: string[] = [];
  for (const [itemId, { row, data }] of read) {
    const old = before.get(itemId);
    if (!old) {
      added.push(itemId);
      db.insert(sheetItems).values({ itemId, row, data, firstSeenAt: now, changedAt: now }).run();
      continue;
    }
    if (old.data.videoStatus !== data.videoStatus) changed.push({ itemId, from: old.data.videoStatus, to: data.videoStatus });
    const differs = JSON.stringify(old.data) !== JSON.stringify(data) || !old.inSheet;
    db.update(sheetItems)
      .set({ row, data, inSheet: true, ...(differs ? { changedAt: now } : {}) })
      .where(eq(sheetItems.itemId, itemId))
      .run();
  }
  for (const old of before.values()) {
    if (old.inSheet && !read.has(old.itemId)) {
      removed.push(old.itemId);
      db.update(sheetItems).set({ inSheet: false, changedAt: now }).where(eq(sheetItems.itemId, old.itemId)).run();
    }
  }
  db.update(sheetScans).set({ rows: read.size, added, changed, removed }).where(eq(sheetScans.id, scan.id)).run();
  events.emit("change");

  // Only rows still waiting for a video need their Drive folder listed.
  for (const item of buildItems(settings).filter((i) => i.inSheet && i.videoStatus === SHOT && !i.hasProduct && i.state !== "skipped" && i.state !== "downloading")) {
    try {
      db.update(sheetItems).set({ remote: await listRaw(item.rawUrl), error: null }).where(eq(sheetItems.itemId, item.itemId)).run();
    } catch (err) {
      db.update(sheetItems).set({ error: err instanceof Error ? err.message : String(err) }).where(eq(sheetItems.itemId, item.itemId)).run();
    }
  }

  let queued = 0;
  if (settings.autoDownload) {
    for (const item of buildItems(settings).filter((i) => i.inSheet && i.state === "new")) {
      queueDownload(item);
      queued++;
    }
  }
  db.update(sheetScans).set({ queued }).where(eq(sheetScans.id, scan.id)).run();
}

function itemFinder() {
  const settings = sheetSettings();
  if (!settings) throw new Error("Chưa đặt link Google Sheet");
  const all = new Map(buildItems(settings).map((i) => [i.itemId, i]));
  return (id: string) => {
    const item = all.get(id);
    if (!item) throw new Error(`Không có dòng Itemid ${id}`);
    return item;
  };
}
const itemsById = (ids: string[]) => ids.map(itemFinder());

export function downloadItems(ids: string[]) {
  const items = itemsById(ids).filter((i) => i.state !== "downloading" && !i.hasProduct);
  for (const item of items) queueDownload(item);
  return items.length;
}

/** Starts the video from the New video form; the raw download goes first unless the user picked another folder. */
export function makeVideo(itemId: string, run: Settings) {
  const settings = sheetSettings();
  if (!settings) throw new Error("Chưa đặt link Google Sheet");
  const item = itemFinder()(itemId);
  if (item.hasProduct) throw new Error(`Dòng này đã có sản phẩm ${item.productId}`);
  if (fs.existsSync(productDir(run.id))) throw new Error(`Đã có sản phẩm ${run.id}. Đặt id khác.`);
  const row = createRun(run);
  if (run.inputDir === item.localDir) {
    // A background download already queued keeps its place; it just joins the run (and its product, if the id was changed).
    if (item.state === "downloading" && item.job) db.update(jobs).set({ runId: row.id, productId: run.id }).where(eq(jobs.id, item.job.id)).run();
    else enqueue(run.id, row.id, "net", [{ step: "sheet-download", payload: { itemId } }]);
  }
  startAnalysis(run.id, row.id);
  if (settings.writeBack) void writeVideoStatus(itemId, "Editing", [SHOT]).catch(() => undefined);
  return row;
}

export function setSkipped(itemId: string, skipped: boolean) {
  db.update(sheetItems).set({ skippedAt: skipped ? Date.now() : null }).where(eq(sheetItems.itemId, itemId)).run();
}

/** Writes one `Video status` cell, only if the row still holds this Itemid and its status is one of `from`. */
async function writeVideoStatus(itemId: string, value: string, from: string[]) {
  const settings = sheetSettings();
  const item = db.select().from(sheetItems).where(eq(sheetItems.itemId, itemId)).get();
  if (!settings || !item) return;
  const [first = []] = await readValues(settings, "1:1");
  const header = headerOf(first);
  const [row = []] = await readValues(settings, `${item.row}:${item.row}`);
  if (cell(row, header.itemId) !== itemId || !from.includes(cell(row, header.videoStatus))) return;
  const target = `${column(header.videoStatus!)}${item.row}`;
  await gfetch(`${SHEETS}/${settings.spreadsheetId}/values/${range(settings.tab, target)}?valueInputOption=USER_ENTERED`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ values: [[value]] }),
  });
  db.update(sheetItems).set({ data: { ...item.data, videoStatus: value } }).where(eq(sheetItems.itemId, itemId)).run();
  events.emit("change");
}

/** After a render: marks the product's sheet row Edited when write-back is on. */
export async function markRendered(productId: string) {
  if (!sheetSettings()?.writeBack) return;
  const shopeeUrl = db.select().from(products).where(eq(products.id, productId)).get()?.shopeeUrl ?? null;
  const item = db
    .select()
    .from(sheetItems)
    .all()
    .find((i) => productId.endsWith(`-${i.itemId}`) || shopeeItemId(shopeeUrl) === i.itemId);
  if (item) await writeVideoStatus(item.itemId, "Edited", [SHOT, "Editing"]);
}

/**
 * After a Drive upload: fills an empty `Final Video link 1` with a Drive chip to the folder, like the team does by hand.
 * Later uploads into the same row leave it alone.
 */
export async function markUploaded(itemId: string, folderId: string) {
  const settings = sheetSettings();
  const item = db.select().from(sheetItems).where(eq(sheetItems.itemId, itemId)).get();
  if (!settings?.writeBack || !item) return false;
  const [first = []] = await readValues(settings, "1:1");
  const header = headerOf(first);
  if (header.finalLink === undefined) throw new Error(`Sheet không có cột "${COLUMNS.finalLink}"`);
  const [row = []] = await readValues(settings, `${item.row}:${item.row}`);
  if (cell(row, header.itemId) !== itemId || cell(row, header.finalLink)) return false;
  // A rich link chip is written as "@" plus chipRuns; Sheets then shows the folder's own name.
  const value = { userEnteredValue: { stringValue: "@" }, chipRuns: [{ startIndex: 0, chip: { richLinkProperties: { uri: folderUrl(folderId) } } }] };
  await gfetch(`${SHEETS}/${settings.spreadsheetId}:batchUpdate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      requests: [
        {
          updateCells: {
            rows: [{ values: [value] }],
            fields: "userEnteredValue,chipRuns",
            start: { sheetId: settings.gid, rowIndex: item.row - 1, columnIndex: header.finalLink },
          },
        },
      ],
    }),
  });
  return true;
}

export async function sheetDownload(ctx: JobContext) {
  const itemId = ctx.job.payload.itemId ?? "";
  const item = itemFinder()(itemId);
  const files = await listRaw(item.rawUrl);
  db.update(sheetItems).set({ remote: files, error: null }).where(eq(sheetItems.itemId, itemId)).run();
  await downloadFiles(ctx, files, item.localDir);
}

export function startSheetTimer() {
  setInterval(() => {
    const settings = sheetSettings();
    if (!settings?.autoScan || scanning || !driveStatus().connected) return;
    const last = db.select().from(sheetScans).orderBy(desc(sheetScans.id)).limit(1).get();
    if (last && Date.now() - last.createdAt < settings.autoScan * 60_000) return;
    try {
      startSheetScan(true);
    } catch {
      // Settings changed between the check and the start; the next tick tries again.
    }
  }, 60_000);
}
