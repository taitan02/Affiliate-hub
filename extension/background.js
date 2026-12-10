const CHALLENGE = /just a moment|một chút|attention required/i;
// Shopee sends a signed-out or suspicious visit to one of these instead of the product.
const SHOPEE_WALL = /^https:\/\/shopee\.vn\/(verify|buyer\/login)/;
const QUIET_MS = 15_000;
const USER_MS = 120_000;
// Cloudflare starts asking after a burst of page loads; at 3 s apart it mostly did not.
const PAUSE_MS = 3000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function inTab(tabId, func) {
  const [result] = await chrome.scripting.executeScript({ target: { tabId }, func });
  return result?.result;
}

const pageState = () => ({ href: location.href, title: document.title, complete: document.readyState === "complete" });

// Runs in the Pixabay tab. Class names carry a build hash, hence the prefix selectors.
function readSearch() {
  const seconds = (text) => {
    const [m, s] = (text ?? "").split(":").map(Number);
    return Number.isFinite(m) && Number.isFinite(s) ? m * 60 + s : null;
  };
  return [...document.querySelectorAll('[class^="audioRow--"]')].flatMap((row) => {
    const title = row.querySelector('a[class^="title--"]');
    if (!title) return [];
    const links = [...row.querySelectorAll('[class^="themeAndTags--"] a')];
    return [
      {
        page: new URL(title.getAttribute("href"), location.origin).href,
        title: title.textContent.trim(),
        artist: row.querySelector('a[class^="name--"]')?.textContent.trim() ?? "",
        duration: seconds(row.querySelector('[class^="duration--"]')?.textContent.trim()),
        genre: links.filter((a) => a.href.includes("/genre/")).map((a) => a.textContent.trim()),
        tags: links.filter((a) => !a.href.includes("/genre/")).map((a) => a.textContent.trim()),
      },
    ];
  });
}

// A registered track gets claimed on YouTube, and Shorts over a minute with a claim are blocked outright.
// The flag is only in the page's JSON-LD; when unregistered the property is absent rather than false.
function readTrack() {
  const html = document.documentElement.innerHTML;
  const props = [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap((s) => {
    try {
      return JSON.parse(s.textContent).additionalProperty ?? [];
    } catch {
      return [];
    }
  });
  return {
    mp3: html.match(/https:\\?\/\\?\/cdn\.pixabay\.com\\?\/(?:download\\?\/)?audio\\?\/[^"'\s]+?\.mp3/)?.[0].replace(/\\/g, "") ?? null,
    contentId: props.some((p) => p.name === "Content ID Registered" && p.value === true),
  };
}

// Script fetches of Pixabay and Shopee pages get blocked; real navigations in the user's own Chrome mostly do not.
async function open(tab, url, read, state, landed = (href) => href.startsWith(url)) {
  const started = Date.now();
  await chrome.tabs.update(tab.id, { url });
  for (;;) {
    await sleep(800);
    const page = await inTab(tab.id, pageState).catch(() => null);
    if (page?.complete && landed(page.href) && !CHALLENGE.test(page.title)) return inTab(tab.id, read);
    const waited = Date.now() - started;
    if (!state.shown && (waited > QUIET_MS || SHOPEE_WALL.test(page?.href ?? ""))) {
      // Only the user may answer the check; the tab comes to the front for them.
      state.shown = true;
      await chrome.tabs.update(tab.id, { active: true });
      await chrome.windows.update(tab.windowId, { focused: true });
    }
    if (waited > QUIET_MS + USER_MS) throw new Error(`${new URL(url).hostname} đang bắt xác minh hoặc đăng nhập, thử lại sau`);
  }
}

// `active`: Shopee builds its review list only while the tab is visible, so the reviews reader opens in front.
async function withTab(work, { active = false } = {}) {
  const tab = await chrome.tabs.create({ url: "about:blank", active });
  const state = { shown: active };
  try {
    return await work((url, read, landed) => open(tab, url, read, state, landed));
  } finally {
    await chrome.tabs.remove(tab.id).catch(() => undefined);
  }
}

const search = (keywords) =>
  withTab(async (load) => {
    const results = [];
    for (const [i, keyword] of keywords.entries()) {
      if (i) await sleep(PAUSE_MS);
      results.push({ keyword, tracks: await load(`https://pixabay.com/music/search/${encodeURIComponent(keyword)}/`, readSearch) });
    }
    return results;
  });

const tracks = (pages) =>
  withTab(async (load) => {
    const out = [];
    for (const [i, page] of pages.entries()) {
      if (i) await sleep(PAUSE_MS);
      out.push({ page, ...(await load(page, readTrack)) });
    }
    return out;
  });

// Runs in the Shopee tab. The page renders well after load completes and its class names are hashed, so this waits for the description heading.
async function readShopee() {
  const SHOP_IMAGE = /^https:\/\/down-[a-z]+\.img\.susercontent\.com\/file\/[\w-]+$/;
  const HEADING = /^(mô tả sản phẩm|product description)$/i;
  const find = () => [...document.querySelectorAll("h2")].find((h) => HEADING.test(h.textContent.trim()));
  for (let i = 0; i < 60 && !find(); i++) {
    window.scrollBy(0, window.innerHeight);
    await new Promise((r) => setTimeout(r, 500));
  }
  const heading = find();
  if (!heading) throw new Error("Không thấy phần Mô tả sản phẩm trên trang Shopee");
  const ids = [...heading.parentElement.querySelectorAll("img")].flatMap((img) => {
    const id = (img.currentSrc || img.src).match(/susercontent\.com\/file\/([\w-]+?)(?:_tn)?(?:@|$)/)?.[1];
    return id ? [id] : [];
  });
  const images = [...new Set(ids)].map((id) => `https://down-vn.img.susercontent.com/file/${id}`);

  // Option groups are a <section> with an <h2> label and one button per option; Quantity's +/- buttons have no image.
  const variants = [...document.querySelectorAll("section")]
    .filter((s) => s.querySelector(":scope > h2"))
    .flatMap((s) => [...s.querySelectorAll("button[aria-label]")])
    .flatMap((b) => {
      const image = b.querySelector("img")?.getAttribute("src");
      return image && SHOP_IMAGE.test(image) ? [{ name: b.getAttribute("aria-label").trim(), image, soldOut: b.getAttribute("aria-disabled") === "true" }] : [];
    });

  // The ratings load once scrolled near, below the description; a product without any never shows the list.
  const COMMENTS = ".shopee-product-comment-list > [data-cmtid]";
  for (let i = 0; i < 20 && !document.querySelector(COMMENTS); i++) {
    window.scrollBy(0, window.innerHeight);
    await new Promise((r) => setTimeout(r, 500));
  }
  const reviews = [...document.querySelectorAll(COMMENTS)].map((c) => {
    const [head, content] = c.lastElementChild.children;
    return {
      name: head.firstElementChild.textContent.trim(),
      stars: head.querySelectorAll("svg.icon-rating-solid").length,
      meta: head.lastElementChild.textContent.trim(),
      text: content.innerText.trim(),
    };
  });
  const score = Number(document.querySelector(".product-rating-overview__rating-score")?.textContent) || null;
  return { images, variants, reviews: { score, items: reviews } };
}

function shopee(url) {
  if (new URL(url).hostname !== "shopee.vn") throw new Error("Chỉ đọc được link shopee.vn");
  return withTab((load) => load(url, readShopee));
}

// Runs in the Shopee tab for a carousel's product profile: the page's own JSON-LD first (stable), the visible text as a fallback.
async function readShopeeInfo() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const FILE = /susercontent\.com\/file\/([\w-]+?)(?:_tn)?(?:@|$)/;
  const num = (text) => {
    if (!text) return null;
    const t = String(text).trim().toLowerCase().replace(/\s/g, "");
    const m = /^([\d.,]+)(k|tr)?/.exec(t);
    if (!m) return null;
    const mult = m[2] === "k" ? 1000 : m[2] === "tr" ? 1_000_000 : 1;
    const raw = mult === 1 ? m[1].replace(/[.,]/g, "") : m[1].replace(",", ".");
    const n = Number(raw) * mult;
    return Number.isFinite(n) ? Math.round(n) : null;
  };
  const product = () =>
    [...document.querySelectorAll('script[type="application/ld+json"]')]
      .flatMap((s) => {
        try {
          const json = JSON.parse(s.textContent);
          return Array.isArray(json) ? json : json["@graph"] ?? [json];
        } catch {
          return [];
        }
      })
      .find((j) => j && /product/i.test(String(j["@type"])));
  for (let i = 0; i < 40 && !product() && !document.querySelector("h1"); i++) await wait(500);
  const ld = product() ?? {};
  const offers = Array.isArray(ld.offers) ? ld.offers[0] ?? {} : ld.offers ?? {};
  const top = document.body.innerText.slice(0, 6000);

  let priceMin = num(offers.lowPrice ?? offers.price);
  let priceMax = num(offers.highPrice ?? offers.price);
  if (!priceMin) {
    const prices = [...top.matchAll(/₫\s?([\d.]{4,})/g)].map((m) => num(m[1])).filter(Boolean);
    priceMin = prices.length ? Math.min(...prices.slice(0, 2)) : null;
    priceMax = prices.length ? Math.max(...prices.slice(0, 2)) : null;
  }
  const sold = /(?:đã bán|sold)\s*([\d.,]+\s*k?\+?)/i.exec(top)?.[1] ?? /([\d.,]+\s*k?\+?)\s*(?:đã bán|sold)/i.exec(top)?.[1] ?? null;
  const ratingCount = num(ld.aggregateRating?.ratingCount ?? ld.aggregateRating?.reviewCount) ?? num(/([\d.,]+\s*k?)\s*đánh giá/i.exec(top)?.[1]);
  const ratingScore = Number(ld.aggregateRating?.ratingValue) || Number(document.querySelector(".product-rating-overview__rating-score")?.textContent) || null;

  const HEADING = /^(mô tả sản phẩm|product description)$/i;
  const heading = () => [...document.querySelectorAll("h2")].find((h) => HEADING.test(h.textContent.trim()));
  // Gallery photos sit above the description; JSON-LD lists them too when present.
  const ldImages = (Array.isArray(ld.image) ? ld.image : ld.image ? [ld.image] : []).map((u) => FILE.exec(u)?.[1]).filter(Boolean);
  // Only the gallery: it sits left of the product title, below the site header. The header holds the signed-in
  // account's avatar and the shop's logo sits further down; neither is a product photo.
  const title = document.querySelector("h1")?.getBoundingClientRect();
  const domImages = [...document.querySelectorAll("img")]
    .filter((img) => {
      if (!title || img.closest("header, nav, [class*='avatar'], [class*='navbar']")) return false;
      const r = img.getBoundingClientRect();
      return r.width >= 40 && r.right <= title.left + 8 && r.top >= title.top - 200 && r.top <= title.bottom + 900;
    })
    .map((img) => FILE.exec(img.currentSrc || img.src)?.[1])
    .filter(Boolean);
  const images = [...new Set([...ldImages, ...domImages])].slice(0, 10).map((id) => `https://down-vn.img.susercontent.com/file/${id}`);

  for (let i = 0; i < 60 && !heading(); i++) {
    window.scrollBy(0, window.innerHeight);
    await wait(500);
  }
  const desc = heading();
  const description = (desc ? desc.parentElement.innerText.replace(desc.textContent, "") : String(ld.description ?? "")).trim().slice(0, 6000);

  const COMMENTS = ".shopee-product-comment-list > [data-cmtid]";
  for (let i = 0; i < 20 && !document.querySelector(COMMENTS); i++) {
    window.scrollBy(0, window.innerHeight);
    await wait(500);
  }
  const reviews = new Map();
  const collect = () => {
    for (const c of document.querySelectorAll(COMMENTS)) {
      const [head, content] = c.lastElementChild?.children ?? [];
      if (!head || !content) continue;
      const text = content.innerText.trim();
      if (!text) continue;
      reviews.set(c.getAttribute("data-cmtid"), { stars: head.querySelectorAll("svg.icon-rating-solid").length, meta: head.lastElementChild?.textContent.trim() ?? "", text });
    }
  };
  collect();
  // A few pages of reviews, so the complaints are in there too, not only the first page of praise.
  for (let page = 1; page < 5; page++) {
    const next = document.querySelector(".product-ratings__page-controller .shopee-icon-button--right, .shopee-page-controller .shopee-icon-button--right");
    if (!next || next.disabled) break;
    const first = document.querySelector(COMMENTS)?.getAttribute("data-cmtid");
    next.click();
    for (let i = 0; i < 10 && document.querySelector(COMMENTS)?.getAttribute("data-cmtid") === first; i++) await wait(400);
    collect();
  }

  return {
    name: String(ld.name ?? document.querySelector("h1")?.textContent ?? document.title).trim(),
    priceMin,
    priceMax,
    sold: sold ? sold.trim() : null,
    ratingCount,
    ratingScore,
    description,
    images,
    reviews: [...reviews.values()],
  };
}

// Runs in the Shopee tab for a "Người mua nói gì" video: the listing's star counts, then reviews filter by filter, low stars
// read deeper since complaints are rarer. A video's source only exists once its thumbnail is opened, so each is clicked.
async function readShopeeReviews() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const FILE = /susercontent\.com\/file\/([\w-]+?)(?:_tn)?(?:@|$)/;
  const PAGES = { 5: 3, 4: 3, 3: 4, 2: 4, 1: 5 };
  const count = (text) => {
    const m = /([\d.,]+)\s*(k|tr)?/i.exec(text ?? "");
    if (!m) return 0;
    if (!m[2]) return Number(m[1].replace(/[.,]/g, "")) || 0;
    return Math.round(Number(m[1].replace(",", ".")) * (m[2].toLowerCase() === "k" ? 1000 : 1_000_000));
  };
  const product = () =>
    [...document.querySelectorAll('script[type="application/ld+json"]')]
      .flatMap((s) => {
        try {
          const json = JSON.parse(s.textContent);
          return Array.isArray(json) ? json : json["@graph"] ?? [json];
        } catch {
          return [];
        }
      })
      .find((j) => j && /product/i.test(String(j["@type"])));
  for (let i = 0; i < 40 && !product(); i++) await wait(500);
  const ld = product() ?? {};
  const offers = Array.isArray(ld.offers) ? ld.offers[0] ?? {} : ld.offers ?? {};
  const price = Number(offers.lowPrice ?? offers.price) || null;
  const images = (Array.isArray(ld.image) ? ld.image : ld.image ? [ld.image] : [])
    .map((u) => FILE.exec(u)?.[1])
    .filter(Boolean)
    .map((id) => `https://down-vn.img.susercontent.com/file/${id}`);

  // The JSON-LD often holds just one photo, sometimes a promo banner: the gallery at the top of the page has the rest.
  for (let i = 0; i < 10 && !document.querySelector("picture img, img[src*='susercontent.com/file/']"); i++) await wait(500);
  // The main photo and its thumbnails: big enough (not colour swatches or the shop avatar), above the fold, no video covers.
  const gallery = [...document.querySelectorAll("img")]
    .filter((img) => img.width >= 60 && img.getBoundingClientRect().top + window.scrollY < 800 && !img.closest(".shopee-avatar"))
    .map((img) => FILE.exec(img.currentSrc || img.src)?.[1])
    .filter((id) => id && !id.endsWith("_cover"))
    .map((id) => `https://down-vn.img.susercontent.com/file/${id}`);
  images.push(...gallery.filter((u) => !images.includes(u)));

  const COMMENTS = ".shopee-product-comment-list > [data-cmtid]";
  const FILTER = ".product-rating-overview__filter";
  for (let i = 0; i < 60 && !document.querySelector(FILTER); i++) {
    window.scrollBy(0, window.innerHeight);
    await wait(500);
  }
  const filters = [...document.querySelectorAll(FILTER)];
  const starFilter = (n) => filters.find((f) => new RegExp(`^\\s*${n}\\s*(sao|star)`, "i").test(f.textContent));
  const stars = [5, 4, 3, 2, 1].map((n) => count(/\(([^)]+)\)/.exec(starFilter(n)?.textContent ?? "")?.[1]));

  const reviews = new Map();
  const collect = async () => {
    for (const c of document.querySelectorAll(COMMENTS)) {
      const id = c.getAttribute("data-cmtid");
      if (!id || reviews.has(id)) continue;
      const [head, content] = c.lastElementChild?.children ?? [];
      if (!head) continue;
      const photos = [...c.querySelectorAll(".rating-media-list img")]
        .map((img) => FILE.exec(img.currentSrc || img.src)?.[1])
        .filter(Boolean)
        .map((f) => `https://down-vn.img.susercontent.com/file/${f}`);
      const videos = [];
      for (const thumb of c.querySelectorAll(".rating-media-list__image-wrapper")) {
        if (!thumb.querySelector(".rating-media-list__video-cover")) continue;
        thumb.click();
        let src = null;
        for (let i = 0; i < 8 && !src; i++) {
          await wait(250);
          const video = c.querySelector("video");
          src = video?.currentSrc || video?.src || null;
        }
        if (src) videos.push(src);
        thumb.click();
        await wait(200);
      }
      // A review with no words of its own is followed directly by the shop's reply: keep that apart, never as the buyer's.
      const REPLY = /^\s*(Seller's Response|Phản hồi của người bán)\s*:?\s*/i;
      const raw = content && !content.classList.contains("rating-media-list") ? content.innerText.trim() : "";
      const replyAt = raw.search(/(^|\n)\s*(Seller's Response|Phản hồi của người bán)/i);
      const reply = [...c.querySelectorAll("div")].find((d) => REPLY.test(d.innerText) && d.children.length <= 2)?.innerText.replace(REPLY, "").trim() ?? "";
      reviews.set(id, {
        id,
        stars: head.querySelectorAll("svg.icon-rating-solid").length || 5,
        // Buyer names are never shown or quoted, so they are not kept.
        author: "",
        meta: head.lastElementChild?.textContent.trim() ?? "",
        text: replyAt < 0 ? raw : raw.slice(0, replyAt).trim(),
        sellerReply: replyAt < 0 ? reply : raw.slice(replyAt).replace(REPLY, "").trim(),
        images: [...new Set(photos)],
        videos,
      });
    }
  };

  for (const n of [5, 4, 3, 2, 1]) {
    const filter = starFilter(n);
    if (!filter || stars[5 - n] === 0) continue;
    const before = document.querySelector(COMMENTS)?.getAttribute("data-cmtid");
    filter.click();
    for (let i = 0; i < 15 && document.querySelector(COMMENTS)?.getAttribute("data-cmtid") === before; i++) await wait(300);
    await wait(500);
    await collect();
    for (let page = 1; page < PAGES[n]; page++) {
      const next = document.querySelector(".product-ratings__page-controller .shopee-icon-button--right, .shopee-page-controller .shopee-icon-button--right");
      if (!next || next.disabled) break;
      const first = document.querySelector(COMMENTS)?.getAttribute("data-cmtid");
      next.click();
      for (let i = 0; i < 15 && document.querySelector(COMMENTS)?.getAttribute("data-cmtid") === first; i++) await wait(300);
      await wait(400);
      await collect();
    }
  }

  if (!filters.length) throw new Error("Không thấy phần đánh giá trên trang Shopee (trang chưa tải xong hoặc cần đăng nhập)");
  // The listing's own options (colours…): a <section> with an <h2> label and one button per option; only options with
  // the shop's photo count, which leaves out Quantity and text-only groups such as storage.
  const SHOP_IMAGE = /^https:\/\/down-[a-z]+\.img\.susercontent\.com\/file\/[\w-]+$/;
  const variants = [...document.querySelectorAll("section")]
    .filter((sec) => sec.querySelector(":scope > h2"))
    .flatMap((sec) => [...sec.querySelectorAll("button[aria-label]")])
    .flatMap((b) => {
      const image = b.querySelector("img")?.getAttribute("src")?.replace(/_tn$/, "");
      return image && SHOP_IMAGE.test(image) ? [{ name: b.getAttribute("aria-label").trim(), image }] : [];
    });
  return {
    url: location.href.split("?")[0],
    platform: "shopee",
    name: String(ld.name ?? document.querySelector("h1")?.textContent ?? document.title).trim(),
    shop: String(offers.seller?.name ?? "").trim(),
    price,
    ratingCount: count(String(ld.aggregateRating?.ratingCount ?? "")) || stars.reduce((a, b) => a + b, 0) || null,
    score: Number(ld.aggregateRating?.ratingValue) || null,
    stars,
    images: [...new Set(images)].slice(0, 12),
    variants: variants.filter((v, i) => variants.findIndex((w) => w.name === v.name) === i),
    reviews: [...reviews.values()],
  };
}

// Runs in the Lazada tab. Lazada's markup is less stable than Shopee's: the JSON-LD gives the listing, and reviews are
// read from the review module page by page (Lazada has no per-star filter that keeps its place, so stars come from each item).
async function readLazadaReviews() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const product = () =>
    [...document.querySelectorAll('script[type="application/ld+json"]')]
      .flatMap((s) => {
        try {
          const json = JSON.parse(s.textContent);
          return Array.isArray(json) ? json : [json];
        } catch {
          return [];
        }
      })
      .find((j) => j && /product/i.test(String(j["@type"])));
  for (let i = 0; i < 40 && !product(); i++) await wait(500);
  const ld = product() ?? {};
  const offers = Array.isArray(ld.offers) ? ld.offers[0] ?? {} : ld.offers ?? {};
  const ITEMS = ".mod-reviews .item";
  for (let i = 0; i < 60 && !document.querySelector(ITEMS); i++) {
    window.scrollBy(0, window.innerHeight);
    await wait(500);
  }
  // The summary lists one row per star level, 5★ first, each ending in its count.
  const stars = [...document.querySelectorAll(".detail .percent, .review-info-right .percent")].slice(0, 5).map((e) => Number(e.textContent.replace(/\D/g, "")) || 0);
  while (stars.length < 5) stars.push(0);
  const reviews = new Map();
  const collect = () => {
    document.querySelectorAll(ITEMS).forEach((item, i) => {
      const text = item.querySelector(".content")?.innerText.trim() ?? "";
      const id = `lz-${text.slice(0, 40)}-${i}`;
      if (reviews.has(id)) return;
      const full = [...item.querySelectorAll(".container-star img, .top img.star")].filter((img) => !/(gray|empty|TB1W4hrKFXXXXcMXpXXXXXXXXXX)/i.test(img.src)).length;
      reviews.set(id, {
        id,
        stars: Math.min(5, Math.max(1, full || 5)),
        author: "",
        meta: item.querySelector(".top .title, .top span")?.textContent.trim() ?? "",
        text,
        images: [...item.querySelectorAll(".review-image__item img, .image img")].map((img) => (img.currentSrc || img.src).replace(/_\d+x\d+q\d+\.\w+$/, "")).filter((u) => u.startsWith("https://")),
        videos: [...item.querySelectorAll("video")].map((v) => v.currentSrc || v.src).filter((u) => u.startsWith("https://")),
      });
    });
  };
  collect();
  for (let page = 1; page < 8; page++) {
    const next = document.querySelector(".mod-reviews .next-pagination-item.next:not([disabled]), .mod-reviews button.next-next:not([disabled])");
    if (!next) break;
    next.click();
    await wait(1500);
    collect();
  }
  const list = [...reviews.values()];
  if (stars.every((n) => n === 0)) for (const r of list) stars[5 - r.stars]++;
  return {
    url: location.href.split("?")[0],
    platform: "lazada",
    name: String(ld.name ?? document.querySelector("h1")?.textContent ?? document.title).trim(),
    shop: String(offers.seller?.name ?? document.querySelector(".seller-name__detail-name, .seller-name a")?.textContent ?? "").trim(),
    price: Number(offers.lowPrice ?? offers.price) || null,
    ratingCount: Number(ld.aggregateRating?.ratingCount ?? ld.aggregateRating?.reviewCount) || null,
    score: Number(ld.aggregateRating?.ratingValue) || null,
    stars,
    images: (Array.isArray(ld.image) ? ld.image : ld.image ? [ld.image] : []).filter((u) => typeof u === "string").slice(0, 10),
    reviews: list,
  };
}

function reviews(link) {
  const url = link.replace(/^http:/, "https:");
  const host = new URL(url).hostname;
  const front = { active: true };
  // An error thrown inside the page comes back as no result at all.
  const checked = (result) => {
    if (!result?.reviews?.length) throw new Error("Không đọc được đánh giá nào: mở link thử xem trang có cần đăng nhập không");
    return result;
  };
  if (host === "shopee.vn") return withTab((load) => load(url, readShopeeReviews, (href) => /^https:\/\/shopee\.vn\/(product\/\d+\/\d+|.*-i\.\d+\.\d+)/.test(href)), front).then(checked);
  if (host === "www.lazada.vn" || host === "lazada.vn") return withTab((load) => load(url, readLazadaReviews, (href) => /^https:\/\/(www\.)?lazada\.vn\//.test(href)), front).then(checked);
  throw new Error("Chỉ đọc được link shopee.vn hoặc lazada.vn");
}

function shopeeInfo(url) {
  if (new URL(url).hostname !== "shopee.vn") throw new Error("Chỉ đọc được link shopee.vn");
  return withTab((load) => load(url, readShopeeInfo));
}

// Runs in the voz tab. A search redirects to /search/<id>/; with nothing found or when searching too often,
// XenForo stays on the form and shows a message instead.
function readVoz() {
  const rows = [...document.querySelectorAll("li.block-row")].flatMap((row) => {
    const link = row.querySelector(".contentRow-title a");
    const text = row.querySelector(".contentRow-snippet")?.innerText.trim();
    if (!link || !text) return [];
    return [
      {
        url: new URL(link.getAttribute("href"), location.origin).href,
        title: link.textContent.trim(),
        author: row.getAttribute("data-author") || null,
        text,
        publishedAt: row.querySelector("time[datetime]")?.getAttribute("datetime") ?? null,
      },
    ];
  });
  const notice = rows.length ? null : (document.querySelector(".blockMessage--error, .blockMessage")?.innerText.trim() ?? null);
  return { rows, notice };
}

// voz counts guest searches; a long gap keeps it from asking to wait.
const VOZ_PAUSE_MS = 10_000;
const VOZ_MAX_KEYWORDS = 10;
const NO_RESULTS = /no results|không tìm thấy|không có kết quả/i;

const voz = (keywords) =>
  withTab(async (load) => {
    const posts = [];
    for (const [i, keyword] of keywords.slice(0, VOZ_MAX_KEYWORDS).entries()) {
      if (i) await sleep(VOZ_PAUSE_MS);
      const url = `https://voz.vn/search/search?keywords=${encodeURIComponent(keyword)}&order=date`;
      const { rows, notice } = await load(url, readVoz, (href) => href.startsWith("https://voz.vn/search/"));
      // What earlier keywords found is still worth keeping when voz asks to slow down.
      if (notice && !NO_RESULTS.test(notice)) return { posts, error: `voz dừng ở "${keyword}": ${notice.slice(0, 160)}` };
      posts.push(...rows.map((row) => ({ ...row, keyword })));
    }
    return { posts, error: null };
  });

async function download(mp3) {
  if (!mp3.startsWith("https://cdn.pixabay.com/")) throw new Error("Chỉ tải file từ cdn.pixabay.com");
  const res = await fetch(mp3);
  if (!res.ok) throw new Error(`Pixabay trả ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Extension messages are JSON only, so the file crosses to the page as base64.
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { base64: btoa(binary), type: res.headers.get("content-type") ?? "audio/mpeg" };
}

const HANDLERS = {
  ping: () => ({ version: chrome.runtime.getManifest().version }),
  search: ({ keywords }) => search(keywords),
  tracks: ({ pages }) => tracks(pages),
  download: ({ mp3 }) => download(mp3),
  shopee: ({ url }) => shopee(url),
  reviews: ({ url }) => reviews(url),
  shopeeInfo: ({ url }) => shopeeInfo(url),
  voz: ({ keywords }) => voz(keywords),
};

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  const handler = HANDLERS[message?.type];
  if (!handler) return;
  Promise.resolve(handler(message.payload ?? {}))
    .then((result) => reply({ result }))
    .catch((err) => reply({ error: err instanceof Error ? err.message : String(err) }));
  return true;
});
