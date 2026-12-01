import { desc, eq } from "drizzle-orm";
import fs from "node:fs";
import path from "node:path";
import { shopeeItemId, type BuyersCard, type BuyersDetail, type BuyersSpec, type BuyersVersion, type RelatedVideo, type SeriesKind, type VideoKind } from "../shared/contract.ts";
import { config } from "./config.ts";
import { db, schema } from "./db/index.ts";
import { listProducts, productDir, slugify } from "./studio.ts";

const { buyers, buyersVersions, products } = schema;

const readIf = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, "utf-8") : null);
const readSpec = (file: string) => {
  const text = readIf(file);
  return text ? (JSON.parse(text) as BuyersSpec) : null;
};
const versionDir = (id: string, n: number) => path.join(config.dataDir, "buyers", id, `v${n}`);

// Pilots were built by hand in chat: their QC and contact sheet sit in output/pilot/<slug without "buyers-">, older specs in raw/buyers-vN.json.
export function importStudioBuyers() {
  const known = new Set(db.select({ id: buyers.productId }).from(buyers).all().map((r) => r.id));
  for (const entry of fs.readdirSync(config.productsDir, { withFileTypes: true })) {
    const id = entry.name;
    const dir = productDir(id);
    if (!entry.isDirectory() || known.has(id)) continue;
    if (fs.existsSync(path.join(dir, "versus.json"))) {
      importStudioVersus(id);
      continue;
    }
    const specFile = path.join(dir, "buyers.json");
    if (!fs.existsSync(specFile)) continue;

    const research = readIf(path.join(dir, "research.md")) ?? "";
    const links = [...new Set(research.match(/https:\/\/(?:shopee\.vn|(?:www\.)?lazada\.vn)\/[^\s)]+/g) ?? [])];
    const shopee = links.find((l) => shopeeItemId(l));
    const title = researchTitle(research)?.replace(/^BUYERS\s*[–-]\s*/, "");

    const pilot = pilotDir(id);
    const qc = path.join(pilot, "qc.md");
    const sheet = path.join(pilot, "contact-sheet.jpg");
    const raw = path.join(dir, "raw");
    const older = (fs.existsSync(raw) ? fs.readdirSync(raw) : []).flatMap((f) => {
      const m = /^buyers-v(\d+)\.json$/.exec(f);
      return m ? [{ n: Number(m[1]), spec: path.join(raw, f) }] : [];
    });
    // raw/buyers-vN.json with N equal to the QC's version is a backup taken while fixing that same version.
    const latest = Number(/^# QC bản (\d+)/m.exec(readIf(qc) ?? "")?.[1]) || Math.max(0, ...older.map((o) => o.n)) + 1;
    const video = [`${id}-final.mp4`, `${id}.mp4`].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f)) ?? null;

    const keep = (file: string) => {
      if (!fs.existsSync(file)) return null;
      const to = path.join(versionDir(id, latest), path.basename(file));
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(file, to);
      return to;
    };
    const mtime = (file: string) => Math.round(fs.statSync(file).mtimeMs);

    db.transaction((tx) => {
      tx.insert(products).values({ id, name: title || null, shopeeUrl: shopee ?? null }).onConflictDoNothing().run();
      tx.insert(buyers).values({ productId: id, stage: "versions", itemId: shopeeItemId(shopee ?? null), links, imported: true, createdAt: Math.round(fs.statSync(dir).birthtimeMs) }).run();
      for (const o of older.filter((o) => o.n < latest)) {
        tx.insert(buyersVersions).values({ productId: id, n: o.n, spec: o.spec, createdAt: mtime(o.spec) }).run();
      }
      tx.insert(buyersVersions).values({ productId: id, n: latest, spec: specFile, video, contactSheet: keep(sheet), qc: keep(qc), createdAt: mtime(video ?? specFile) }).run();
    });
  }
}

const pilotDir = (id: string) => path.join(config.root, "output", "pilot", id.replace(/^buyers-/, ""));
const researchTitle = (research: string) => /^#\s*(.+)$/m.exec(research)?.[1]?.replace(/:\s*nghiên cứu.*$/i, "").trim();

// Versus videos keep one versus.json; each render is output/pilot/<slug>/<slug>-vN.mp4 (the -nologo cut of a version is skipped).
// They compare two items, so no single Shopee item ties them to a footage video.
function importStudioVersus(id: string) {
  const dir = productDir(id);
  const specFile = path.join(dir, "versus.json");
  const research = readIf(path.join(dir, "research.md")) ?? "";
  const links = [...new Set(research.match(/https:\/\/(?:shopee\.vn|(?:www\.)?lazada\.vn)\/[^\s)]+/g) ?? [])];
  const pilot = pilotDir(id);
  const slug = path.basename(pilot);
  const renders = (fs.existsSync(pilot) ? fs.readdirSync(pilot) : [])
    .flatMap((f) => {
      const m = new RegExp(`^${slug}-v(\\d+)\\.mp4$`).exec(f);
      return m ? [{ n: Number(m[1]), video: path.join(pilot, f) }] : [];
    })
    .sort((a, b) => a.n - b.n);
  const mtime = (file: string) => Math.round(fs.statSync(file).mtimeMs);

  db.transaction((tx) => {
    tx.insert(products).values({ id, name: researchTitle(research) || null }).onConflictDoNothing().run();
    tx.insert(buyers).values({ productId: id, kind: "versus", stage: "versions", links, imported: true, createdAt: Math.round(fs.statSync(dir).birthtimeMs) }).run();
    for (const r of renders) tx.insert(buyersVersions).values({ productId: id, n: r.n, spec: specFile, video: r.video, createdAt: mtime(r.video) }).run();
    if (!renders.length) tx.insert(buyersVersions).values({ productId: id, n: 1, spec: specFile, createdAt: mtime(specFile) }).run();
  });
}

type Row = typeof buyers.$inferSelect;
type VersionRow = typeof buyersVersions.$inferSelect;

function toCard(row: Row, name: string | null, archived: boolean, versions: VersionRow[]): BuyersCard {
  const latest = versions.at(-1);
  const spec = readSpec(latest?.spec ?? path.join(productDir(row.productId), "buyers.json"));
  const voiced = spec?.scenes.filter((s) => s.voiceSec !== undefined) ?? [];
  return {
    id: row.productId,
    kind: row.kind,
    name,
    stage: row.stage,
    itemId: row.itemId,
    links: row.links,
    imported: row.imported,
    archived,
    version: latest?.n ?? null,
    video: versions.findLast((v) => v.video && fs.existsSync(v.video))?.video ?? null,
    scenes: spec?.scenes.length ?? 0,
    voiceSec: voiced.length ? voiced.reduce((sum, s) => sum + s.voiceSec!, 0) : null,
    createdAt: row.createdAt,
  };
}

export function listBuyers(kind: SeriesKind): BuyersCard[] {
  importStudioBuyers();
  const saved = new Map(db.select().from(products).all().map((p) => [p.id, p]));
  const versions = new Map<string, VersionRow[]>();
  for (const v of db.select().from(buyersVersions).orderBy(buyersVersions.n).all()) versions.set(v.productId, [...(versions.get(v.productId) ?? []), v]);
  return db
    .select()
    .from(buyers)
    .where(eq(buyers.kind, kind))
    .orderBy(desc(buyers.createdAt))
    .all()
    .map((row) => toCard(row, saved.get(row.productId)?.name ?? null, !!saved.get(row.productId)?.archivedAt, versions.get(row.productId) ?? []));
}

/** Videos of the same Shopee item in the other kind, so each page can point at the other. */
export function relatedVideos(itemId: string | null, kind: VideoKind): RelatedVideo[] {
  if (!itemId) return [];
  return listProducts()
    .filter((p) => p.kind !== kind && (p.kind === "footage" ? shopeeItemId(p.shopeeUrl) : buyersItem(p.id)) === itemId)
    .map((p) => ({ id: p.id, name: p.name, kind: p.kind }));
}
const buyersItem = (id: string) => db.select({ itemId: buyers.itemId }).from(buyers).where(eq(buyers.productId, id)).get()?.itemId ?? null;

export function buyersDetail(id: string, kind: SeriesKind): BuyersDetail | null {
  const row = db.select().from(buyers).where(eq(buyers.productId, id)).get();
  if (row?.kind !== kind) return null;
  const saved = db.select().from(products).where(eq(products.id, id)).get();
  const versions = db.select().from(buyersVersions).where(eq(buyersVersions.productId, id)).orderBy(buyersVersions.n).all();
  const card = toCard(row, saved?.name ?? null, !!saved?.archivedAt, versions);
  const dir = productDir(id);
  return {
    ...card,
    dir,
    research: readIf(path.join(dir, "research.md")),
    spec: readSpec(versions.at(-1)?.spec ?? path.join(dir, "buyers.json")),
    versions: versions.reverse().map((v): BuyersVersion => ({
      n: v.n,
      spec: v.spec,
      video: v.video && fs.existsSync(v.video) ? v.video : null,
      contactSheet: v.contactSheet,
      qc: v.qc ? readIf(v.qc) : null,
      feedback: v.feedback,
      createdAt: v.createdAt,
    })),
    related: relatedVideos(row.itemId, kind),
  };
}

export function createBuyers(name: string, links: string[]) {
  const base = `buyers-${slugify(name)}`;
  const taken = new Set(db.select({ id: products.id }).from(products).all().map((p) => p.id));
  let id = base;
  for (let n = 2; taken.has(id) || fs.existsSync(productDir(id)); n++) id = `${base}-${n}`;
  const shopee = links.find((l) => shopeeItemId(l));
  db.transaction((tx) => {
    tx.insert(products).values({ id, name, shopeeUrl: shopee ?? null }).run();
    tx.insert(buyers).values({ productId: id, stage: "sources", itemId: shopeeItemId(shopee ?? null), links, createdAt: Date.now() }).run();
  });
  return { id };
}
