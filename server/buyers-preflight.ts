import { GROUPS, starMismatch, starSum, type Asset, type CleanListing, type PreflightItem, type SampleStats, type StoredResearch } from "../shared/buyers.ts";

// Checks a buyers.json against the guidelines before a draft is rendered: where every number comes from, quotes,
// the media behind them, wording that turns the sample into "all buyers", what fits on a 9:16 screen and for how long.
// It reports and never edits: the user and Claude's QC decide what to change.

type When = number | [number, number];
type Phrase = { say: string; show?: string; start?: number };
type Scene = { id: string; kind: string; voiceSec?: number; phrases: Phrase[]; data: Record<string, unknown> };
type Spec = { scenes: Scene[] };
type Obj = Record<string, unknown>;

export type PreflightInput = {
  spec: Spec;
  listings: CleanListing[];
  research: StoredResearch | null;
  assets: Asset[];
  voiceRange: [number, number];
  /** The sample as the app counts it now: every stage number a funnel or sample chart may show. */
  sample?: SampleStats;
  /** Set when the sources were read again after the research, so its denominators may be out of date. */
  stale?: string | null;
};

const FRACTION = /(\d[\d.]*)\s*\/\s*(\d[\d.]*)/g;
const num = (s: string) => Number(s.replace(/\./g, ""));
const fractions = (text: string) => [...text.matchAll(FRACTION)].map((m) => `${num(m[1]!)}/${num(m[2]!)}`);
// Words that pass a sample off as every buyer.
const SWEEPING = /(mọi người mua|tất cả người mua|ai cũng|hầu hết người mua|đa số người mua|người mua nói chung|cứ (một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|\d+) người thì|\d+\s*%\s*người mua|phần trăm người mua)/i;
const squash = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const verbatim = (quote: string, text: string) =>
  quote
    .split(/…|\.\.\./)
    .map(squash)
    .filter(Boolean)
    .every((piece) => squash(text).includes(piece));

/** Longest text a slot holds on the 1080-wide canvas at its font size before it wraps past its box. */
const LIMITS: Record<string, number> = { title: 34, quote: 110, clipping: 90, group: 28, label: 24, reconsider: 30, fit: 34 };
const MIN_BEAT_SEC = 1.6;
/** Pace of the Vietnamese voices with their pauses, measured on earlier videos. */
const SYLLABLES_PER_SEC = 3.6;
const MIN_CHART_SEC = 2.2;
/** Longest a beat may sit with nothing new on screen. */
const MAX_STILL_SEC = 4;
/** Evidence beats: real footage, photos and quotes. */
const PROOF = new Set(["media", "split", "press", "seen", "quote", "claim"]);
/** Horizontal-bar charts, which make a video feel samey when they are most of it. */
const BARS = new Set(["share", "compare", "rank", "sample", "diverge"]);
const CHARTS = new Set(["share", "compare", "rank", "sample", "spec", "icons", "diverge", "funnel", "matrix", "scorecard", "wall"]);

function walk(value: unknown, visit: (o: Obj, parent: Obj | null) => void, parent: Obj | null = null) {
  if (Array.isArray(value)) value.forEach((v) => walk(v, visit, parent));
  else if (value && typeof value === "object") {
    visit(value as Obj, parent);
    for (const v of Object.values(value)) walk(v, visit, value as Obj);
  }
}

export function preflight({ spec, listings, research, assets, voiceRange, sample, stale }: PreflightInput): { items: PreflightItem[]; voiceSec: number } {
  const items: PreflightItem[] = [];
  const add = (level: PreflightItem["level"], area: string, scene: string | null, message: string) => items.push({ level, area, scene, message });
  const reviews = new Map(listings.flatMap((l) => l.reviews.map((r) => [r.id, r] as const)));
  const assetOf = new Map(assets.map((a) => [a.file, a]));

  // ── whole listing vs sample ──
  for (const l of listings.filter(starMismatch))
    add("warn", "Số toàn shop", null, `CẦN XÁC MINH: ${l.shop || l.platform} ghi ${l.ratingCount} đánh giá, phân bổ sao cộng lại ${starSum(l)}. Video hiện cả hai, không sửa cho khớp.`);
  if (!listings.some((l) => l.readAt)) add("warn", "Số toàn shop", null, "Chưa có thời điểm lấy dữ liệu shop.");

  // Pairs a number may legitimately come from: each theme in each group, and the sample itself.
  const read = research?.read;
  const known = new Map<string, string>();
  for (const t of research?.themes ?? []) {
    if (!t.facts) continue;
    known.set(`${t.facts.low.count}/${t.facts.low.total}`, `"${t.title}" ở 1–3★`);
    known.set(`${t.facts.high.count}/${t.facts.high.total}`, `"${t.title}" ở 4–5★`);
    known.set(`${t.facts.low.count + t.facts.high.count}/${t.facts.low.total + t.facts.high.total}`, `"${t.title}" cả hai nhóm`);
  }
  // Older research has no read counts: the reviews with the buyer's own words are what it read.
  const withText = (g: keyof typeof GROUPS) => listings.reduce((n, l) => n + l.reviews.filter((r) => (GROUPS[g].stars as readonly number[]).includes(r.stars) && r.text.trim()).length, 0);
  const deep = read ?? { low: withText("low"), high: withText("high") };
  const denominators = new Set<number>([deep.low, deep.high, deep.low + deep.high]);
  for (const g of Object.keys(GROUPS) as (keyof typeof GROUPS)[]) {
    const listed = listings.reduce((n, l) => n + GROUPS[g].stars.reduce((a, s) => a + l.stars[5 - s]!, 0), 0);
    if (read) known.set(`${read[g]}/${listed}`, `mẫu ${GROUPS[g].label}`);
    denominators.add(listed);
  }
  if (!research?.themes.some((t) => t.facts))
    add("warn", "Mẫu số", null, "Nghiên cứu này làm trước khi app tự đếm số theo id review: chạy lại Nghiên cứu để kiểm tra được mẫu số.");
  if (stale) add("error", "Bộ dữ liệu", null, `${stale}: chạy lại Nghiên cứu rồi Kịch bản để mọi mẫu số, tỉ lệ, lời đọc và biểu đồ dùng cùng một bộ dữ liệu.`);
  // Every number a funnel or sample chart may show: each group's listed, collected, with-text and read counts.
  const stages = new Map<number, string>();
  if (sample)
    for (const [key, row] of [["1–3★", sample.groups.low], ["4–5★", sample.groups.high], ["tất cả", sample.total]] as const) {
      stages.set(row.listed, `${key} shop ghi`);
      stages.set(row.collected, `${key} đã lấy`);
      stages.set(row.withText, `${key} có nội dung`);
      if (row.read !== null) stages.set(row.read, `${key} đọc sâu`);
    }
  for (const l of listings) if (l.ratingCount) stages.set(l.ratingCount, "tổng shop ghi");
  const unverified = (research?.verify ?? []).length;
  if (unverified) add("warn", "Cần xác minh", null, `Nghiên cứu còn ${unverified} điểm CẦN XÁC MINH: xem lại trước khi dựng.`);

  let voiceSec = 0;
  for (const scene of spec.scenes) {
    const sid = scene.id;
    voiceSec += scene.voiceSec ?? 0;
    const said = scene.phrases.map((p) => p.show ?? p.say);

    // ── wording ──
    for (const [i, p] of scene.phrases.entries()) {
      const both = `${p.say} ${p.show ?? ""}`;
      if (SWEEPING.test(both)) add("error", "Suy rộng", sid, `Cụm ${i + 1} nói như tỉ lệ của mọi người mua: "${p.show ?? p.say}".`);
      if (scene.kind !== "score" && /%|phần trăm/i.test(both) && !fractions(p.show ?? "").length)
        add("warn", "Mẫu số", sid, `Cụm ${i + 1} nêu phần trăm mà không kèm số đếm và mẫu số.`);
    }

    // ── numbers in the voice: whose sample, out of what ──
    const spoken = said.flatMap(fractions);
    for (const [i, text] of said.entries())
      for (const f of fractions(text)) {
        const d = Number(f.split("/")[1]);
        if (!denominators.has(d))
          add("error", "Mẫu số", sid, `Cụm ${i + 1}: mẫu số ${d} trong "${f}" không khớp số review đã đọc sâu (1–3★: ${deep.low}, 4–5★: ${deep.high}) hay số của shop.`);
        else if (!known.has(f)) add("warn", "Nguồn số", sid, `Cụm ${i + 1}: "${f}" không truy ra được insight nào trong nghiên cứu.`);
        if (!/★|sao|review|đánh giá/i.test(`${text} ${said[i + 1] ?? ""}`)) add("warn", "Mẫu số", sid, `Cụm ${i + 1}: "${f}" không nói của nhóm review nào.`);
      }

    // ── beats: charts match the voice, quotes verbatim, media from the right review, sizes, timing ──
    const beats = (scene.kind === "feature" ? (scene.data.beats as Obj[] | undefined) : undefined) ?? [];
    const charted: string[] = [];
    // Summary charts (matrix, scorecard) show many numbers at once on purpose: traceable, not all spoken.
    const summarized: string[] = [];
    for (const b of beats) {
      if (b.layout === "icons") charted.push(`${b.count}/${b.total}`);
      if (b.layout === "diverge") charted.push(...(b.rows as Obj[]).flatMap((x) => [`${x.bad}/${x.total}`, `${x.good}/${x.total}`]));
      if (b.layout === "matrix") summarized.push(...(b.rows as Obj[]).flatMap((x) => (x.counts as number[]).map((n, j) => `${n}/${((b.cols as Obj[])[j] as Obj).total}`)));
      if (b.layout === "scorecard") summarized.push(...(b.rows as Obj[]).flatMap((x) => fractions(String(x.stat ?? ""))));
      if (b.layout === "share") charted.push(`${b.count}/${b.total}`);
      if (b.layout === "compare") charted.push(...(b.bars as Obj[]).map((x) => `${x.count}/${x.total}`));
      if (b.layout === "rank") charted.push(...(b.items as Obj[]).map((x) => `${x.count}/${b.total}`));
      // The sample chart's full bars are the listing's own counts: only how many were read has to be said.
      if (b.layout === "sample") for (const x of b.groups as Obj[]) if (!said.some((t) => (t.match(/\d[\d.]*/g) ?? []).map(num).includes(Number(x.read)))) add("warn", "Biểu đồ ↔ lời", sid, `Biểu đồ mẫu có ${x.read} review đã đọc nhưng lời đọc không nêu số này.`);
      if (b.layout === "spec") charted.push(...(b.stats as Obj[]).flatMap((x) => fractions(String(x.value))));
      // The funnel and the sample chart show the data set itself: each number must be one the app counts now.
      if (sample && b.layout === "funnel")
        for (const x of b.steps as Obj[])
          if (!stages.has(Number(x.value))) add("error", "Bộ dữ liệu", sid, `Tầng "${x.label}" ghi ${x.value}, không khớp số nào của bộ dữ liệu hiện tại (shop ghi, đã lấy, có nội dung, đọc sâu).`);
      if (sample && b.layout === "sample")
        for (const x of b.groups as Obj[])
          for (const n of [x.read, x.of]) if (!stages.has(Number(n))) add("error", "Bộ dữ liệu", sid, `Biểu đồ mẫu nhóm ${x.label} ghi ${n}, không khớp bộ dữ liệu hiện tại.`);
    }
    // Numbers, then the chart drawing them, then the proof: evidence should not open a scene ahead of its chart.
    const firstChart = beats.findIndex((b) => CHARTS.has(String(b.layout)) && b.layout !== "wall");
    const firstProof = beats.findIndex((b) => PROOF.has(String(b.layout)));
    if (firstChart > 0 && firstProof >= 0 && firstProof < firstChart)
      add("warn", "Dẫn dắt", sid, `Bằng chứng (${beats[firstProof]!.layout}) hiện trước biểu đồ (${beats[firstChart]!.layout}): nên nêu số → vẽ biểu đồ → rồi mới tới câu trích/footage.`);
    // A chart number is voiced when the fraction is said, or its count and total both are ("trong 36… 31 khen").
    const words = new Set(said.join(" ").match(/\d[\d.]*/g)?.map(num) ?? []);
    const voiced = (f: string) => spoken.includes(f) || f.split("/").every((n) => words.has(Number(n)));
    for (const f of charted) {
      if (!voiced(f)) add("warn", "Biểu đồ ↔ lời", sid, `Biểu đồ có ${f} nhưng lời đọc của cảnh không nêu số này.`);
      if (!known.has(f)) add("warn", "Nguồn số", sid, `Biểu đồ ${f} không truy ra được insight nào trong nghiên cứu.`);
    }
    for (const f of summarized) if (!known.has(f)) add("warn", "Nguồn số", sid, `Bảng tổng hợp có ${f} không truy ra được insight nào trong nghiên cứu.`);
    if (charted.length) for (const f of spoken) if (!charted.includes(f)) add("warn", "Biểu đồ ↔ lời", sid, `Lời đọc nêu ${f} nhưng biểu đồ của cảnh không có số này.`);
    if (beats.filter((b) => CHARTS.has(String(b.layout)) && b.layout !== "wall").length > 2) add("warn", "Dễ đọc", sid, "Hơn hai biểu đồ trong một cảnh: tách cảnh hoặc bỏ bớt.");

    walk(scene.data, (o, parent) => {
      // Quotes and clippings: verbatim, and from the review they name.
      if (typeof o.text === "string" && typeof o.stars === "number" && typeof o.meta === "string") {
        const ref = typeof o.ref === "string" ? o.ref : null;
        const r = ref ? reviews.get(ref) : null;
        if (ref && !r) add("error", "Trích dẫn", sid, `Mã review ${ref} không có trong review đã lấy.`);
        else if (r && !verbatim(o.text, r.text)) add("error", "Trích dẫn", sid, `"${o.text}" không khớp nguyên văn review ${ref}.`);
        else if (r && r.stars !== o.stars) add("error", "Trích dẫn", sid, `"${o.text}" ghi ${o.stars}★ nhưng review ${ref} là ${r.stars}★.`);
        else if (!r && ![...reviews.values()].some((x) => verbatim(o.text as string, x.text))) add("error", "Trích dẫn", sid, `"${o.text}" không tìm thấy nguyên văn trong review nào.`);
        if (!ref) add("warn", "Trích dẫn", sid, `"${o.text}" chưa có mã review (ref).`);
        if (o.text.length > (parent && "clipping" in parent ? LIMITS.clipping! : LIMITS.quote!)) add("warn", "Dễ đọc", sid, `Trích dẫn dài ${o.text.length} ký tự, dễ tràn khung: "${o.text.slice(0, 40)}…"`);
      }
      // Media: the source label's stars match the review the file came from, and a quote beside it is the same review.
      const src = typeof o.src === "string" ? o.src : null;
      if (src && /^(img|clip)\//.test(src)) {
        const a = assetOf.get(src);
        if (!a) add("error", "Media", sid, `${src} không có trong danh sách media đã tải.`);
        else if (a.reviewId) {
          const r = reviews.get(a.reviewId);
          const label = [o.source, parent?.source].find((x) => typeof x === "string") as string | undefined;
          const shown = label ? /([1-5])★/.exec(label)?.[1] : undefined;
          if (r && shown && Number(shown) !== r.stars) add("error", "Media", sid, `${src} ghi nguồn ${shown}★ nhưng là media của review ${a.reviewId} (${r.stars}★).`);
          const quoted = parent ? [(parent.clipping as Obj | undefined)?.ref, ...((parent.quotes as Obj[] | undefined) ?? []).map((q) => q.ref)].filter(Boolean) : [];
          if (quoted.length && !quoted.includes(a.reviewId)) add("warn", "Media", sid, `${src} là của review ${a.reviewId}, khác review được trích bên cạnh: kiểm tra ảnh có minh họa đúng ý.`);
        }
      }
      // Headlines that wrap past their box.
      if (typeof o.text === "string" && Array.isArray(o.hot) && typeof o.stars !== "number" && o.text.length > LIMITS.title!) add("warn", "Dễ đọc", sid, `Dòng chữ dài ${o.text.length} ký tự: "${o.text}".`);
    });
    for (const b of beats) {
      for (const x of (b.bars as Obj[] | undefined) ?? []) if (String(x.label).length > LIMITS.label!) add("warn", "Dễ đọc", sid, `Nhãn thanh dài: "${x.label}".`);
      for (const x of (b.items as Obj[] | undefined) ?? []) if (String(x.label).length > LIMITS.label!) add("warn", "Dễ đọc", sid, `Nhãn chủ đề dài: "${x.label}".`);
      if (typeof b.group === "string" && b.group.length > LIMITS.group!) add("warn", "Dễ đọc", sid, `Nhãn nhóm dài: "${b.group}".`);
    }
    const reconsider = (scene.data.reconsider as Obj | undefined)?.items as string[] | undefined;
    for (const it of reconsider ?? []) if (it.length > LIMITS.reconsider!) add("warn", "Dễ đọc", sid, `Ý "Cân nhắc nếu" dài: "${it}".`);

    // A highlighted word has to be a whole word of the quote, or the highlighter has nothing to land on.
    walk(scene.data, (o) => {
      if (!Array.isArray(o.hot) || typeof o.text !== "string") return;
      const tokens = o.text.split(" ");
      for (const h of o.hot as string[]) if (!tokens.includes(h)) add("warn", "Trích dẫn", sid, `Từ tô "${h}" không phải một từ nguyên trong "${o.text}".`);
    });

    // Each beat has to stay up long enough to read on a phone. Before voicing, phrase times are estimated.
    const voicedScene = (scene.voiceSec ?? 0) > 1 && scene.phrases.some((p) => (p.start ?? 0) > 0);
    const estimate: number[] = [];
    let clock = 0;
    for (const p of scene.phrases) {
      estimate.push(clock);
      clock += p.say.trim().split(/\s+/).length / SYLLABLES_PER_SEC + ((p as { pause?: number }).pause ?? 0.3);
    }
    const starts = voicedScene ? scene.phrases.map((p) => p.start ?? 0) : estimate;
    const sceneLen = voicedScene ? (scene.voiceSec ?? 0) : clock;
    const at = (w: When) => (Array.isArray(w) ? (starts[w[0]] ?? 0) + w[1] / 30 : (starts[w] ?? 0));
    const beatStart = beats.map((b, i) => (i === 0 ? 0 : at(b.at as When)));
    for (const [i, b] of beats.entries()) {
      const end = beatStart[i + 1] ?? sceneLen;
      const len = end - beatStart[i]!;
      const min = CHARTS.has(String(b.layout)) ? MIN_CHART_SEC : MIN_BEAT_SEC;
      if (len < min) add("warn", "Nhịp", sid, `Beat ${i + 1} (${b.layout}) chỉ hiện ${len.toFixed(1)}s, cần khoảng ${min}s để đọc kịp trên điện thoại.`);
      // Something new should land every few seconds: a bar, a row, a card, a highlight, a close-up. Clips move on their own.
      if (b.layout === "media" || b.layout === "split") {
        // Footage effects stay inside the beat and point at something real.
        const clip = (b.clip ?? {}) as Obj;
        const mark = clip.mark as { box: number[]; at: When } | undefined;
        if (mark && (mark.box.some((x) => x < 0 || x > 1) || mark.box[0]! + mark.box[2]! > 1.001 || mark.box[1]! + mark.box[3]! > 1.001))
          add("error", "Media", sid, `Beat ${i + 1}: vùng khoanh trên clip ${JSON.stringify(mark.box)} nằm ngoài khung (x, y, rộng, cao theo tỉ lệ 0–1).`);
        const freeze = clip.freeze as { at: When; hold?: number } | undefined;
        if (mark && !freeze) add("warn", "Media", sid, `Beat ${i + 1}: khoanh vùng trên clip mà không đứng hình, vật có thể chạy khỏi vùng khoanh.`);
        if (freeze && at(freeze.at) + (freeze.hold ?? 1.2) > end + 0.05) add("warn", "Nhịp", sid, `Beat ${i + 1}: đứng hình kéo qua hết beat.`);
        continue;
      }
      const moments = [beatStart[i]!];
      walk(b, (o) => {
        for (const w of [o.at, o.hotAt]) if (typeof w === "number" || Array.isArray(w)) moments.push(at(w as unknown as When));
      });
      const marks = [...new Set(moments.filter((x) => x >= beatStart[i]! - 0.01 && x <= end).map((x) => Math.round(x * 10) / 10))].sort((a, b) => a - b);
      marks.push(end);
      const still = Math.max(...marks.slice(1).map((x, k) => x - marks[k]!));
      if (still > MAX_STILL_SEC)
        add("warn", "Chuyển động", sid, `Beat ${i + 1} (${b.layout}) đứng yên ${still.toFixed(1)}s không có lớp mới: chia thêm thanh/dòng/câu trích theo nhịp lời, hoặc tách beat.`);
    }
  }

  // ── variety: the same chart scene after scene reads like a slide deck ──
  const looks = spec.scenes.flatMap((sc) => (sc.kind === "feature" ? ((sc.data.beats as Obj[] | undefined) ?? []).map((b) => ({ sid: sc.id, layout: String(b.layout) })) : []));
  for (const [k, cur] of looks.entries()) {
    const prev = looks[k - 1];
    if (prev && prev.sid !== cur.sid && prev.layout === cur.layout && CHARTS.has(cur.layout))
      add("warn", "Đa dạng", cur.sid, `Mở cảnh bằng ${cur.layout} ngay sau cảnh ${prev.sid} cũng kết bằng ${cur.layout}: đổi kiểu trình bày.`);
  }
  const firsts = spec.scenes.filter((sc) => sc.kind === "feature").map((sc) => ({ sid: sc.id, layout: String(((sc.data.beats as Obj[] | undefined) ?? [])[0]?.layout) }));
  for (const [k, cur] of firsts.entries())
    if (k > 0 && firsts[k - 1]!.layout === cur.layout) add("warn", "Đa dạng", cur.sid, `Hai cảnh liền nhau cùng mở bằng ${cur.layout}.`);
  // Footage that just plays is the weakest proof: at least one clip should point at its evidence.
  const clips = spec.scenes.flatMap((sc) => (sc.kind === "feature" ? ((sc.data.beats as Obj[] | undefined) ?? []).filter((b) => b.layout === "media") : []));
  const fxCount = clips.filter((b) => {
    const c = b.clip as Obj;
    return c.freeze || c.mark || (c.ramp as unknown[] | undefined)?.length || c.shakeAt !== undefined || (b.enter && b.enter !== "cut") || b.style === "review";
  }).length;
  if (clips.length >= 2 && fxCount === 0)
    add("warn", "Chuyển động", null, `${clips.length} clip review chỉ chạy thẳng: thử đứng hình, khoanh vùng, tua nhanh/chậm, khung review hoặc chia đôi màn hình.`);

  const charts = looks.filter((l) => CHARTS.has(l.layout) && l.layout !== "wall");
  const bars = charts.filter((l) => BARS.has(l.layout)).length;
  if (charts.length >= 4 && bars / charts.length > 0.6)
    add("warn", "Đa dạng", null, `${bars}/${charts.length} biểu đồ là thanh ngang (${[...BARS].join(", ")}): thử icons, funnel, matrix, scorecard, wall, ảnh có khoanh vùng.`);

  // Every video says what the product is right after the hook, in the shop's own photos.
  const kinds = spec.scenes.map((s) => s.kind);
  type Intro = { photos: { src: string }[]; facts: { text: string }[]; colors?: unknown };
  const intro = spec.scenes.find((s) => s.kind === "product") as { id: string; data: Intro } | undefined;
  if (!intro) add("error", "Cấu trúc", null, "Thiếu cảnh giới thiệu sản phẩm (product) sau hook.");
  else {
    if (kinds.indexOf("product") !== kinds.indexOf("hook") + 1) add("warn", "Cấu trúc", intro.id, "Cảnh giới thiệu sản phẩm nên đứng ngay sau hook.");
    for (const p of intro.data.photos)
      if (!assetOf.has(p.src)) add("error", "Media", intro.id, `Ảnh ${p.src} không có trong danh sách file.`);
      else if (!/^img\/(shop|variant)-/.test(p.src)) add("warn", "Media", intro.id, `${p.src} không phải ảnh shop.`);
    for (const x of intro.data.facts) if (x.text.length > 22) add("warn", "Chữ", intro.id, `Nhãn "${x.text}" dài ${x.text.length} ký tự (tối đa 22).`);
    if (!intro.data.colors) add("warn", "Nội dung", intro.id, "Chưa hiện các màu đang bán.");
  }
  // The voice names what the product is: the category words that open the shop's listing title.
  if (intro) {
    const say = (s: { phrases: Phrase[] }) => s.phrases.map((p) => p.say).join(" ").toLowerCase();
    const title = listings.find((l) => l.name)?.name.toLowerCase().replace(/[[(【].*?[\])】]/g, " ").trim().split(/\s+/).slice(0, 2).join(" ");
    const scene = spec.scenes.find((s) => s.id === intro.id)!;
    if (title && !say(scene).includes(title)) add("warn", "Nội dung", intro.id, `Lời đọc chưa nói đây là sản phẩm gì ("${title}…"): nêu loại sản phẩm, thương hiệu, tên máy và 2–3 tính năng shop ghi.`);
    if (intro.data.facts.length < 2) add("warn", "Nội dung", intro.id, "Nên có 2–3 tính năng nổi bật shop ghi.");
  }

  // Spoken wording: "sốp", never "gian".
  for (const s of spec.scenes)
    if (s.phrases.some((p) => /(^|\s)gian(\s|$)/i.test(p.say) && !/thời gian|không gian|trung gian/i.test(p.say)))
      add("warn", "Cách gọi", s.id, 'Lời đọc dùng chữ "gian": đổi thành "sốp".');

  // Tone follows the shop's star split, not the sample (which is weighted to 1–3★ on purpose).
  const highShare = sample && sample.total.listed ? sample.groups.high.listed / sample.total.listed : 0;
  if (highShare >= 0.85) {
    const text = (s: Scene) => s.phrases.map((p) => p.say).join(" ").toLowerCase();
    const NEG = /chê|lỗi|đau|kêu|điểm trừ|hỏng|tệ|rơi|lọt|không ổn/g;
    const POS = /khen|tốt|êm|hay|trâu|thích|năm sao|đáng/g;
    // A scene leans negative when complaint words outnumber praise words.
    const leans = (t: string) => (t.match(NEG)?.length ?? 0) - (t.match(POS)?.length ?? 0);
    const pct = Math.round(highShare * 100);
    const hook = spec.scenes.find((s) => s.kind === "hook");
    const opening = hook?.phrases[0]?.say.toLowerCase() ?? "";
    if (hook && leans(opening) > 0)
      add("warn", "Giọng", hook.id, `${pct}% đánh giá toàn shop là 4–5★ nhưng hook mở bằng lời chê: mở bằng điểm mạnh rồi gợi điều cần biết.`);
    const score = spec.scenes.find((s) => s.kind === "score");
    if (score && /một đến ba sao|1–3★/.test(score.phrases[0]?.say ?? "") && !/năm sao/.test(score.phrases[0]?.say ?? ""))
      add("warn", "Giọng", score.id, "Cảnh điểm số mở bằng số 1–3★: nói phần tích cực trước.");
    const features = spec.scenes.filter((s) => s.kind === "feature");
    const firstBad = features.findIndex((s) => leans(text(s)) > 0);
    const firstGood = features.findIndex((s) => leans(text(s)) < 0);
    if (firstBad >= 0 && (firstGood < 0 || firstBad < firstGood))
      add("warn", "Giọng", features[firstBad]!.id, `${pct}% đánh giá toàn shop là 4–5★ nhưng điểm chưa tốt đứng trước điểm mạnh: nhìn chung → điểm mạnh → "tuy nhiên".`);
    if (features.length && !features.some((s) => /tuy nhiên/.test(text(s))))
      add("warn", "Giọng", null, 'Chưa có câu chuyển "tuy nhiên" trước phần điểm cần biết.');
  }

  const end = spec.scenes.find((s) => s.kind === "verdict") as { id: string; data: { ask: { text: string } } } | undefined;
  if (end && end.data.ask.text.length > 26) add("warn", "Chữ", end.id, `Câu hỏi cuối dài ${end.data.ask.text.length} ký tự: dễ xuống 3 dòng, nên dưới 26.`);

  // Before the voice step every scene holds a placeholder length: estimate from syllables at the voice's usual pace.
  const voiced = spec.scenes.every((s) => (s.voiceSec ?? 0) > 1);
  const syllables = spec.scenes.reduce((n, s) => n + s.phrases.reduce((m, p) => m + p.say.trim().split(/\s+/).length, 0), 0);
  if (!voiced) voiceSec = syllables / SYLLABLES_PER_SEC;
  if (voiceSec < voiceRange[0] || voiceSec > voiceRange[1])
    add("warn", "Thời lượng", null, `Lời đọc ${voiced ? "" : "ước tính "}${Math.round(voiceSec)}s, ngoài khoảng ${voiceRange[0]}–${voiceRange[1]}s.`);
  return { items, voiceSec };
}
