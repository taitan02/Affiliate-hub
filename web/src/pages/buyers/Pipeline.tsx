import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, Clapperboard, Copy, ExternalLink, Film, ImageIcon, LoaderCircle, Mic, Play, RefreshCw, Sparkles, Trash2, Wand2 } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { GROUPS, STICKERS, phraseKey, starMismatch, starSum, type BuyersWork, type Caption, type CleanListing, type EditableSpec, type MediaPick, type Preflight, type SampleRow, type StoredResearch, type SoundChoice, type VoiceChoice } from "@shared/buyers";
import type { BuyersDetail, Job, VoiceOption } from "@shared/contract";
import { api, media } from "../../api";
import { Drive } from "../../components/Drive";
import { Posts } from "../../components/Posts";
import { Steps } from "../../components/Steps";
import { AudioPlayer, Badge, Callout, copy, Disclosure, ErrorState, RadioCard, toast, useNow } from "../../components/ui";
import { extension } from "../../extension";

// The app-made "Người mua nói gì" pipeline: one component per workspace step, all reading /api/buyers/:id/work.

export const useWork = (id: string) => useQuery({ queryKey: ["buyers-work", id], queryFn: () => api.buyers.work(id) });

function Panel({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="card space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const busy = (jobs: Job[], steps: string[]) => jobs.some((j) => steps.includes(j.step) && (j.status === "queued" || j.status === "running"));

/** The latest job of each of these steps, so a failure shows with its log and a retry button. */
function JobsFor({ work, steps }: { work: BuyersWork; steps: string[] }) {
  const now = useNow(true, 60_000);
  const latest = steps.flatMap((s) => work.jobs.find((j) => j.step === s) ?? []).sort((a, b) => a.id - b.id);
  const recent = latest.filter((j) => j.status !== "done" || now - (j.finishedAt ?? 0) < 10 * 60_000);
  return recent.length ? <Steps jobs={recent} /> : null;
}

const fail = (err: Error) => toast(err.message, "error");
function useAction<T>(fn: (arg: T) => Promise<unknown>, done?: string) {
  return useMutation({ mutationFn: fn, onError: fail, onSuccess: () => done && toast(done) });
}

const Spin = ({ on, icon }: { on: boolean; icon: ReactNode }) => (on ? <LoaderCircle size={15} className="animate-spin" /> : <>{icon}</>);
const asset = (b: BuyersDetail, rel: string, bust?: unknown) => `${media(`${b.dir}/public/${rel}`)}${bust === undefined ? "" : `&v=${String(bust)}`}`;

// ───────────── J2: Nguồn ─────────────

const vnd = (n: number | null) => (n ? `${Math.round(n / 1000).toLocaleString("vi-VN")}k` : "–");
const vn = (n: number | null | undefined) => (n === null || n === undefined ? "–" : n.toLocaleString("vi-VN"));

/** What each listing itself shows: kept exactly as read, with a flag when its numbers disagree. */
function ShopNumbers({ listings, onRemove }: { listings: CleanListing[]; onRemove: (url: string) => void }) {
  return (
    <Panel title={<><Badge tone="blue">Toàn gian hàng</Badge> Số liệu gian hàng</>}>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="text-left text-xs text-fg-muted">
            <tr>
              <th className="py-1.5 pr-3">Gian</th>
              <th className="pr-3">Tổng gian ghi</th>
              <th className="pr-3">Điểm TB</th>
              {[5, 4, 3, 2, 1].map((n) => <th key={n} className="pr-3">{n}★</th>)}
              <th className="pr-3">Cộng theo sao</th>
              <th className="pr-3">Giá lúc lấy</th>
              <th className="pr-3">Lấy lúc</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {listings.map((l) => (
              <tr key={l.url}>
                <td className="py-2 pr-3">
                  <a href={l.url} target="_blank" rel="noreferrer" className="font-semibold hover:underline">{l.shop || "?"}</a> <span className="text-xs text-fg-muted">{l.platform}</span>
                </td>
                <td className="pr-3 font-mono">{vn(l.ratingCount)}</td>
                <td className="pr-3 font-mono">{l.score ?? "–"}</td>
                {l.stars.map((n, i) => <td key={i} className="pr-3 font-mono">{vn(n)}</td>)}
                <td className="pr-3 font-mono">{vn(starSum(l))}</td>
                <td className="pr-3 font-mono">{vnd(l.price)}</td>
                <td className="pr-3 text-xs">{l.readAt ? new Date(l.readAt).toLocaleString("vi-VN") : "chưa rõ"}</td>
                <td><button className="btn h-7 px-2 text-xs" aria-label="Bỏ gian này" onClick={() => onRemove(l.url)}><Trash2 size={13} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {listings.filter(starMismatch).map((l) => (
        <Callout key={l.url} kind="warning" title="CẦN XÁC MINH">
          {l.shop || l.platform}: gian ghi {vn(l.ratingCount)} đánh giá, nhưng phân bổ sao cộng lại {vn(starSum(l))} (lệch {vn(Math.abs((l.ratingCount ?? 0) - starSum(l)))}). App giữ cả hai số như đọc được lúc{" "}
          {l.readAt ? new Date(l.readAt).toLocaleString("vi-VN") : "?"} và không sửa cho khớp; video hiện cả hai.
        </Callout>
      ))}
    </Panel>
  );
}

/** The sample: collected, with the buyer's own words, read deeply; and the media, never counted as reviews. */
function SampleNumbers({ work }: { work: BuyersWork }) {
  const st = work.sample;
  const unread = (r: SampleRow) => (r.read === null ? null : r.collected - r.read);
  const row = (label: string, r: SampleRow, strong = false) => (
    <tr key={label} className={strong ? "font-semibold" : ""}>
      <td className="py-1.5 pr-3">{label}</td>
      <td className="pr-3 font-mono">{vn(r.listed)}</td>
      <td className="pr-3 font-mono">{vn(r.collected)}</td>
      <td className="pr-3 font-mono">{vn(r.withText)}</td>
      <td className="pr-3 font-mono">{r.read === null ? "chưa có dữ liệu" : vn(r.read)}</td>
      <td className="pr-3 font-mono">{vn(unread(r))}</td>
    </tr>
  );
  const m = st.media;
  return (
    <>
      <Panel title={<><Badge tone="amber">Trong mẫu</Badge> Mẫu review đã thu thập</>}>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="text-left text-xs text-fg-muted">
              <tr>
                <th className="py-1.5 pr-3">Nhóm</th>
                <th className="pr-3">Gian có</th>
                <th className="pr-3">Đã lấy</th>
                <th className="pr-3">Có nội dung người mua</th>
                <th className="pr-3">Đã đọc sâu</th>
                <th className="pr-3">Chưa xử lý</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {st.perStar.map((r) => row(`${r.star}★`, r))}
              {row(`Nhóm ${GROUPS.low.label}`, st.groups.low, true)}
              {row(`Nhóm ${GROUPS.high.label}`, st.groups.high, true)}
              {row("Tổng", st.total, true)}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-fg-muted">
          Đọc sâu review 1–3★, đọc một phần review 4–5★ để có cả hai phía: đây là mẫu có trọng tâm, không đại diện cho toàn bộ người mua. "Chưa xử lý" là review đã lấy nhưng không được đọc sâu: chỉ có nhãn, ảnh/video hoặc phản hồi của shop, hoặc vượt giới hạn đọc. {st.readAt ? `Nghiên cứu đọc lúc ${new Date(st.readAt).toLocaleString("vi-VN")}.` : "Chạy Nghiên cứu để có số đã đọc sâu."}
        </p>
      </Panel>
      <Panel title="Media người mua">
        <div className="grid gap-3 text-[13px] sm:grid-cols-3">
          <div><p className="text-xs text-fg-muted">Review có ảnh / có video</p><p className="font-mono text-base">{vn(m.reviewsWithImages)} / {vn(m.reviewsWithVideos)} review</p></div>
          <div><p className="text-xs text-fg-muted">Số ảnh / video thu được</p><p className="font-mono text-base">{vn(m.images)} ảnh / {vn(m.videos)} video</p></div>
          <div><p className="text-xs text-fg-muted">Đã chọn · đã tải về</p><p className="font-mono text-base">{vn(m.picked)} · {vn(m.downloaded.img)} ảnh, {vn(m.downloaded.clip)} clip</p></div>
        </div>
        <p className="text-xs text-fg-muted">Số ảnh/video không phải số review. Mỗi file tải về giữ mã review gốc, số sao và nội dung để ghi nguồn đúng trên video.</p>
      </Panel>
    </>
  );
}

/** How many items "Gợi ý chọn" ticks, and how many of them may come from 4–5★ reviews. */
const SUGGEST_TOTAL = 12;
const SUGGEST_HIGH = 4;

/**
 * A starting selection of buyers' media: review videos first (hook and evidence), then reviews from 1–3★ where the
 * sample is focused, and reviews that say more. One item per review, so the evidence covers many buyers.
 */
function suggestPicks(listings: CleanListing[]): MediaPick[] {
  const candidates = listings.flatMap((l) =>
    l.reviews.flatMap((r) => {
      const video = r.videos[0];
      const image = r.images[0];
      const text = r.text.trim().length;
      // A photo is evidence only with the buyer's own words; a video can open the video even without them.
      if (!video && (!image || text < 15)) return [];
      const pick: MediaPick = video ? { url: video, kind: "clip", reviewId: r.id } : { url: image!, kind: "img", reviewId: r.id };
      const score = (video ? 100 : 0) + (r.stars <= 3 ? 40 : 0) + Math.min(text, 300) / 10;
      return [{ pick, score, high: r.stars >= 4 }];
    }),
  );
  candidates.sort((a, b) => b.score - a.score);
  const out: MediaPick[] = [];
  let high = 0;
  for (const c of candidates) {
    if (out.length >= SUGGEST_TOTAL) break;
    if (c.high && high >= SUGGEST_HIGH) continue;
    if (c.high) high++;
    out.push(c.pick);
  }
  return out;
}

export function SourcesStep({ b, work }: { b: BuyersDetail; work: BuyersWork }) {
  const [reading, setReading] = useState<string | null>(null);
  const [extra, setExtra] = useState("");
  const [stars, setStars] = useState<number | null>(null);
  // Ticks stay local until the media step starts; until then the saved picks show.
  const [draftPicks, setDraftPicks] = useState<MediaPick[] | null>(null);
  const picks = draftPicks ?? work.pipeline.picks;
  const read = async (url: string) => {
    setReading(url);
    try {
      const listing = await extension.reviews(url);
      const { reviews } = await api.buyers.saveListing(b.id, listing);
      toast(`Đọc được ${reviews} review của ${listing.shop || "gian hàng"}`);
      setExtra("");
    } catch (err) {
      fail(err as Error);
    } finally {
      setReading(null);
    }
  };
  const remove = useAction((url: string) => api.buyers.removeListing(b.id, url));
  const start = useAction(async () => {
    await api.buyers.setPicks(b.id, picks);
    await api.buyers.sources(b.id);
  }, "Đã xếp hàng: tải media và nghiên cứu");
  const read_ = new Map(work.listings.map((l) => [l.url, l]));
  const links = [...new Set([...b.links, ...work.listings.map((l) => l.url)])];
  const media_ = work.listings.flatMap((l) =>
    l.reviews.flatMap((r) => [...r.videos.map((url) => ({ url, kind: "clip" as const, r, l })), ...r.images.map((url) => ({ url, kind: "img" as const, r, l }))]),
  );
  const shown = media_.filter((m) => stars === null || m.r.stars === stars);
  const picked = new Set(picks.map((p) => p.url));
  const toggle = (m: (typeof media_)[number]) =>
    setDraftPicks(picked.has(m.url) ? picks.filter((p) => p.url !== m.url) : [...picks, { url: m.url, kind: m.kind, reviewId: m.r.id }]);
  const running = busy(work.jobs, ["buyers-media", "buyers-research"]);

  return (
    <div className="space-y-5">
      <Panel title="Link gian hàng">
        <ul className="space-y-2">
          {links.map((url) => {
            const l = read_.get(url);
            return (
              <li key={url} className="flex flex-wrap items-center gap-2 text-[13px]">
                <a href={url} target="_blank" rel="noreferrer" className="flex min-w-0 flex-1 items-center gap-1.5 break-all text-brand-600 hover:underline dark:text-brand-300">
                  <ExternalLink size={13} className="shrink-0" /> {url}
                </a>
                {l && <Badge tone="emerald">{l.reviews.length} review</Badge>}
                <button className="btn h-8 px-2.5 text-xs" disabled={reading !== null} onClick={() => void read(url)}>
                  <Spin on={reading === url} icon={<RefreshCw size={13} />} /> {l ? "Đọc lại" : "Đọc review"}
                </button>
              </li>
            );
          })}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (extra.trim()) void read(extra.trim());
          }}
        >
          <input className="input" placeholder="Thêm link gian khác (shopee.vn hoặc lazada.vn)" value={extra} onChange={(e) => setExtra(e.target.value)} />
          <button className="btn shrink-0" disabled={!extra.trim() || reading !== null}>Đọc</button>
        </form>
        <p className="text-xs text-fg-muted">Extension mở trang trong Chrome, bấm từng mức sao và mở từng video review: mỗi gian mất vài phút. Cần extension TECH AFF bản 0.8 trở lên.</p>
      </Panel>

      {work.listings.length > 0 && <ShopNumbers listings={work.listings} onRemove={(url) => remove.mutate(url)} />}
      {work.listings.length > 0 && <SampleNumbers work={work} />}

      {media_.length > 0 && (
        <Panel
          title={`Ảnh và video người mua · đã chọn ${picks.length}`}
          aside={
            <div className="flex flex-wrap gap-1">
              <button
                className="chip"
                title={`Tick sẵn ${SUGGEST_TOTAL} mục: video review trước, rồi review 1–3★ và review viết dài; mỗi review một mục. Thay cho lựa chọn hiện tại, vẫn sửa được.`}
                onClick={() => {
                  const next = suggestPicks(work.listings);
                  setDraftPicks(next);
                  toast(`Đã gợi ý ${next.length} mục (${next.filter((p) => p.kind === "clip").length} video): xem lại rồi bấm Tải media`);
                }}
              >
                <Wand2 size={13} /> Gợi ý chọn
              </button>
              {picks.length > 0 && (
                <button className="chip" onClick={() => setDraftPicks([])}>
                  Bỏ chọn hết
                </button>
              )}
              {[null, 5, 4, 3, 2, 1].map((n) => (
                <button key={String(n)} className={`chip ${stars === n ? "ring-2 ring-brand-400" : ""}`} onClick={() => setStars(n)}>
                  {n === null ? "Tất cả" : `${n}★`} ({media_.filter((m) => n === null || m.r.stars === n).length})
                </button>
              ))}
            </div>
          }
        >
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
            {shown.map((m) => (
              <button
                key={m.url}
                onClick={() => toggle(m)}
                title={`${m.r.stars}★ · review ${m.r.id}${m.r.date ? ` · ${m.r.date}` : ""}\n${m.r.text || "(không có nội dung người mua)"}`}
                className={`relative aspect-square overflow-hidden rounded-lg border-2 bg-surface-2 ${picked.has(m.url) ? "border-brand-500" : "border-transparent"}`}
              >
                {m.kind === "img" ? (
                  <img src={`${m.url}@resize_w320_nl.webp`} alt="" loading="lazy" className="size-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  <video src={m.url} muted preload="metadata" className="size-full object-cover" onMouseEnter={(e) => void e.currentTarget.play().catch(() => undefined)} onMouseLeave={(e) => e.currentTarget.pause()} />
                )}
                <span className="absolute top-1 left-1 rounded bg-black/60 px-1 text-[10px] font-semibold text-white">{m.r.stars}★{m.kind === "clip" && " · video"}</span>
                {picked.has(m.url) && <Check size={18} strokeWidth={3} className="absolute top-1 right-1 rounded-full bg-brand-500 p-0.5 text-white" />}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn btn-primary" disabled={start.isPending || running} onClick={() => start.mutate(undefined)}>
              <Spin on={start.isPending || running} icon={<Sparkles size={15} />} /> Tải media đã chọn và nghiên cứu
            </button>
            <span className="text-xs text-fg-muted">Ảnh shop được tải và tách nền tự động. Chọn vài video review để làm hook.</span>
          </div>
        </Panel>
      )}
      {media_.length === 0 && work.listings.length > 0 && (
        <button className="btn btn-primary" disabled={start.isPending || running} onClick={() => start.mutate(undefined)}>
          <Spin on={start.isPending || running} icon={<Sparkles size={15} />} /> Nghiên cứu (không có ảnh review)
        </button>
      )}
      <JobsFor work={work} steps={["buyers-media", "buyers-research"]} />
    </div>
  );
}

// ───────────── J3: Nghiên cứu (cổng 1) ─────────────

const KIND = { praise: { label: "Khen", tone: "emerald" }, complaint: { label: "Chê", tone: "rose" }, mixed: { label: "Trái chiều", tone: "amber" } } as const;

export function ResearchStep({ b, work }: { b: BuyersDetail; work: BuyersWork }) {
  const r: StoredResearch | null = work.research;
  const [hook, setHook] = useState(work.pipeline.hook ?? 0);
  const [note, setNote] = useState("");
  const [scriptNote, setScriptNote] = useState("");
  const again = useAction(() => api.buyers.research(b.id, note), "Đã xếp hàng nghiên cứu lại");
  const write = useAction(() => api.buyers.script(b.id, hook, scriptNote), "Đã duyệt. Claude đang viết kịch bản");
  const reviews = useMemo(() => new Map(work.listings.flatMap((l) => l.reviews.map((x) => [x.id, x]))), [work.listings]);
  const running = busy(work.jobs, ["buyers-research", "buyers-media"]);
  if (!r)
    return (
      <div className="space-y-4">
        <Panel title="Nghiên cứu"><p className="text-[13px] text-fg-muted">{running ? "Claude đang đọc review…" : "Chưa có. Đọc review và bấm Nghiên cứu ở bước Nguồn."}</p></Panel>
        <JobsFor work={work} steps={["buyers-media", "buyers-research"]} />
      </div>
    );
  return (
    <div className="space-y-5">
      <JobsFor work={work} steps={["buyers-media", "buyers-research"]} />
      <Panel title={r.title}>
        <p className="text-[13px] leading-6">{r.summary}</p>
        <ul className="space-y-3">
          {r.themes.map((t, i) => (
            <li key={i} className="rounded-xl border border-line p-4">
              <p className="mb-1 flex flex-wrap items-center gap-2 text-[13px] font-semibold">
                <Badge tone={KIND[t.kind].tone}>{KIND[t.kind].label}</Badge> {t.title}
                {t.facts ? (
                  <span className="font-mono text-xs font-normal text-fg-muted">
                    trong mẫu: {t.facts.low.count}/{t.facts.low.total} review 1–3★ · {t.facts.high.count}/{t.facts.high.total} review 4–5★
                  </span>
                ) : (
                  <span className="font-mono text-xs text-fg-muted">{t.count}/{t.total} review</span>
                )}
                {t.category && <span className="text-xs font-normal text-fg-muted">{t.category}</span>}
              </p>
              <p className="text-[13px] text-fg-2">{t.detail}</p>
              {t.why && <p className="mt-1 text-[13px]"><span className="font-semibold">Vì sao quan tâm:</span> {t.why}</p>}
              {t.quotes.map((q) => (
                <blockquote key={q.reviewId + q.text} className="mt-2 border-l-2 border-line pl-3 text-[13px] italic" title={reviews.get(q.reviewId)?.text}>
                  "{q.text}" <span className="font-mono text-[11px] text-fg-muted not-italic">{reviews.get(q.reviewId)?.stars ?? "?"}★ #{q.reviewId}</span>
                </blockquote>
              ))}
            </li>
          ))}
        </ul>
        {r.verify?.length > 0 && (
          <Callout kind="warning" title="Cần xác minh">
            <ul className="list-disc pl-5">{r.verify.map((v) => <li key={v}>{v}</li>)}</ul>
          </Callout>
        )}
        {r.sample && <p className="text-xs text-fg-muted">Mẫu đã đọc: {r.sample}</p>}
        {r.shopIssues.length > 0 && (
          <Callout kind="info" title="Lỗi shop / giao hàng (không tính cho sản phẩm)">
            <ul className="list-disc pl-5">{r.shopIssues.map((s, i) => <li key={i}>{s.title} ({s.shop}, {s.count})</li>)}</ul>
          </Callout>
        )}
        <div className="grid gap-3 sm:grid-cols-2 text-[13px]">
          <div><p className="mb-1 font-semibold">Hợp với</p><ul className="list-disc pl-5">{r.who.fits.map((w) => <li key={w}>{w}</li>)}</ul></div>
          <div><p className="mb-1 font-semibold">Không hợp với</p><ul className="list-disc pl-5">{r.who.notFor.map((w) => <li key={w}>{w}</li>)}</ul></div>
        </div>
        {r.value && <p className="text-[13px]"><span className="font-semibold">Đáng tiền:</span> {r.value}</p>}
      </Panel>

      <Panel title="Cổng duyệt 1: chọn hướng hook">
        <div role="radiogroup" className="grid gap-3">
          {r.hooks.map((h, i) => (
            <RadioCard key={i} selected={hook === i} onSelect={() => setHook(i)}>
              <p className="text-[13px] font-semibold">{h.angle}</p>
              <p className="text-[13px]">"{h.line}"</p>
              <p className="text-xs text-fg-muted">{h.why}</p>
            </RadioCard>
          ))}
        </div>
        <textarea className="input min-h-18 resize-y leading-5" placeholder="Ghi chú cho kịch bản (không bắt buộc): nhấn mạnh gì, bỏ gì" value={scriptNote} onChange={(e) => setScriptNote(e.target.value)} />
        <button className="btn btn-primary" disabled={write.isPending || busy(work.jobs, ["buyers-script"])} onClick={() => write.mutate(undefined)}>
          <Spin on={write.isPending} icon={<Check size={15} />} /> Duyệt và viết kịch bản
        </button>
        <Disclosure label="Chưa ổn? Nghiên cứu lại theo góp ý">
          <textarea className="input min-h-18 resize-y leading-5" placeholder="VD: tách riêng chủ đề nóng máy khi chơi game; bỏ chủ đề hộp" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn mt-2" disabled={!note.trim() || again.isPending || running} onClick={() => again.mutate(undefined)}>
            <RefreshCw size={14} /> Nghiên cứu lại
          </button>
        </Disclosure>
      </Panel>
    </div>
  );
}

// ───────────── J3: Kịch bản (cổng 2) ─────────────

const ASSET_RE = /^(img|clip)\/[^/]+\.[a-z0-9]+$/;
const assetsIn = (v: unknown): string[] =>
  typeof v === "string" ? (ASSET_RE.test(v) ? [v] : []) : Array.isArray(v) ? v.flatMap(assetsIn) : v && typeof v === "object" ? Object.values(v).flatMap(assetsIn) : [];

function Thumb({ b, file }: { b: BuyersDetail; file: string }) {
  return file.startsWith("clip/") ? (
    <video src={asset(b, file)} muted preload="metadata" className="h-20 w-14 rounded-md bg-surface-2 object-cover" title={file} />
  ) : (
    <img src={asset(b, file)} alt={file} title={file} className="h-20 w-14 rounded-md bg-surface-2 object-contain" />
  );
}

function VoicePicker({ value, onChange }: { value: VoiceChoice | null; onChange: (v: VoiceChoice) => void }) {
  const voices = useQuery({ queryKey: ["voices"], queryFn: api.voices });
  const key = (v: Pick<VoiceOption, "provider" | "name">) => `${v.provider}:${v.name}`;
  return (
    <select
      className="input w-auto"
      aria-label="Giọng đọc"
      value={value ? key(value) : ""}
      onChange={(e) => {
        const v = voices.data?.find((o) => key(o) === e.target.value);
        if (v) onChange({ provider: v.provider, name: v.name, ...(v.rate ? { rate: v.rate } : {}) });
      }}
    >
      {!value && <option value="">Hưng Thịnh (mặc định)</option>}
      {voices.data?.map((v) => <option key={key(v)} value={key(v)}>{v.label}</option>)}
    </select>
  );
}

export function ScriptStep({ b, work }: { b: BuyersDetail; work: BuyersWork }) {
  // Edits live in `draft` until saved; with none, the page follows buyers.json as jobs change it.
  const [draft, setDraft] = useState<EditableSpec | null>(null);
  const [notes, setNotes] = useState("");
  const [voice, setVoice] = useState<VoiceChoice | null>(work.pipeline.voice);
  const [json, setJson] = useState<Record<string, string>>({});
  const spec = draft ?? work.spec;
  const dirty = draft !== null || Object.keys(json).length > 0;
  const reset = () => {
    setDraft(null);
    setJson({});
  };
  const save = useAction(async () => {
    const next = structuredClone(spec!);
    for (const [id, text] of Object.entries(json)) {
      const scene = next.scenes.find((s) => s.id === id);
      if (scene) scene.data = JSON.parse(text) as Record<string, unknown>;
    }
    await api.buyers.saveSpec(b.id, next);
    reset();
  }, "Đã lưu kịch bản");
  const revise = useAction(() => api.buyers.revise(b.id, notes), "Claude đang sửa theo góp ý");
  const approve = useAction(() => api.buyers.voice(b.id, voice ?? undefined), "Đã duyệt. Đang sinh giọng");
  const running = busy(work.jobs, ["buyers-script", "buyers-revise"]);
  const hook = work.research?.hooks[work.pipeline.hook ?? 0];

  if (!spec)
    return (
      <div className="space-y-4">
        <Panel title="Kịch bản"><p className="text-[13px] text-fg-muted">{running ? "Claude đang viết kịch bản…" : "Chưa có. Duyệt nghiên cứu để Claude viết."}</p></Panel>
        <JobsFor work={work} steps={["buyers-script"]} />
      </div>
    );
  const edit = (change: (s: EditableSpec) => void) => {
    const next = structuredClone(spec);
    change(next);
    setDraft(next);
  };
  const total = spec.scenes.reduce((sum, s) => sum + s.phrases.reduce((n, p) => n + p.say.split(/\s+/).length, 0), 0);

  return (
    <div className="space-y-5">
      <JobsFor work={work} steps={["buyers-script", "buyers-revise"]} />
      <Panel
        title={`Kịch bản · ${spec.scenes.length} cảnh · ~${Math.round(total / 3.6)}s lời`}
        aside={hook && <Link to="../research" relative="path" className="chip">Hook: {hook.angle}</Link>}
      >
        <ol className="space-y-4">
          {spec.scenes.map((scene, si) => {
            const files = [...new Set(assetsIn(scene.data))];
            return (
              <li key={scene.id} className="rounded-xl border border-line p-4">
                <p className="mb-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span className="font-mono">{String(si + 1).padStart(2, "0")}</span>
                  <Badge tone="slate">{scene.kind}</Badge>
                  <span className="font-mono">{scene.id}</span>
                  {scene.chapter && <span className="font-normal text-fg-muted">{scene.chapter}</span>}
                </p>
                <div className="space-y-2">
                  {scene.phrases.map((p, pi) => (
                    <div key={pi} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.6fr)_5rem]">
                      <input className="input" aria-label={`Lời đọc cảnh ${scene.id} cụm ${pi + 1}`} value={p.say} onChange={(e) => edit((s) => void (s.scenes[si]!.phrases[pi]!.say = e.target.value))} />
                      <input
                        className="input text-xs"
                        aria-label="Chữ hiển thị"
                        placeholder="chữ hiện (nếu khác)"
                        value={p.show ?? ""}
                        onChange={(e) => edit((s) => {
                          const ph = s.scenes[si]!.phrases[pi]!;
                          if (e.target.value) ph.show = e.target.value;
                          else delete ph.show;
                        })}
                      />
                      <input
                        className="input font-mono"
                        type="number"
                        step="0.05"
                        min="0"
                        aria-label="Nghỉ sau cụm (giây)"
                        title="Nghỉ sau cụm (giây)"
                        value={p.pause ?? 0.3}
                        onChange={(e) => edit((s) => void (s.scenes[si]!.phrases[pi]!.pause = Number(e.target.value)))}
                      />
                    </div>
                  ))}
                </div>
                {files.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{files.map((f) => <Thumb key={f} b={b} file={f} />)}</div>}
                <div className="mt-3">
                  <Disclosure label="Câu trích, hình và hiệu ứng (JSON)">
                    <textarea
                      className="input min-h-40 resize-y font-mono text-xs leading-5"
                      aria-label={`Dữ liệu cảnh ${scene.id}`}
                      value={json[scene.id] ?? JSON.stringify(scene.data, null, 2)}
                      onChange={(e) => setJson((j) => ({ ...j, [scene.id]: e.target.value }))}
                    />
                  </Disclosure>
                </div>
              </li>
            );
          })}
        </ol>
        {work.pipeline.assets.length > 0 && (
          <Disclosure label={`File có sẵn để thay hình (${work.pipeline.assets.length})`}>
            <ul className="grid gap-2 sm:grid-cols-2">
              {work.pipeline.assets.map((a) => (
                <li key={a.file} className="flex items-center gap-2 text-xs">
                  {a.kind !== "clip" ? <ImageIcon size={13} /> : <Film size={13} />}
                  <button className="font-mono hover:underline" onClick={() => void copy(a.file, "đường dẫn")}>{a.file}</button>
                  <span className="truncate text-fg-muted">{a.note}</span>
                </li>
              ))}
            </ul>
          </Disclosure>
        )}
        <div className="flex flex-wrap gap-2">
          <button className="btn" disabled={!dirty || save.isPending} onClick={() => save.mutate(undefined)}>
            <Spin on={save.isPending} icon={<Check size={15} />} /> Lưu thay đổi
          </button>
          {dirty && <button className="btn" onClick={reset}>Bỏ thay đổi</button>}
        </div>
      </Panel>

      {work.scriptNotes && (
        <Panel title="Claude tự soát">
          <pre className="max-h-[60vh] overflow-auto rounded-xl bg-surface-2 p-4 font-sans text-[13px] leading-6 whitespace-pre-wrap">{work.scriptNotes}</pre>
        </Panel>
      )}

      <Panel title="Sửa bằng Claude">
        <textarea className="input min-h-18 resize-y leading-5" placeholder="VD: cảnh pin nói rõ số người khen; đổi câu trích cảnh nóng máy sang review 2 sao" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <button className="btn" disabled={!notes.trim() || revise.isPending || running || dirty} title={dirty ? "Lưu thay đổi trước" : undefined} onClick={() => revise.mutate(undefined)}>
          <Wand2 size={14} /> Sửa theo góp ý
        </button>
      </Panel>

      <Panel title="Cổng duyệt 2: chốt kịch bản">
        <div className="flex flex-wrap items-center gap-3">
          <VoicePicker value={voice} onChange={setVoice} />
          <button className="btn btn-primary" disabled={dirty || approve.isPending || running} title={dirty ? "Lưu thay đổi trước" : undefined} onClick={() => approve.mutate(undefined)}>
            <Spin on={approve.isPending} icon={<Mic size={15} />} /> Duyệt và sinh giọng
          </button>
        </div>
      </Panel>
    </div>
  );
}

// ───────────── J4: Giọng ─────────────

function Takes({ b, work, k }: { b: BuyersDetail; work: BuyersWork; k: string }) {
  const p = work.pipeline.phrases[k]!;
  const heard = useQuery({ queryKey: ["buyers-takes", b.id, k, p.takes.length], queryFn: () => api.buyers.takes(b.id, k) });
  const pick = useAction((take: number) => api.buyers.take(b.id, k, take));
  return (
    <ul className="space-y-1.5">
      {p.takes.map((file, i) => (
        <li key={file} className="flex flex-wrap items-center gap-2 text-xs">
          <span className="w-12 font-mono">Bản {i + 1}</span>
          <audio controls preload="none" src={media(file)} className="h-8 max-w-56" />
          <span className="min-w-0 flex-1 truncate text-fg-muted" title={heard.data?.[file] ?? (i === 0 ? (p.heard ?? "") : "")}>
            {heard.data?.[file] ?? (i === p.take ? p.heard : null) ?? ""}
          </span>
          {i === p.take ? <Badge tone="emerald">Đang dùng</Badge> : <button className="btn h-7 px-2.5 text-xs" onClick={() => pick.mutate(i)}>Dùng bản này</button>}
        </li>
      ))}
    </ul>
  );
}

export function VoiceStep({ b, work }: { b: BuyersDetail; work: BuyersWork }) {
  const [voice, setVoice] = useState<VoiceChoice | null>(work.pipeline.voice);
  const redo = useAction(() => api.buyers.voice(b.id, voice ?? undefined), "Đang đọc lại");
  const reread = useAction((key: string) => api.buyers.reread(b.id, key, 3), "Đang đọc thêm 3 bản");
  const spec = work.spec;
  const running = busy(work.jobs, ["buyers-voice", "buyers-reread", "buyers-assemble"]);
  const flagged = Object.values(work.pipeline.phrases).filter((p) => p.flag).length;
  const voiced = spec?.scenes.every((s) => work.pipeline.phrases[phraseKey(s.id, 0)]);

  return (
    <div className="space-y-5">
      <JobsFor work={work} steps={["buyers-voice", "buyers-reread", "buyers-assemble"]} />
      <Panel
        title={`Giọng${flagged ? ` · ${flagged} cụm cần nghe lại` : ""}`}
        aside={
          <div className="flex flex-wrap items-center gap-2">
            <VoicePicker value={voice} onChange={setVoice} />
            <button className="btn" disabled={running || redo.isPending} onClick={() => redo.mutate(undefined)}>
              <Spin on={running} icon={<RefreshCw size={14} />} /> Đọc lại các cụm đã đổi
            </button>
          </div>
        }
      >
        {!spec || !voiced ? (
          <p className="text-[13px] text-fg-muted">{running ? "Đang sinh giọng…" : "Chưa có giọng. Duyệt kịch bản ở bước trước."}</p>
        ) : (
          <ol className="space-y-4">
            {spec.scenes.map((s) => (
              <li key={s.id} className="rounded-xl border border-line p-4">
                <div className="mb-3 flex items-center gap-3">
                  <span className="w-28 shrink-0 truncate font-mono text-xs font-semibold">{s.id} · {s.voiceSec?.toFixed(1)}s</span>
                  <div className="min-w-0 flex-1"><AudioPlayer src={asset(b, `voice/${s.id}.wav`, s.voiceSec)} label={`Giọng cảnh ${s.id}`} /></div>
                </div>
                <ul className="space-y-2">
                  {s.phrases.map((p, i) => {
                    const key = phraseKey(s.id, i);
                    const v = work.pipeline.phrases[key];
                    return (
                      <li key={key} className="rounded-lg bg-surface-2 p-2.5">
                        <div className="flex flex-wrap items-center gap-2 text-[13px]">
                          <span className="min-w-0 flex-1">{p.say}</span>
                          {v?.flag && <Badge tone="amber"><AlertTriangle size={11} /> {v.flag}</Badge>}
                          <button className="btn h-7 px-2.5 text-xs" disabled={running} onClick={() => reread.mutate(key)}>
                            <RefreshCw size={12} /> Đọc lại ×3
                          </button>
                        </div>
                        {v?.heard && v.flag && <p className="mt-1 text-xs text-fg-muted">Whisper nghe: "{v.heard}"</p>}
                        {v && v.takes.length > 1 && (
                          <div className="mt-2"><Disclosure label={`${v.takes.length} bản để chọn`}><Takes b={b} work={work} k={key} /></Disclosure></div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ol>
        )}
        {voiced && <Link to="../sound" relative="path" className="btn btn-primary w-fit">Sang Âm thanh</Link>}
      </Panel>
    </div>
  );
}

// ───────────── J5: Âm thanh ─────────────

const NONE = "";

export function SoundStep({ b, work }: { b: BuyersDetail; work: BuyersWork }) {
  const tracks = useQuery({ queryKey: ["tracks"], queryFn: api.tracks });
  const [sound, setSound] = useState<SoundChoice>(work.pipeline.sound ?? { track: null, from: 0, sticker: "😳" });
  const preview = useAction(() => api.buyers.preview(b.id, sound));
  const apply = useAction(async () => {
    await api.buyers.sound(b.id, sound);
    await api.buyers.draft(b.id);
  }, "Đã xếp hàng: nhạc, SFX, sticker rồi render nháp");
  const running = busy(work.jobs, ["buyers-preview", "buyers-sound"]);
  const track = tracks.data?.find((t) => t.file === sound.track);
  const hits = work.spec?.scenes.flatMap((s) => (s.sfx ?? []).map((x) => `${s.id}: ${x.file.replace(/^sfx\/|\.wav$/g, "")} ×${x.at.length}`)) ?? [];

  return (
    <div className="space-y-5">
      <JobsFor work={work} steps={["buyers-preview", "buyers-sound"]} />
      <Panel title="Nhạc nền">
        <select className="input" aria-label="Bài nhạc" value={sound.track ?? NONE} onChange={(e) => setSound({ ...sound, track: e.target.value === NONE ? null : e.target.value, from: 0 })}>
          <option value={NONE}>Không dùng nhạc nền</option>
          {tracks.data?.map((t) => <option key={t.file} value={t.file}>{t.title}</option>)}
        </select>
        {track && (
          <>
            <AudioPlayer src={media(track.file)} label={`Nghe ${track.title}`} />
            <label className="flex flex-wrap items-center gap-3 text-[13px]">
              Bắt đầu nhạc từ giây
              <input className="input h-9.5 w-24 py-0 font-mono" type="number" min="0" step="0.5" value={sound.from} onChange={(e) => setSound({ ...sound, from: Number(e.target.value) })} />
              <span className="text-xs text-fg-muted">Nghe bài ở trên, chọn chỗ vào hay nhất cho hook.</span>
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <button className="btn" disabled={running || preview.isPending} onClick={() => preview.mutate(undefined)}>
                <Spin on={busy(work.jobs, ["buyers-preview"])} icon={<Play size={14} />} /> Nghe thử ghép với hook
              </button>
              {work.pipeline.preview && <div className="min-w-60 flex-1"><AudioPlayer key={work.pipeline.preview} src={media(work.pipeline.preview)} label="Hook + nhạc" /></div>}
            </div>
          </>
        )}
      </Panel>

      <Panel title="Sticker phản ứng ở hook">
        <div className="flex flex-wrap gap-2">
          {[null, ...Object.keys(STICKERS)].map((e) => (
            <button key={String(e)} className={`chip text-lg ${sound.sticker === e ? "ring-2 ring-brand-400" : ""}`} onClick={() => setSound({ ...sound, sticker: e })}>
              {e ?? <span className="text-xs">Không</span>}
            </button>
          ))}
        </div>
        <p className="text-xs text-fg-muted">Một sticker lúc hook lật ra. SFX (whoosh, swish, click, impact) tự đặt theo sự kiện của từng cảnh.</p>
        {hits.length > 0 && <p className="text-xs text-fg-muted">Đã đặt: {hits.join(" · ")}</p>}
      </Panel>

      <button className="btn btn-primary" disabled={apply.isPending || running} onClick={() => apply.mutate(undefined)}>
        <Spin on={apply.isPending} icon={<Clapperboard size={15} />} /> Áp dụng và render nháp
      </button>
    </div>
  );
}

// ───────────── J6: Bản ─────────────

/** The app's checks before a draft: where numbers come from, quotes, media, what fits on screen, timing, length. */
function PreflightPanel({ b, result }: { b: BuyersDetail; result: Preflight | null }) {
  const check = useAction(() => api.buyers.preflight(b.id));
  const errors = result?.items.filter((i) => i.level === "error") ?? [];
  const warns = result?.items.filter((i) => i.level === "warn") ?? [];
  return (
    <Panel
      title={result ? `Kiểm tra trước render · ${errors.length} lỗi · ${warns.length} cần xem lại · lời đọc ${Math.round(result.voiceSec)}s` : "Kiểm tra trước render"}
      aside={
        <button className="btn h-8 px-2.5 text-xs" disabled={check.isPending} onClick={() => check.mutate(undefined)}>
          <Spin on={check.isPending} icon={<RefreshCw size={13} />} /> Kiểm tra lại
        </button>
      }
    >
      {!result && <p className="text-[13px] text-fg-muted">App tự kiểm tra mỗi lần render nháp; bấm Kiểm tra lại để xem ngay.</p>}
      {result && result.items.length === 0 && <p className="text-[13px] text-emerald-600">Không thấy lỗi nào.</p>}
      {result && result.items.length > 0 && (
        <ul className="space-y-1.5 text-[13px]">
          {[...errors, ...warns].map((i, k) => (
            <li key={k} className="flex gap-2">
              <Badge tone={i.level === "error" ? "rose" : "amber"}>{i.level === "error" ? "Lỗi" : "Xem lại"}</Badge>
              <span>
                <span className="font-semibold">{i.area}</span>
                {i.scene && <span className="font-mono text-xs text-fg-muted"> · {i.scene}</span>}: {i.message}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-fg-muted">Kiểm tra số toàn gian và số trong mẫu, mẫu số, câu suy rộng, trích dẫn nguyên văn, media đúng review, độ dài chữ, thời gian mỗi beat và tổng lời đọc. Bố cục và hiệu ứng trên hình do QC của Claude xem trên bản nháp.</p>
    </Panel>
  );
}

export function VersionsStep({ b, work }: { b: BuyersDetail; work: BuyersWork }) {
  const draft = useAction(() => api.buyers.draft(b.id), "Đang render nháp");
  const render = useAction(() => api.buyers.render(b.id), "Đang render bản đăng");
  const steps = ["buyers-revise", "buyers-voice", "buyers-sound", "buyers-draft", "buyers-qc", "buyers-render"];
  const running = busy(work.jobs, steps);
  return (
    <div className="space-y-5">
      <JobsFor work={work} steps={steps} />
      <PreflightPanel b={b} result={work.pipeline.preflight} />
      <div className="flex flex-wrap gap-2">
        <button className="btn" disabled={running || draft.isPending} onClick={() => draft.mutate(undefined)}>
          <Spin on={busy(work.jobs, ["buyers-draft"])} icon={<Clapperboard size={15} />} /> Render nháp
        </button>
        <button className="btn btn-primary" disabled={running || render.isPending || !work.rounds.length} onClick={() => render.mutate(undefined)}>
          <Spin on={busy(work.jobs, ["buyers-render"])} icon={<Film size={15} />} /> Render bản đăng
        </button>
      </div>
      {work.rounds.length === 0 && <Panel title="Bản"><p className="text-[13px] text-fg-muted">Chưa có bản nào. Áp dụng âm thanh để render nháp.</p></Panel>}
      {work.rounds.map((r, i) => (
        <Round key={r.n} b={b} work={work} r={r} latest={i === 0} running={running} />
      ))}
    </div>
  );
}

function Round({ b, work, r, latest, running }: { b: BuyersDetail; work: BuyersWork; r: BuyersWork["rounds"][number]; latest: boolean; running: boolean }) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const send = useAction(() => api.buyers.feedback(b.id, r.n, notes), "Claude đang sửa, rồi đọc lại giọng và render bản sau");
  const video = r.video ?? r.draft;
  const fromQc = () => {
    const next: Record<string, string> = { ...notes };
    for (const i of r.qc?.issues ?? []) {
      const id = work.spec?.scenes.some((s) => s.id === i.scene) ? i.scene : "toàn video";
      next[id] = [next[id], `${i.problem} → ${i.fix}`].filter(Boolean).join("\n");
    }
    setNotes(next);
  };
  return (
    <section className="card grid gap-6 p-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      {video ? (
        <video controls preload="metadata" src={media(video)} className="aspect-[9/16] w-full max-w-[220px] rounded-xl bg-slate-900 object-cover shadow-card" />
      ) : (
        <div className="flex aspect-[9/16] w-full max-w-[220px] items-center justify-center rounded-xl bg-slate-900 text-slate-400"><Clapperboard size={26} /></div>
      )}
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-bold">Bản {r.n}</h2>
          {latest && <Badge tone="emerald">Mới nhất</Badge>}
          <Badge tone={r.video ? "blue" : "slate"}>{r.video ? "Bản đăng" : "Nháp ½"}</Badge>
          {r.qc && <Badge tone={r.qc.score >= 8 ? "emerald" : "amber"}>QC {r.qc.score}/10</Badge>}
          {r.loudness && <span className="font-mono text-xs text-fg-muted">{r.loudness}</span>}
        </div>
        {r.storyboard && (
          <div className="space-y-2">
            <a href={media(r.storyboard)} target="_blank" rel="noreferrer" className="block">
              <img src={media(r.storyboard)} alt="Storyboard: mỗi beat một khung" className="max-h-[420px] rounded-lg border border-line" />
            </a>
            {r.storyboardNotes && (
              <Disclosure label="Ghi chú chuyển động và graphic theo cảnh">
                <pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed">{r.storyboardNotes.replace(/^# Storyboard\n\n/, "").replace(/\*\*/g, "")}</pre>
              </Disclosure>
            )}
          </div>
        )}
        {r.sheets.length > 0 && (
          <div className="flex gap-2 overflow-x-auto">
            {r.sheets.map((s) => (
              <a key={s} href={media(s)} target="_blank" rel="noreferrer" className="shrink-0">
                <img src={media(s)} alt="Contact sheet" className="h-48 rounded-lg border border-line" />
              </a>
            ))}
          </div>
        )}
        {r.qc && (
          <div className="text-[13px]">
            <p>{r.qc.summary}</p>
            <ul className="mt-1 list-disc pl-5">{r.qc.issues.map((i, k) => <li key={k}><span className="font-mono text-xs">{i.scene}</span>: {i.problem} → <span className="text-fg-2">{i.fix}</span></li>)}</ul>
          </div>
        )}
        {r.feedback && <p className="text-xs whitespace-pre-wrap text-fg-muted">Góp ý đã gửi: {r.feedback}</p>}
        {latest && work.spec && (
          <Disclosure label="Góp ý theo cảnh để ra bản sau">
            <div className="space-y-2">
              {r.qc?.issues.length ? <button className="btn h-7 px-2.5 text-xs" onClick={fromQc}>Điền từ QC</button> : null}
              {[...work.spec.scenes.map((s) => s.id), "toàn video"].map((id) => (
                <label key={id} className="grid gap-1 text-xs sm:grid-cols-[8rem_minmax(0,1fr)] sm:items-start">
                  <span className="pt-2 font-mono">{id}</span>
                  <textarea className="input min-h-10 resize-y text-[13px] leading-5" value={notes[id] ?? ""} onChange={(e) => setNotes({ ...notes, [id]: e.target.value })} />
                </label>
              ))}
              <button className="btn btn-primary" disabled={running || send.isPending || !Object.values(notes).some((t) => t.trim())} onClick={() => send.mutate(undefined)}>
                <Wand2 size={15} /> Sửa và ra bản sau
              </button>
            </div>
          </Disclosure>
        )}
      </div>
    </section>
  );
}

// ───────────── J6: Đăng ─────────────

export function PublishStep({ b, work }: { b: BuyersDetail; work: BuyersWork }) {
  const product = useQuery({ queryKey: ["product", b.id], queryFn: () => api.product(b.id) });
  const [edited, setCaption] = useState<Caption | null>(null);
  const caption = edited ?? work.pipeline.caption;
  const write = useAction(() => api.buyers.caption(b.id), "Claude đang soạn caption");
  const save = useAction(async () => {
    await api.buyers.saveCaption(b.id, caption!);
    setCaption(null);
  }, "Đã lưu caption");
  const full = caption ? `${caption.caption}\n\n${caption.hashtags.map((h) => `#${h}`).join(" ")}` : "";
  const rendered = work.rounds.some((r) => r.video);
  return (
    <div className="space-y-5">
      <JobsFor work={work} steps={["buyers-caption", "buyers-drive"]} />
      <Panel
        title="Caption"
        aside={
          <button className="btn" disabled={write.isPending || busy(work.jobs, ["buyers-caption"])} onClick={() => write.mutate(undefined)}>
            <Spin on={busy(work.jobs, ["buyers-caption"])} icon={<Sparkles size={14} />} /> {caption ? "Soạn lại" : "Soạn caption"}
          </button>
        }
      >
        {caption ? (
          <>
            <textarea className="input min-h-32 resize-y leading-6" aria-label="Caption" value={caption.caption} onChange={(e) => setCaption({ ...caption, caption: e.target.value })} />
            <input className="input" aria-label="Hashtag" value={caption.hashtags.join(" ")} onChange={(e) => setCaption({ ...caption, hashtags: e.target.value.split(/[\s#,]+/).filter(Boolean) })} />
            {!/affiliate|tiếp thị liên kết|hoa hồng/i.test(caption.caption) && <Callout kind="warning" title="Thiếu câu công khai link affiliate" />}
            <div className="flex flex-wrap gap-2">
              <button className="btn" onClick={() => void copy(full, "caption")}><Copy size={14} /> Chép caption</button>
              <button className="btn" disabled={save.isPending || !edited} onClick={() => save.mutate(undefined)}><Check size={14} /> Lưu</button>
            </div>
          </>
        ) : (
          <p className="text-[13px] text-fg-muted">Chưa có. Caption luôn kèm câu công khai link tiếp thị liên kết.</p>
        )}
      </Panel>
      {product.error && <ErrorState error={product.error} onRetry={() => void product.refetch()} />}
      {product.data && (
        <>
          <Drive product={{ ...product.data, jobs: work.jobs }} step="buyers-drive" ready={rendered} upload={(body) => api.buyers.drive(b.id, body)} />
          <Posts product={product.data} only={b.id} />
        </>
      )}
    </div>
  );
}
