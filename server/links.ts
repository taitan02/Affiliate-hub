import { parse } from "csv-parse/sync";
import { eq, isNotNull, sql } from "drizzle-orm";
import { leadTag, PLATFORMS, type CsvField, type CsvMapping, type LinksOverview, type Post } from "../shared/contract.ts";
import { db, schema } from "./db/index.ts";
import { slugify } from "./studio.ts";

const { leads, orders, posts, preferences } = schema;
const MAPPING_KEY = "csvMapping";

// Alphanumeric only: Shopee's Sub_id rules aren't documented anywhere we could verify, so stay in the safe set.
export function makeTag(variantId: string, platform: string) {
  const code = PLATFORMS.find((p) => p.key === platform)?.code ?? "kh";
  const base = `${slugify(variantId).replace(/-/g, "").slice(0, 14)}${code}`;
  for (let n = 1; ; n++) {
    const tag = `${base}${n}`;
    if (!db.select().from(posts).where(eq(posts.tag, tag)).get()) return tag;
  }
}

export function parseCsv(csv: string) {
  const rows = parse(csv, { columns: true, bom: true, skip_empty_lines: true, relax_column_count: true, trim: true });
  return rows as Record<string, string>[];
}

const SUGGESTIONS: Record<CsvField, RegExp[]> = {
  orderId: [/id\s*đơn/i, /mã\s*đơn/i, /order\s*id/i],
  status: [/trạng\s*thái\s*đơn/i, /trạng\s*thái/i, /status/i],
  amount: [/giá\s*trị\s*đơn/i, /giá\s*trị/i, /purchase\s*value/i, /order\s*value/i],
  commission: [/tổng\s*hoa\s*hồng/i, /hoa\s*hồng\s*ròng/i, /hoa\s*hồng/i, /commission/i],
  orderedAt: [/thời\s*gian\s*(đặt|mua)/i, /purchase\s*time/i, /order\s*time/i],
  itemId: [/item\s*id/i, /mã\s*sản\s*phẩm/i, /id\s*sản\s*phẩm/i],
};

export function suggestMapping(headers: string[]): CsvMapping {
  const mapping: CsvMapping = {};
  for (const [field, patterns] of Object.entries(SUGGESTIONS) as [CsvField, RegExp[]][]) {
    for (const pattern of patterns) {
      const header = headers.find((h) => pattern.test(h));
      if (header) {
        mapping[field] = header;
        break;
      }
    }
  }
  return mapping;
}

export const savedMapping = () =>
  (db.select().from(preferences).where(eq(preferences.key, MAPPING_KEY)).get()?.value as CsvMapping | undefined) ?? null;

export function parseMoney(value: string | undefined) {
  const cleaned = (value ?? "").replace(/[^\d.,-]/g, "");
  // "12.50" keeps its decimals; "1.234.567" and "1,234" are thousands separators.
  const decimal = /[.,]\d{1,2}$/.exec(cleaned);
  const whole = decimal ? cleaned.slice(0, decimal.index) : cleaned;
  return Number(whole.replace(/[.,]/g, "")) || 0;
}

function classify(status: string) {
  if (/hủy|huỷ|cancel|return|hoàn\s*(tiền|trả)|refund|không\s*hợp\s*lệ|invalid/i.test(status)) return "cancelled" as const;
  if (/hoàn\s*thành|completed|đã\s*(thanh\s*toán|xác\s*nhận)|paid/i.test(status)) return "completed" as const;
  return "pending" as const;
}

// Sub_id layout in the export is unverified, so look for our tag as a whole token in any cell.
function findTag(row: Record<string, string>, tags: Set<string>) {
  for (const cell of Object.values(row)) {
    for (const token of cell.split(/[^a-zA-Z0-9]+/)) {
      if (tags.has(token.toLowerCase())) return token.toLowerCase();
    }
  }
  return null;
}

export function importOrders(csv: string, mapping: CsvMapping) {
  const { orderId, status, amount, commission, orderedAt, itemId } = mapping;
  if (!orderId || !status || !commission) throw new Error("Cần ghép đủ cột Mã đơn hàng, Trạng thái và Hoa hồng");
  const rows = parseCsv(csv);
  const tags = new Set([
    ...db.select({ tag: posts.tag }).from(posts).all().map((p) => p.tag),
    ...db.select({ id: leads.id }).from(leads).where(isNotNull(leads.ownLink)).all().map((l) => leadTag(l.id)),
  ]);
  const seen = new Map<string, number>();
  let matched = 0;
  let imported = 0;
  const now = Date.now();

  db.transaction((tx) => {
    for (const row of rows) {
      const id = row[orderId];
      if (!id) continue;
      // One order spans several rows; a stable key lets a newer export update the status instead of duplicating.
      const base = itemId && row[itemId] ? `${id}:${row[itemId]}` : id;
      const index = (seen.get(base) ?? 0) + 1;
      seen.set(base, index);
      const statusRaw = row[status] ?? "";
      const tag = findTag(row, tags);
      if (tag) matched++;
      const values = {
        orderId: id,
        tag,
        status: classify(statusRaw),
        statusRaw,
        amount: amount ? parseMoney(row[amount]) : 0,
        commission: parseMoney(row[commission]),
        orderedAt: orderedAt ? (row[orderedAt] ?? null) : null,
        importedAt: now,
      };
      tx.insert(orders).values({ key: `${base}#${index}`, ...values }).onConflictDoUpdate({ target: orders.key, set: values }).run();
      imported++;
    }
    tx.insert(preferences)
      .values({ key: MAPPING_KEY, value: mapping })
      .onConflictDoUpdate({ target: preferences.key, set: { value: mapping } })
      .run();
  });
  return { imported, matched, unmatched: imported - matched };
}

export function postsWithStats(productId?: string): Post[] {
  const stats = new Map(
    db
      .select({
        tag: orders.tag,
        orders: sql<number>`sum(case when ${orders.status} != 'cancelled' then 1 else 0 end)`,
        cancelled: sql<number>`sum(case when ${orders.status} = 'cancelled' then 1 else 0 end)`,
        amount: sql<number>`sum(case when ${orders.status} != 'cancelled' then ${orders.amount} else 0 end)`,
        commissionPending: sql<number>`sum(case when ${orders.status} = 'pending' then ${orders.commission} else 0 end)`,
        commissionCompleted: sql<number>`sum(case when ${orders.status} = 'completed' then ${orders.commission} else 0 end)`,
      })
      .from(orders)
      .groupBy(orders.tag)
      .all()
      .map((row) => [row.tag, row]),
  );
  const rows = productId
    ? db.select().from(posts).where(eq(posts.productId, productId)).all()
    : db.select().from(posts).all();
  return rows.map((post) => {
    const s = stats.get(post.tag);
    return {
      id: post.id,
      productId: post.productId,
      variantId: post.variantId,
      platform: post.platform,
      tag: post.tag,
      affiliateLink: post.affiliateLink,
      postUrl: post.postUrl,
      postedAt: post.postedAt,
      orders: s?.orders ?? 0,
      cancelled: s?.cancelled ?? 0,
      amount: s?.amount ?? 0,
      commissionPending: s?.commissionPending ?? 0,
      commissionCompleted: s?.commissionCompleted ?? 0,
    };
  });
}

export function linksOverview(): LinksOverview {
  const list = postsWithStats().sort((a, b) => b.commissionCompleted + b.commissionPending - (a.commissionCompleted + a.commissionPending));
  const radar = db
    .select({
      orders: sql<number>`coalesce(sum(case when ${orders.status} != 'cancelled' then 1 else 0 end), 0)`,
      cancelled: sql<number>`coalesce(sum(case when ${orders.status} = 'cancelled' then 1 else 0 end), 0)`,
      commissionPending: sql<number>`coalesce(sum(case when ${orders.status} = 'pending' then ${orders.commission} else 0 end), 0)`,
      commissionCompleted: sql<number>`coalesce(sum(case when ${orders.status} = 'completed' then ${orders.commission} else 0 end), 0)`,
    })
    .from(orders)
    .where(sql`${orders.tag} like 'radar%'`)
    .get() ?? { orders: 0, cancelled: 0, commissionPending: 0, commissionCompleted: 0 };
  const sum = (pick: (p: Post | typeof radar) => number) => [...list, radar].reduce((total, row) => total + pick(row), 0);
  const stray = db
    .select({
      orders: sql<number>`count(*)`,
      commission: sql<number>`coalesce(sum(case when ${orders.status} != 'cancelled' then ${orders.commission} else 0 end), 0)`,
    })
    .from(orders)
    .where(sql`${orders.tag} is null`)
    .get();
  return {
    posts: list,
    totals: {
      orders: sum((p) => p.orders),
      cancelled: sum((p) => p.cancelled),
      commissionPending: sum((p) => p.commissionPending),
      commissionCompleted: sum((p) => p.commissionCompleted),
    },
    unmatched: { orders: stray?.orders ?? 0, commission: stray?.commission ?? 0 },
    radar: { orders: radar.orders, commission: radar.commissionPending + radar.commissionCompleted },
    mapping: savedMapping(),
  };
}
