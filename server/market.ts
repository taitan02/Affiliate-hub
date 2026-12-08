import { createHash } from "node:crypto";
import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_WEIGHTS, parseVnd, priceBand, type MarketItem, type MarketOverview, type MarketSource, type Weights } from "../shared/carousel.ts";
import { db, getPreference, schema, setPreference } from "./db/index.ts";
import { DriveError, driveStatus, gjson } from "./drive.ts";
import { events } from "./jobs/queue.ts";

const { marketItems, marketLoads } = schema;
const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";
const SOURCE = "market:source";
const WEIGHTS = "market:weights";

// Header names as the reference sheet writes them; matched ignoring case, spaces and accents.
const COLUMNS = {
  period: ["date"],
  name: ["product name", "item name", "tên sản phẩm"],
  itemId: ["product id", "itemid", "item id"],
  l1: ["l1 global category"],
  l2: ["l2 global category"],
  l3: ["l3 global category"],
  shop: ["shop name"],
  shopId: ["shop id"],
  price: ["sale per order", "price", "giá"],
  url: ["link sp", "item link", "product link"],
  affUrl: ["link aff", "aff link"],
} as const;
const REQUIRED = ["name", "itemId"] as const;
type Header = Partial<Record<keyof typeof COLUMNS, number>>;

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const range = (tab: string) => encodeURIComponent(`'${tab.replace(/'/g, "''")}'`);

export const marketSource = () => getPreference<MarketSource | null>(SOURCE, null);
export const marketWeights = () => ({ ...DEFAULT_WEIGHTS, ...getPreference<Partial<Weights>>(WEIGHTS, {}) });
export const setMarketWeights = (weights: Weights) => (setPreference(WEIGHTS, weights), events.emit("change"));

function headerOf(first: string[]): Header {
  const names = first.map(norm);
  const header: Header = {};
  for (const [key, options] of Object.entries(COLUMNS)) {
    const at = names.findIndex((n) => (options as readonly string[]).includes(n));
    if (at >= 0) header[key as keyof typeof COLUMNS] = at;
  }
  const missing = REQUIRED.filter((k) => header[k] === undefined).map((k) => `"${COLUMNS[k][0]}"`);
  if (missing.length) throw new Error(`Dòng đầu của tab thiếu cột ${missing.join(", ")}`);
  return header;
}

function explain(err: unknown, spreadsheetId: string): never {
  if (err instanceof DriveError && err.status === 404) throw new Error(`${driveStatus().email ?? "Tài khoản Google đang kết nối"} không mở được sheet ${spreadsheetId}. Share sheet cho tài khoản đó (quyền xem là đủ).`);
  if (err instanceof DriveError && err.status === 401) throw new Error("Chưa kết nối Google. Vào Cài đặt để kết nối rồi thử lại.");
  throw err;
}

export async function saveMarketSource(input: unknown) {
  const { url } = z.object({ url: z.string().trim().min(1, "Dán link Google Sheet") }).parse(input);
  const spreadsheetId = /\/spreadsheets\/d\/([\w-]+)/.exec(url)?.[1];
  if (!spreadsheetId) throw new Error("Không đọc được id từ link Google Sheet");
  const gid = Number(/[#&?]gid=(\d+)/.exec(url)?.[1] ?? 0);
  let meta: { properties: { title: string }; sheets: { properties: { sheetId: number; title: string } }[] };
  try {
    meta = (await gjson(`${SHEETS}/${spreadsheetId}?fields=properties.title,sheets.properties(sheetId,title)`)) as typeof meta;
  } catch (err) {
    explain(err, spreadsheetId);
  }
  const tab = meta.sheets.find((s) => s.properties.sheetId === gid)?.properties.title;
  if (!tab) throw new Error("Không thấy tab trong link. Mở đúng tab rồi copy link lại (link có gid=…).");
  const source: MarketSource = { url, spreadsheetId, gid, title: meta.properties.title, tab };
  setPreference(SOURCE, source);
  return reloadMarket();
}

/** Reads the whole tab again; rows that disappeared stay in the database marked as gone, so carousels made from them still open. */
export async function reloadMarket() {
  const source = marketSource();
  if (!source) throw new Error("Chưa có link sheet dữ liệu");
  const createdAt = Date.now();
  let values: string[][];
  try {
    values = (((await gjson(`${SHEETS}/${source.spreadsheetId}/values/${range(source.tab)}`)) as { values?: string[][] }).values ?? []) as string[][];
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    db.insert(marketLoads).values({ error: message, createdAt }).run();
    events.emit("change");
    explain(err, source.spreadsheetId);
  }
  const [first = [], ...rows] = values;
  const header = headerOf(first);
  const cell = (row: string[], key: keyof typeof COLUMNS) => (header[key] === undefined ? "" : (row[header[key]!] ?? "").trim());

  const existing = new Map(db.select().from(marketItems).all().map((r) => [r.itemId, r]));
  const seen = new Set<string>();
  let added = 0;
  let changed = 0;
  let rank = 0;
  db.transaction((tx) => {
    for (const row of rows) {
      const itemId = cell(row, "itemId").replace(/\D/g, "");
      const name = cell(row, "name");
      if (!itemId || !name || seen.has(itemId)) continue;
      seen.add(itemId);
      rank++;
      const shopId = cell(row, "shopId");
      const values = {
        rank,
        name,
        l1: cell(row, "l1"),
        l2: cell(row, "l2"),
        l3: cell(row, "l3"),
        shop: cell(row, "shop"),
        shopId,
        price: parseVnd(cell(row, "price")),
        url: cell(row, "url") || (shopId ? `https://shopee.vn/product/${shopId}/${itemId}` : ""),
        affUrl: cell(row, "affUrl"),
        period: cell(row, "period"),
        inSheet: true,
      };
      const before = existing.get(itemId);
      if (!before) {
        added++;
        tx.insert(marketItems).values({ itemId, ...values, firstSeenAt: createdAt, changedAt: createdAt }).run();
        continue;
      }
      const differs = (Object.keys(values) as (keyof typeof values)[]).some((k) => k !== "rank" && before[k] !== values[k]);
      if (differs) changed++;
      tx.update(marketItems)
        .set({ ...values, changedAt: differs ? createdAt : before.changedAt })
        .where(eq(marketItems.itemId, itemId))
        .run();
    }
  });
  let removed = 0;
  for (const [itemId, row] of existing) {
    if (seen.has(itemId) || !row.inSheet) continue;
    removed++;
    db.update(marketItems).set({ inSheet: false, changedAt: createdAt }).where(eq(marketItems.itemId, itemId)).run();
  }
  const load = db.insert(marketLoads).values({ rows: seen.size, added, changed, removed, createdAt }).returning().get();
  events.emit("change");
  return load;
}

const toItem = (r: typeof marketItems.$inferSelect): MarketItem => ({
  itemId: r.itemId,
  rank: r.rank,
  name: r.name,
  l1: r.l1,
  l2: r.l2,
  l3: r.l3,
  shop: r.shop,
  shopId: r.shopId,
  price: r.price,
  band: priceBand(r.price),
  url: r.url,
  affUrl: r.affUrl,
  period: r.period,
  inSheet: r.inSheet,
});

export const marketItemsList = (inSheetOnly = true) =>
  db
    .select()
    .from(marketItems)
    .where(inSheetOnly ? eq(marketItems.inSheet, true) : undefined)
    .orderBy(asc(marketItems.rank))
    .all()
    .map(toItem);

export function marketItemsById(ids: string[]) {
  const all = new Map(db.select().from(marketItems).all().map((r) => [r.itemId, toItem(r)]));
  return ids.flatMap((id) => (all.has(id) ? [all.get(id)!] : []));
}

export function marketOverview(): MarketOverview {
  return {
    source: marketSource(),
    loads: db.select().from(marketLoads).orderBy(desc(marketLoads.id)).limit(10).all(),
    items: marketItemsList(),
    weights: marketWeights(),
  };
}

const MANUAL_RANK = 100_000;
// shopee.vn/<slug>-i.<shopId>.<itemId> and shopee.vn/product/<shopId>/<itemId>
const SHOP_LINK = [/-i\.(\d+)\.(\d+)/, /\/product\/(\d+)\/(\d+)/];

/**
 * A product the user brings in that the sheet does not list: a product page link or just a name. It is kept with
 * inSheet false, so reloading the sheet leaves it alone, and the sheet takes it over if it ever lists the same item.
 */
export function addManualItem(input: string): MarketItem {
  const text = input.trim();
  if (text.length < 3) throw new Error("Nhập link hoặc tên sản phẩm");
  let itemId: string;
  let shopId = "";
  let url = "";
  let name = text;
  if (/^https?:\/\//i.test(text)) {
    const link = new URL(text);
    const match = SHOP_LINK.map((re) => re.exec(link.pathname)).find(Boolean);
    if (!match) throw new Error("Chưa nhận ra link này. Dán link trang sản phẩm, hoặc gõ tên sản phẩm.");
    shopId = match[1]!;
    itemId = match[2]!;
    url = `${link.origin}${link.pathname}`;
    const slug = decodeURIComponent(link.pathname.split("/").pop() ?? "").replace(/-i\.\d+\.\d+$/, "");
    name = slug && !/^\d+$/.test(slug) ? slug.replace(/-/g, " ") : `Sản phẩm ${itemId}`;
  } else {
    itemId = `ten-${createHash("sha1").update(text.toLowerCase()).digest("hex").slice(0, 12)}`;
  }
  const existing = db.select().from(marketItems).where(eq(marketItems.itemId, itemId)).get();
  if (existing) return toItem(existing);
  const now = Date.now();
  return toItem(db.insert(marketItems).values({ itemId, rank: MANUAL_RANK, name, shopId, url, inSheet: false, firstSeenAt: now, changedAt: now }).returning().get());
}
