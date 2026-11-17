import fs from "node:fs";
import path from "node:path";
import type { ShopeePage } from "../shared/contract.ts";
import { run } from "./exec.ts";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
// Claude shrinks an image to about 1568px on its long side, so the text on a tall spec sheet would be unreadable unless it is cut up.
const MAX_RATIO = 2;
const OVERLAP = 80;

async function download(url: string, file: string, label: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Shopee trả ${res.status} cho ${label}`);
  const ext = EXT[res.headers.get("content-type")?.split(";")[0] ?? ""];
  if (!ext) throw new Error(`${label} không phải jpg/png/webp`);
  fs.writeFileSync(`${file}.${ext}`, Buffer.from(await res.arrayBuffer()));
  return `${file}.${ext}`;
}

/** Variant photos live under `<inputDir>/shopee/variants/`, listed with their names in `variants.json`; the reviews in `reviews.json`. */
export const SHOPEE_VARIANTS = path.join("shopee", "variants");

/**
 * Replaces `<inputDir>/shopee` with this page: the description images in order (the analyze step lists them as "Ảnh mô tả"),
 * the variant photos and the reviews.
 */
export async function saveShopee(inputDir: string, page: ShopeePage) {
  const dir = path.join(inputDir, "shopee");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(inputDir, SHOPEE_VARIANTS), { recursive: true });
  const urls = page.images;
  // Originals are often 1–2 MB PNGs from a slow CDN. The webp rendition keeps the size (it never upscales) and the text sharp at a tenth of the bytes;
  // a few at a time, because a dozen parallel connections hit Node's connect timeout.
  const files: { name: string; file: string }[] = [];
  for (let start = 0; start < urls.length; start += 4) {
    const batch = urls.slice(start, start + 4).map(async (url, j) => {
      const i = start + j;
      const name = String(i + 1).padStart(2, "0");
      return { name, file: await download(`${url}@resize_w1568_nl.webp`, path.join(dir, name), `ảnh ${i + 1}`) };
    });
    files.push(...(await Promise.all(batch)));
  }
  let saved = 0;
  for (const { name, file } of files) {
    const [w = 0, h = 0] = (await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file]))
      .trim()
      .split(",")
      .map(Number);
    if (!w || h <= w * MAX_RATIO) {
      saved++;
      continue;
    }
    const step = Math.round(w * 1.5);
    for (let y = 0, part = 1; ; y += step - OVERLAP, part++) {
      await run("ffmpeg", ["-v", "error", "-y", "-i", file, "-vf", `crop=${w}:${Math.min(step, h - y)}:0:${y}`, "-q:v", "3", path.join(dir, `${name}-${part}.jpg`)]);
      saved++;
      if (y + step >= h) break;
    }
    fs.rmSync(file);
  }

  // Several options often share one photo (the same colour with a longer cable).
  const photos = new Map<string, string>();
  for (const v of page.variants) {
    if (photos.has(v.image)) continue;
    const file = path.join(inputDir, SHOPEE_VARIANTS, String(photos.size + 1).padStart(2, "0"));
    photos.set(v.image, path.basename(await download(`${v.image}@resize_w1000_nl.webp`, file, `ảnh biến thể ${v.name}`)));
  }
  const variants = page.variants.map((v) => ({ name: v.name, image: photos.get(v.image), soldOut: v.soldOut }));
  fs.writeFileSync(path.join(dir, "variants.json"), JSON.stringify(variants, null, 2));
  fs.writeFileSync(path.join(dir, "reviews.json"), JSON.stringify(page.reviews, null, 2));
  return { images: saved, variants: photos.size, reviews: page.reviews.items.length };
}
