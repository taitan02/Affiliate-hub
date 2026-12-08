import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  BookOpenText,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSearch,
  History,
  ImageDown,
  Images,
  Link2,
  LoaderCircle,
  MessageSquareText,
  Pin,
  PinOff,
  Plus,
  RotateCw,
  Search,
  Save,
  ScanSearch,
  Sparkles,
  Star,
  Trash2,
  TriangleAlert,
  Wand2,
  X,
} from "lucide-react";
import { toBlob } from "html-to-image";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  bandSpan,
  checkAll,
  checkText,
  CRITERIA,
  criterionScore,
  HOOK_TYPES,
  IDEA_FORMATS,
  SLIDE_LABELS,
  specTexts,
  totalScore,
  type CarouselStage,
  type Hook,
  type MarketItem,
  type Profile,
  type Slide,
  type SlideKind,
  type Spec,
} from "@shared/carousel";
import { STEP_LABELS } from "@shared/contract";
import { api, media } from "../../api";
import { extension } from "../../extension";
import { Steps } from "../../components/Steps";
import { when } from "../../components/Scans";
import { Badge, Callout, copy, Disclosure, ErrorState, PageHeader, Segmented, toast, useNow } from "../../components/ui";
import { carouselApi, type CarouselFull, type CarouselJob } from "./api";
import { H, SlideCanvas, SlidePreview, W, type SlideContext } from "./Slide";

const NEEDED_EXTENSION = "0.7.1";
const STALE_MS = 7 * 24 * 3600_000;
const LIVE = new Set(["queued", "running"]);
const STAGES: { key: CarouselStage; label: string }[] = [
  { key: "profiles", label: "Sản phẩm & điểm" },
  { key: "hooks", label: "Hook" },
  { key: "slides", label: "Nội dung" },
  { key: "export", label: "Xuất ảnh" },
];

const liveJobs = (jobs: CarouselJob[], step?: string) => jobs.filter((j) => LIVE.has(j.status) && (!step || j.step === step));

/** A text box that turns red and names the problem as soon as it breaks a content rule. */
function Checked({ value, onChange, ignored, multiline, placeholder, rows = 3 }: { value: string; onChange: (v: string) => void; ignored: string[]; multiline?: boolean; placeholder?: string; rows?: number }) {
  const problems = checkText(value).filter((p) => !ignored.includes(p.term));
  const cls = `input ${problems.length ? "border-rose-400 focus:border-rose-500 focus:ring-rose-500/15" : ""}`;
  return (
    <div>
      {multiline ? (
        <textarea className={cls} rows={rows} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className={cls} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
      {problems.length > 0 && (
        <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-300">
          {problems.map((p) => `"${p.term}": ${p.why}`).join(" · ")}
        </p>
      )}
    </div>
  );
}

function useContext(data: CarouselFull | undefined): SlideContext | null {
  return useMemo(
    () =>
      data
        ? {
            items: new Map(data.items.map((i) => [i.itemId, i])),
            profiles: new Map(data.profiles.map((p) => [p.itemId, p])),
            weights: data.weights,
            index: 0,
            total: data.spec?.slides.length ?? 1,
          }
        : null,
    [data],
  );
}

// ───────────────────────── Step 1: product profiles ─────────────────────────

/** Checkerboard behind cutouts, so a leftover background edge is easy to spot. */
const CHECKER = { backgroundColor: "#fff", backgroundImage: "repeating-conic-gradient(#eef0f3 0% 25%, transparent 0% 50%)", backgroundSize: "16px 16px" };

function ProductImages({ data, profile, busy }: { data: CarouselFull; profile: Profile; busy: boolean }) {
  const [url, setUrl] = useState("");
  const find = useMutation({ mutationFn: () => carouselApi.findImages(data.id, profile.itemId), onSuccess: () => toast("Đang tìm ảnh và tách nền…"), onError: (e) => toast(e.message, "error") });
  const add = useMutation({ mutationFn: () => carouselApi.addImage(profile.itemId, url.trim()), onSuccess: () => (setUrl(""), toast("Đã tách nền và thêm ảnh.")), onError: (e) => toast(e.message, "error") });
  const order = useMutation({ mutationFn: (images: string[]) => carouselApi.setImages(profile.itemId, images), onError: (e) => toast(e.message, "error") });
  const images = profile.images;
  return (
    <div className="mt-4 border-t border-line pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold">
          Ảnh sản phẩm đã tách nền <span className="font-normal text-fg-muted">({images.length}; ảnh đầu dùng mặc định trên slide)</span>
        </p>
        <button className="btn h-8" disabled={busy || find.isPending} onClick={() => find.mutate()} title="Claude tìm ảnh ở mọi nguồn trên mạng và trang bán, tách nền rồi giữ ảnh sạch">
          <Images size={14} />
          {images.length ? "Tìm ảnh lại" : "Tìm ảnh"}
        </button>
      </div>
      {images.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {images.map((src, i) => (
            <figure key={src} className="group relative size-28 overflow-hidden rounded-xl border border-line" style={CHECKER}>
              <img src={media(src)} alt={`Ảnh ${i + 1}`} className="size-full object-contain p-1.5" />
              {i === 0 && <span className="absolute top-1 left-1 rounded-md bg-brand-600 px-1.5 text-[10px] font-semibold text-white">Chính</span>}
              <div className="absolute inset-x-1 bottom-1 hidden justify-end gap-1 group-focus-within:flex group-hover:flex">
                {i > 0 && (
                  <button className="btn h-6 px-1.5" aria-label="Đặt làm ảnh chính" title="Đặt làm ảnh chính" disabled={order.isPending} onClick={() => order.mutate([src, ...images.filter((x) => x !== src)])}>
                    <Star size={12} />
                  </button>
                )}
                <button className="btn h-6 px-1.5 text-rose-600" aria-label="Bỏ ảnh này" title="Bỏ ảnh này" disabled={order.isPending} onClick={() => order.mutate(images.filter((x) => x !== src))}>
                  <Trash2 size={12} />
                </button>
              </div>
            </figure>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-xs text-fg-muted">{busy ? "Đang chuẩn bị ảnh…" : "Chưa có ảnh. Bấm Tìm ảnh, hoặc dán link ảnh bên dưới."}</p>
      )}
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <label className="relative flex-1">
          <Link2 size={14} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-fg-muted" />
          <input className="input h-8 py-0 pl-8" placeholder="Dán link ảnh sản phẩm từ bất kỳ trang nào (jpg, png, webp)" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        <button className="btn h-8" disabled={!url.trim() || add.isPending}>
          {add.isPending ? <LoaderCircle size={14} className="animate-spin" /> : <Plus size={14} />}
          Thêm ảnh
        </button>
      </form>
    </div>
  );
}

/** Puts another product in this one's place: one the user names, or one Claude suggests from the reference list. */
function SwapPanel({ data, profile, onClose }: { data: CarouselFull; profile: Profile; onClose: () => void }) {
  const [mode, setMode] = useState<"own" | "ai">("own");
  const [q, setQ] = useState("");
  const [feedback, setFeedback] = useState("");
  const market = useQuery({ queryKey: ["market"], queryFn: carouselApi.market });
  const replace = useMutation({
    mutationFn: (by: { itemId?: string; text?: string }) => carouselApi.replaceItem(data.id, profile.itemId, by),
    onSuccess: ({ item, rewrite }) => {
      toast(rewrite ? `Đã đổi sang ${item.name.slice(0, 40)}. Hook và nội dung cũ còn nhắc sản phẩm trước: viết lại ở bước Hook.` : `Đã đổi sang ${item.name.slice(0, 40)}. Đang tìm ảnh, tìm hiểu và chấm điểm.`);
      onClose();
    },
    onError: (e) => toast(e.message, "error"),
  });
  const suggest = useMutation({ mutationFn: () => carouselApi.suggestSwap(data.id, profile.itemId, feedback), onError: (e) => toast(e.message, "error") });
  const needle = q.trim().toLowerCase();
  const isLink = /^https?:\/\//i.test(q.trim());
  const matches =
    needle && !isLink ? (market.data?.items ?? []).filter((i) => !data.itemIds.includes(i.itemId) && (i.name.toLowerCase().includes(needle) || i.shop.toLowerCase().includes(needle))).slice(0, 8) : [];
  const rewrite = data.hooks.length > 0 || !!data.spec;

  const Row = ({ item, reason }: { item: MarketItem; reason?: string }) => (
    <li className="flex items-start gap-3 rounded-lg border border-line p-2.5">
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-xs font-semibold">{item.name}</p>
        <p className="mt-0.5 text-[11px] text-fg-muted">
          {[item.l3, item.band].filter(Boolean).join(" · ")}
          {!item.inSheet && " · ngoài danh sách"}
        </p>
        {reason && <p className="mt-1 text-[11px] text-fg-2">{reason}</p>}
      </div>
      <button className="btn h-7 shrink-0" disabled={replace.isPending} onClick={() => replace.mutate({ itemId: item.itemId })}>
        Chọn
      </button>
    </li>
  );

  return (
    <div className="mt-4 rounded-xl border border-brand-300/60 bg-brand-500/5 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold">Đổi sản phẩm này</p>
        <div className="flex items-center gap-2">
          <Segmented
            label="Cách đổi"
            items={[
              { key: "own", label: "Tự chọn" },
              { key: "ai", label: "AI đề xuất" },
            ]}
            value={mode}
            onChange={(v) => setMode(v as "own" | "ai")}
          />
          <button className="btn h-7 px-1.5" aria-label="Đóng" onClick={onClose}>
            <X size={14} />
          </button>
        </div>
      </div>
      {rewrite && <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-300">Carousel đã có hook hoặc nội dung. Sau khi đổi, ảnh và điểm theo sản phẩm mới, còn chữ cần viết lại.</p>}

      {mode === "own" ? (
        <div className="mt-3">
          <label className="relative block">
            <Search size={14} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-fg-muted" />
            <input className="input h-9 pl-8" placeholder="Tìm trong danh sách, dán link trang sản phẩm, hoặc gõ tên sản phẩm" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          {matches.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {matches.map((i) => (
                <Row key={i.itemId} item={i} />
              ))}
            </ul>
          )}
          {q.trim().length >= 3 && (
            <button className="btn mt-2 h-8" disabled={replace.isPending} onClick={() => replace.mutate({ text: q.trim() })}>
              {replace.isPending ? <LoaderCircle size={14} className="animate-spin" /> : <Plus size={14} />}
              {isLink ? "Dùng sản phẩm ở link này" : `Dùng sản phẩm "${q.trim().slice(0, 40)}" (ngoài danh sách)`}
            </button>
          )}
        </div>
      ) : (
        <div className="mt-3">
          <div className="flex gap-2">
            <input className="input h-9" placeholder="Lý do muốn đổi (không bắt buộc), ví dụ: cần thương hiệu rõ hơn, rẻ hơn, có cổng C" value={feedback} onChange={(e) => setFeedback(e.target.value)} />
            <button className="btn h-9 shrink-0" disabled={suggest.isPending} onClick={() => suggest.mutate()}>
              {suggest.isPending ? <LoaderCircle size={14} className="animate-spin" /> : <Sparkles size={14} />}
              {suggest.data ? "Đề xuất khác" : "Đề xuất"}
            </button>
          </div>
          {suggest.isPending && <p className="mt-2 text-[11px] text-fg-muted">Claude đang chọn trong danh sách tham khảo, mất khoảng nửa phút…</p>}
          {suggest.data && (
            <ul className="mt-2 space-y-1.5">
              {suggest.data.length ? suggest.data.map((sg) => <Row key={sg.item.itemId} item={sg.item} reason={sg.reason} />) : <li className="text-xs text-fg-muted">Không có đề xuất phù hợp. Thử ghi rõ lý do hơn.</li>}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function ProfileCard({ data, profile }: { data: CarouselFull; profile: Profile }) {
  const item = data.items.find((i) => i.itemId === profile.itemId);
  const [feedback, setFeedback] = useState("");
  const [swapping, setSwapping] = useState(false);
  const [overrides, setOverrides] = useState(profile.overrides);
  const overridesKey = JSON.stringify(profile.overrides);
  const [synced, setSynced] = useState(overridesKey);
  if (synced !== overridesKey) {
    setSynced(overridesKey);
    setOverrides(profile.overrides);
  }
  const now = useNow(true, 60_000);
  const rescore = useMutation({ mutationFn: () => carouselApi.rescore(data.id, profile.itemId, feedback), onSuccess: () => (setFeedback(""), toast("Đang chấm lại…")), onError: (e) => toast(e.message, "error") });
  const research = useMutation({ mutationFn: () => carouselApi.research(data.id, profile.itemId), onSuccess: () => toast("Đang tìm hiểu lại…"), onError: (e) => toast(e.message, "error") });
  const save = useMutation({ mutationFn: () => carouselApi.setOverrides(profile.itemId, overrides), onSuccess: () => toast("Đã lưu điểm sửa tay."), onError: (e) => toast(e.message, "error") });
  const running = data.jobs.filter((j) => LIVE.has(j.status) && j.payload.itemId === profile.itemId);
  const total = totalScore(profile.score, overrides, data.weights);
  const sheetBand = item?.band ?? null;
  const liveBand = profile.page ? bandSpan(profile.page.priceMin, profile.page.priceMax) : null;
  const dirty = JSON.stringify(overrides) !== JSON.stringify(profile.overrides);

  return (
    <article className="card p-5">
      <div className="flex gap-4">
        {profile.images[0] ? (
          <img src={media(profile.images[0])} alt="" className="size-24 shrink-0 rounded-xl border border-line object-contain p-1" style={CHECKER} />
        ) : (
          <div className="grid size-24 shrink-0 place-items-center rounded-xl border border-dashed border-line text-[10px] text-fg-muted">Chưa có ảnh</div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {profile.score?.shortName && <h3 className="text-[15px] font-bold">{profile.score.shortName}</h3>}
            {running.length > 0 && (
              <Badge tone="brand" pulse>
                {STEP_LABELS[running[0]!.step]}
              </Badge>
            )}
          </div>
          <a href={item?.url} target="_blank" rel="noreferrer" className="line-clamp-2 text-xs text-fg-2 hover:underline">
            {profile.page?.name || item?.name}
          </a>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-fg-muted">Khoảng giá sheet</span>
            <Badge tone="slate">{sheetBand ?? "–"}</Badge>
            <span className="text-fg-muted">Hiện tại</span>
            <Badge tone={liveBand ? (liveBand !== sheetBand ? "amber" : "emerald") : "slate"}>{liveBand ?? "chưa đọc"}</Badge>
            {liveBand && liveBand !== sheetBand && <span className="text-amber-600">đổi khoảng giá</span>}
          </div>
          <p className="mt-1.5 text-[11px] text-fg-muted">
            {profile.pageAt ? `Đọc trang ${when(profile.pageAt).ago}${now - profile.pageAt > STALE_MS ? " (cũ, nên đọc lại)" : ""}` : "Chưa đọc trang"}
            {profile.page && ` · ${profile.page.reviews.length} đánh giá đọc được · ${profile.images.length} ảnh`}
            {profile.researchAt && ` · tìm hiểu ${when(profile.researchAt).ago}`}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] font-semibold text-fg-muted">ĐIỂM TECH TIỆN</p>
          <p className="text-3xl font-extrabold text-brand-600 tabular-nums dark:text-brand-300">{total?.toFixed(1) ?? "–"}</p>
        </div>
      </div>

      {profile.score && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            {CRITERIA.map((c) => {
              const claude = profile.score!.criteria.find((x) => x.key === c.key);
              const value = criterionScore({ score: profile.score, overrides }, c.key);
              return (
                <div key={c.key} className="rounded-lg border border-line p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{c.label}</span>
                    <input
                      type="number"
                      step={0.5}
                      min={0}
                      max={10}
                      aria-label={`Điểm ${c.label}`}
                      className={`input h-7 w-20 py-0 text-right tabular-nums ${overrides[c.key] !== undefined ? "border-brand-400" : ""}`}
                      value={value ?? ""}
                      placeholder="–"
                      onChange={(e) => {
                        const next = { ...overrides };
                        if (e.target.value === "") delete next[c.key];
                        else next[c.key] = Math.max(0, Math.min(10, Number(e.target.value)));
                        setOverrides(next);
                      }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-fg-2">{claude?.reason}</p>
                  {claude?.evidence && <p className="text-[11px] text-fg-muted">Căn cứ: {claude.evidence}</p>}
                </div>
              );
            })}
            {dirty && (
              <button className="btn h-8" onClick={() => save.mutate()}>
                <Save size={14} />
                Lưu điểm sửa tay
              </button>
            )}
          </div>
          <div className="space-y-3 text-xs">
            <div>
              <p className="font-semibold">Nổi bật</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-fg-2">{profile.score.highlights.map((h, i) => <li key={i}>{h}</li>)}</ul>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="font-semibold text-emerald-600">Ưu</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-fg-2">{profile.score.pros.map((h, i) => <li key={i}>{h}</li>)}</ul>
              </div>
              <div>
                <p className="font-semibold text-rose-600">Nhược</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-fg-2">{profile.score.cons.length ? profile.score.cons.map((h, i) => <li key={i}>{h}</li>) : <li>Chưa thấy căn cứ</li>}</ul>
              </div>
            </div>
            <p className="text-fg-2">
              <b>Nhận xét:</b> {profile.score.verdict}
            </p>
            {profile.research && (
              <Disclosure label={`Tìm hiểu trên mạng (${profile.research.sources.length} nguồn)`}>
                <p>
                  <b>{profile.research.brand}</b>: {profile.research.brandNote} · Bảo hành: {profile.research.warranty}
                </p>
                {profile.research.issues.length > 0 && <p className="mt-1 text-amber-700 dark:text-amber-300">Lưu ý: {profile.research.issues.join("; ")}</p>}
                <ul className="mt-1 space-y-0.5">
                  {profile.research.sources.map((s) => (
                    <li key={s.url}>
                      <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
                        <ExternalLink size={11} />
                        {s.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </Disclosure>
            )}
          </div>
        </div>
      )}

      <ProductImages data={data} profile={profile} busy={running.some((j) => j.step === "carousel-images")} />

      <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
        <input className="input h-8 min-w-60 flex-1 py-0" placeholder="Góp ý chấm lại, ví dụ: độ bền chấm cao quá, review hay kêu phồng pin" value={feedback} onChange={(e) => setFeedback(e.target.value)} />
        <button className="btn h-8" disabled={!feedback.trim() || running.length > 0} onClick={() => rescore.mutate()}>
          <Wand2 size={14} />
          Chấm lại
        </button>
        <button className="btn h-8" disabled={running.length > 0} onClick={() => research.mutate()} title="Tìm hiểu lại trên mạng rồi chấm lại">
          <FileSearch size={14} />
          Tìm hiểu lại
        </button>
        <button className="btn h-8" aria-expanded={swapping} disabled={running.length > 0} onClick={() => setSwapping(!swapping)} title="Thay bằng sản phẩm khác: tự chọn hoặc để AI đề xuất">
          <ArrowLeftRight size={14} />
          Đổi sản phẩm
        </button>
      </div>
      {swapping && <SwapPanel data={data} profile={profile} onClose={() => setSwapping(false)} />}
    </article>
  );
}

function ProfilesStep({ data }: { data: CarouselFull }) {
  const [reading, setReading] = useState<string | null>(null);
  const now = useNow(true, 60_000);
  const needPage = data.profiles.filter((p) => !p.pageAt || now - p.pageAt > STALE_MS);
  const allScored = data.profiles.every((p) => p.score);
  const hooks = useMutation({ mutationFn: () => carouselApi.writeHooks(data.id, {}), onSuccess: () => toast("Đang viết hook…"), onError: (e) => toast(e.message, "error") });

  async function read(itemIds: string[]) {
    try {
      const { version } = await extension.ping();
      if (version.localeCompare(NEEDED_EXTENSION, undefined, { numeric: true }) < 0) throw new Error(`Extension đang ở bản ${version}, cần ${NEEDED_EXTENSION}: bấm tải lại ở chrome://extensions`);
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
      return;
    }
    for (const itemId of itemIds) {
      const item = data.items.find((i) => i.itemId === itemId);
      if (!item?.url) continue;
      setReading(itemId);
      try {
        const page = await extension.shopeeInfo(item.url);
        await carouselApi.savePage(data.id, itemId, page);
      } catch (err) {
        toast(`${item.name.slice(0, 40)}…: ${err instanceof Error ? err.message : String(err)}`, "error");
      }
    }
    setReading(null);
  }
  const skip = useMutation({
    mutationFn: async () => {
      for (const p of data.profiles.filter((x) => !x.pageAt)) await carouselApi.research(data.id, p.itemId);
    },
    onSuccess: () => toast("Đang tìm hiểu các sản phẩm chưa đọc được trang…"),
  });

  return (
    <div className="space-y-4">
      <section className="card flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="min-w-0">
          <h2 className="text-sm font-bold">Hồ sơ sản phẩm & điểm Tech Tiện</h2>
          <p className="mt-0.5 text-xs text-fg-muted">
            Extension mở trang từng sản phẩm trong Chrome để đọc giá, mô tả, đánh giá. Sau đó Claude tìm ảnh ở mọi nguồn và tách nền, tìm hiểu thêm trên mạng rồi chấm điểm. Mỗi sản phẩm mất vài phút.
          </p>
          {reading && (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-brand-600">
              <LoaderCircle size={13} className="animate-spin" />
              Đang đọc trang: {data.items.find((i) => i.itemId === reading)?.name.slice(0, 60)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn" disabled={!!reading} onClick={() => void read(data.itemIds)}>
            <RotateCw size={14} />
            Đọc lại tất cả
          </button>
          {needPage.length > 0 && (
            <button className="btn btn-primary" disabled={!!reading} onClick={() => void read(needPage.map((p) => p.itemId))}>
              {reading ? <LoaderCircle size={15} className="animate-spin" /> : <ScanSearch size={15} />}
              Đọc trang {needPage.length} sản phẩm
            </button>
          )}
        </div>
      </section>
      {data.profiles.some((p) => !p.pageAt && !p.score) && !reading && liveJobs(data.jobs).length === 0 && (
        <Callout kind="info">
          Không đọc được trang (Shopee chặn, chưa cài extension)?{" "}
          <button className="font-semibold underline underline-offset-2" onClick={() => skip.mutate()}>
            Bỏ qua, chỉ tìm hiểu trên mạng rồi chấm
          </button>
        </Callout>
      )}
      {data.profiles.map((p) => (
        <ProfileCard key={p.itemId} data={data} profile={p} />
      ))}
      <div className="flex justify-end">
        <button className="btn btn-primary h-11 px-5" disabled={!allScored || hooks.isPending || liveJobs(data.jobs).length > 0} onClick={() => hooks.mutate()} title={allScored ? undefined : "Chấm điểm xong tất cả sản phẩm trước"}>
          <Sparkles size={16} />
          {data.hooks.length ? "Viết lại bộ hook" : "Tiếp: viết hook"}
        </button>
      </div>
    </div>
  );
}

// ───────────────────────── Step 2: hooks ─────────────────────────

function HooksStep({ data }: { data: CarouselFull }) {
  const [hooks, setHooks] = useState<Hook[]>(data.hooks);
  const [chosen, setChosen] = useState<number | null>(data.hook);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [feedback, setFeedback] = useState("");
  const serverKey = JSON.stringify([data.hooks, data.hook]);
  const [synced, setSynced] = useState(serverKey);
  if (synced !== serverKey) {
    setSynced(serverKey);
    setHooks(data.hooks);
    setChosen(data.hook);
  }
  const dirty = JSON.stringify([hooks, chosen]) !== serverKey;
  const busy = liveJobs(data.jobs, "carousel-hooks").length > 0 || liveJobs(data.jobs, "carousel-slides").length > 0;
  const save = () => carouselApi.saveHooks(data.id, hooks, chosen);
  const saveM = useMutation({ mutationFn: save, onSuccess: () => toast("Đã lưu hook."), onError: (e) => toast(e.message, "error") });
  const rewrite = useMutation({
    mutationFn: async (body: { feedback?: string; index?: number }) => {
      if (dirty) await save();
      return carouselApi.writeHooks(data.id, body);
    },
    onSuccess: () => toast("Đang viết lại…"),
    onError: (e) => toast(e.message, "error"),
  });
  const slides = useMutation({
    mutationFn: async () => {
      await save();
      return carouselApi.writeSlides(data.id);
    },
    onSuccess: () => toast("Đang viết nội dung slide…"),
    onError: (e) => toast(e.message, "error"),
  });
  const set = (i: number, patch: Partial<Hook>) => setHooks(hooks.map((h, j) => (j === i ? { ...h, ...patch } : h)));

  if (!hooks.length)
    return (
      <Callout kind="info" title={busy ? "Claude đang viết hook…" : "Chưa có hook"}>
        {busy ? "Kết quả hiện ở đây khi xong." : "Chấm điểm xong các sản phẩm rồi bấm Tiếp: viết hook ở bước trước."}
      </Callout>
    );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        {hooks.map((h, i) => (
          <article key={i} className={`card p-4 transition ${chosen === i ? "ring-2 ring-brand-500" : ""}`}>
            <div className="flex items-center gap-2">
              <input type="radio" name="hook" aria-label={`Chọn hook ${i + 1}`} checked={chosen === i} onChange={() => setChosen(i)} className="size-4 accent-brand-500" />
              <Badge tone="violet">{HOOK_TYPES[h.type]}</Badge>
              <button className="ml-auto text-fg-muted hover:text-fg" aria-label={h.pinned ? "Bỏ ghim" : "Ghim"} title={h.pinned ? "Bỏ ghim" : "Ghim: giữ lại khi viết bộ khác"} onClick={() => set(i, { pinned: !h.pinned })}>
                {h.pinned ? <Pin size={15} className="text-brand-500" /> : <PinOff size={15} />}
              </button>
            </div>
            <div className="mt-3 space-y-2">
              <Checked value={h.title} ignored={data.ignored} onChange={(title) => set(i, { title })} placeholder="Dòng chính" />
              <Checked value={h.subtitle} ignored={data.ignored} onChange={(subtitle) => set(i, { subtitle })} placeholder="Dòng phụ (có thể bỏ trống)" />
            </div>
            <p className="mt-2 text-[11px] text-fg-muted">{h.why}</p>
            <div className="mt-3 flex gap-2">
              <input className="input h-8 py-0" placeholder="Góp ý riêng hook này" value={notes[i] ?? ""} onChange={(e) => setNotes({ ...notes, [i]: e.target.value })} />
              <button className="btn h-8 shrink-0" disabled={busy || !notes[i]?.trim()} onClick={() => (rewrite.mutate({ index: i, feedback: notes[i] }), setNotes({ ...notes, [i]: "" }))}>
                <Wand2 size={13} />
                Viết lại
              </button>
            </div>
          </article>
        ))}
      </div>
      <section className="card flex flex-wrap items-end gap-3 p-4">
        <label className="min-w-72 flex-1">
          <span className="label">Góp ý chung, viết bộ hook khác (giữ các hook đã ghim)</span>
          <input className="input" placeholder="Ví dụ: ngắn hơn, hài hơn, nhấn vào điểm số" value={feedback} onChange={(e) => setFeedback(e.target.value)} />
        </label>
        <button className="btn" disabled={busy} onClick={() => (rewrite.mutate({ feedback }), setFeedback(""))}>
          <RotateCw size={14} />
          Viết bộ khác
        </button>
        {dirty && (
          <button className="btn" onClick={() => saveM.mutate()}>
            <Save size={14} />
            Lưu
          </button>
        )}
        <button className="btn btn-primary" disabled={busy || chosen === null || slides.isPending} onClick={() => slides.mutate()}>
          <Sparkles size={15} />
          {data.spec ? "Viết lại nội dung từ hook này" : "Tiếp: viết nội dung"}
        </button>
      </section>
    </div>
  );
}

// ───────────────────────── Step 3: slides ─────────────────────────

const linesOf = (text: string) => text.split("\n");
const joinLines = (lines: string[]) => lines.join("\n");

function blankSlide(kind: SlideKind, itemId: string): Slide {
  switch (kind) {
    case "cover":
      return { kind, title: "", subtitle: "", itemIds: [itemId] };
    case "product":
      return { kind, itemId, name: "", headline: "", features: [] };
    case "proscons":
      return { kind, itemId, pros: [], cons: [] };
    case "score":
      return { kind, itemId, verdict: "" };
    case "summary":
      return { kind, title: "", rows: [] };
    case "tip":
      return { kind, title: "", body: "", bullets: [] };
    case "cta":
      return { kind, title: "Follow để xem phần tiếp theo", body: "" };
  }
}

function itemOfSlide(slide: Slide) {
  if (slide.kind === "product" || slide.kind === "proscons" || slide.kind === "score") return slide.itemId;
  if (slide.kind === "cover") return slide.itemIds[0];
  return undefined;
}

function SlideFields({ slide, onChange, data, ignored }: { slide: Slide; onChange: (s: Slide) => void; data: CarouselFull; ignored: string[] }) {
  const field = (label: string, node: ReactNode) => (
    <label className="block">
      <span className="label">{label}</span>
      {node}
    </label>
  );
  const itemSelect = (value: string, set: (v: string) => void) => (
    <select className="input" value={value} onChange={(e) => set(e.target.value)}>
      {data.itemIds.map((id) => (
        <option key={id} value={id}>
          {data.profiles.find((p) => p.itemId === id)?.score?.shortName || data.items.find((i) => i.itemId === id)?.name.slice(0, 60) || id}
        </option>
      ))}
    </select>
  );
  const lines = (label: string, value: string[], set: (v: string[]) => void) => field(`${label} (mỗi dòng một ý)`, <Checked multiline value={joinLines(value)} ignored={ignored} onChange={(v) => set(linesOf(v))} />);

  switch (slide.kind) {
    case "cover":
      return (
        <>
          {field("Tiêu đề", <Checked value={slide.title} ignored={ignored} onChange={(title) => onChange({ ...slide, title })} />)}
          {field("Dòng phụ", <Checked value={slide.subtitle} ignored={ignored} onChange={(subtitle) => onChange({ ...slide, subtitle })} />)}
          <div>
            <span className="label">Ảnh sản phẩm trên bìa (tối đa 3)</span>
            <div className="flex flex-wrap gap-1.5">
              {data.itemIds.map((id) => {
                const on = slide.itemIds.includes(id);
                return (
                  <button key={id} type="button" className={`chip ${on ? "chip-on" : ""}`} onClick={() => onChange({ ...slide, itemIds: on ? slide.itemIds.filter((x) => x !== id) : [...slide.itemIds, id].slice(0, 3) })}>
                    {data.profiles.find((p) => p.itemId === id)?.score?.shortName || id}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      );
    case "product":
      return (
        <>
          {field("Sản phẩm", itemSelect(slide.itemId, (itemId) => onChange({ ...slide, itemId })))}
          {field("Tên in trên slide", <Checked value={slide.name} ignored={ignored} onChange={(name) => onChange({ ...slide, name })} />)}
          {field("Câu tóm ý", <Checked value={slide.headline} ignored={ignored} onChange={(headline) => onChange({ ...slide, headline })} />)}
          {lines("Tính năng nổi bật", slide.features, (features) => onChange({ ...slide, features }))}
        </>
      );
    case "proscons":
      return (
        <>
          {field("Sản phẩm", itemSelect(slide.itemId, (itemId) => onChange({ ...slide, itemId })))}
          {lines("Điểm cộng", slide.pros, (pros) => onChange({ ...slide, pros }))}
          {lines("Điểm trừ", slide.cons, (cons) => onChange({ ...slide, cons }))}
        </>
      );
    case "score":
      return (
        <>
          {field("Sản phẩm", itemSelect(slide.itemId, (itemId) => onChange({ ...slide, itemId })))}
          {field("Nhận xét", <Checked multiline rows={2} value={slide.verdict} ignored={ignored} onChange={(verdict) => onChange({ ...slide, verdict })} />)}
          <p className="text-[11px] text-fg-muted">Điểm lấy từ bước Sản phẩm & điểm (sửa điểm ở đó).</p>
        </>
      );
    case "summary":
      return (
        <>
          {field("Tiêu đề", <Checked value={slide.title} ignored={ignored} onChange={(title) => onChange({ ...slide, title })} />)}
          {slide.rows.map((row, i) => (
            <div key={i} className="flex items-start gap-2">
              <div className="w-48 shrink-0">{itemSelect(row.itemId, (itemId) => onChange({ ...slide, rows: slide.rows.map((r, j) => (j === i ? { ...r, itemId } : r)) }))}</div>
              <div className="flex-1">
                <Checked value={row.label} ignored={ignored} onChange={(label) => onChange({ ...slide, rows: slide.rows.map((r, j) => (j === i ? { ...r, label } : r)) })} />
              </div>
              <button className="btn h-9 px-2" aria-label="Xoá dòng" onClick={() => onChange({ ...slide, rows: slide.rows.filter((_, j) => j !== i) })}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          <button className="btn h-8 self-start" onClick={() => onChange({ ...slide, rows: [...slide.rows, { itemId: data.itemIds[0]!, label: "" }] })}>
            <Plus size={14} />
            Thêm dòng
          </button>
        </>
      );
    case "tip":
      return (
        <>
          {field("Tiêu đề", <Checked value={slide.title} ignored={ignored} onChange={(title) => onChange({ ...slide, title })} />)}
          {field("Nội dung", <Checked multiline value={slide.body} ignored={ignored} onChange={(body) => onChange({ ...slide, body })} />)}
          {lines("Gạch đầu dòng", slide.bullets, (bullets) => onChange({ ...slide, bullets }))}
        </>
      );
    case "cta":
      return (
        <>
          {field("Tiêu đề", <Checked value={slide.title} ignored={ignored} onChange={(title) => onChange({ ...slide, title })} />)}
          {field("Nội dung", <Checked multiline rows={2} value={slide.body} ignored={ignored} onChange={(body) => onChange({ ...slide, body })} />)}
        </>
      );
  }
}

const tidy = (spec: Spec): Spec => {
  const clean = (lines: string[]) => lines.map((l) => l.trim()).filter(Boolean);
  return {
    ...spec,
    hashtags: spec.hashtags.map((h) => h.trim()).filter(Boolean),
    slides: spec.slides.map((s) =>
      s.kind === "product" ? { ...s, features: clean(s.features) } : s.kind === "proscons" ? { ...s, pros: clean(s.pros), cons: clean(s.cons) } : s.kind === "tip" ? { ...s, bullets: clean(s.bullets) } : s,
    ),
  };
};

function SlidesStep({ data, ctx }: { data: CarouselFull; ctx: SlideContext }) {
  const [spec, setSpec] = useState<Spec | null>(data.spec);
  const [ignored, setIgnored] = useState(data.ignored);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [feedback, setFeedback] = useState("");
  const [adding, setAdding] = useState<SlideKind>("tip");
  const serverKey = JSON.stringify([data.spec, data.ignored]);
  const [synced, setSynced] = useState(serverKey);
  if (synced !== serverKey) {
    setSynced(serverKey);
    setSpec(data.spec);
    setIgnored(data.ignored);
  }
  const dirty = JSON.stringify([spec, ignored]) !== serverKey;
  const busy = liveJobs(data.jobs, "carousel-revise").length > 0 || liveJobs(data.jobs, "carousel-slides").length > 0;
  const persist = () => (spec ? carouselApi.saveSpec(data.id, tidy(spec), ignored) : Promise.resolve());
  const save = useMutation({ mutationFn: persist, onSuccess: () => toast("Đã lưu."), onError: (e) => toast(e.message, "error") });
  const revise = useMutation({
    mutationFn: async ({ text, slide }: { text: string; slide?: number }) => {
      if (dirty) await persist();
      return carouselApi.revise(data.id, text, slide);
    },
    onSuccess: () => toast("Claude đang sửa…"),
    onError: (e) => toast(e.message, "error"),
  });
  const restore = useMutation({ mutationFn: (versionId: number) => carouselApi.restore(data.id, versionId), onSuccess: () => toast("Đã khôi phục."), onError: (e) => toast(e.message, "error") });

  if (!spec)
    return (
      <Callout kind="info" title={busy ? "Claude đang viết nội dung…" : "Chưa có nội dung"}>
        {busy ? "Kết quả hiện ở đây khi xong." : "Chọn hook rồi bấm Tiếp: viết nội dung."}
      </Callout>
    );

  const problems = checkAll(specTexts(spec), ignored);
  const setSlide = (i: number, s: Slide) => setSpec({ ...spec, slides: spec.slides.map((x, j) => (j === i ? s : x)) });
  const move = (i: number, d: number) => {
    const slides = [...spec.slides];
    const [s] = slides.splice(i, 1);
    slides.splice(i + d, 0, s!);
    setSpec({ ...spec, slides });
  };

  return (
    <div className="space-y-4">
      <section className="card sticky top-20 z-10 flex flex-wrap items-center gap-3 p-4 shadow-card-hover">
        {problems.length ? (
          <Badge tone="rose">{problems.length} chỗ phạm quy tắc</Badge>
        ) : (
          <Badge tone="emerald">Đạt quy tắc nội dung</Badge>
        )}
        {busy && (
          <Badge tone="brand" pulse>
            Claude đang sửa
          </Badge>
        )}
        <span className="text-xs text-fg-muted">{spec.slides.length} slide</span>
        <div className="ml-auto flex gap-2">
          {dirty && <span className="self-center text-xs text-amber-600">Chưa lưu</span>}
          <button className="btn h-8" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
            <Save size={14} />
            Lưu
          </button>
        </div>
      </section>

      {problems.length > 0 && (
        <Callout kind="error" title="Cần sửa trước khi xuất ảnh">
          <ul className="mt-1 space-y-1">
            {problems.map((p, i) => (
              <li key={i} className="flex items-center gap-2">
                <span>
                  {p.where}: "<b>{p.term}</b>" ({p.why})
                </span>
                <button className="text-xs underline underline-offset-2 opacity-80 hover:opacity-100" onClick={() => setIgnored([...ignored, p.term])} title="Đánh dấu là báo nhầm cho carousel này">
                  Báo nhầm, bỏ qua
                </button>
              </li>
            ))}
          </ul>
        </Callout>
      )}

      {spec.slides.map((slide, i) => {
        const itemId = itemOfSlide(slide);
        const images = itemId ? (data.profiles.find((p) => p.itemId === itemId)?.images ?? []) : [];
        return (
          <article key={i} className="card flex flex-col gap-5 p-4 lg:flex-row">
            <SlidePreview slide={slide} ctx={{ ...ctx, index: i, total: spec.slides.length }} width={270} />
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex items-center gap-2">
                <Badge tone="brand">
                  {i + 1}. {SLIDE_LABELS[slide.kind]}
                </Badge>
                <div className="ml-auto flex gap-1">
                  <button className="btn h-7 px-2" aria-label="Lên" disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp size={13} />
                  </button>
                  <button className="btn h-7 px-2" aria-label="Xuống" disabled={i === spec.slides.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDown size={13} />
                  </button>
                  <button className="btn h-7 px-2" aria-label="Xoá slide" disabled={spec.slides.length <= 1} onClick={() => setSpec({ ...spec, slides: spec.slides.filter((_, j) => j !== i) })}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
              <SlideFields slide={slide} data={data} ignored={ignored} onChange={(s) => setSlide(i, s)} />
              {images.length > 1 && (
                <div>
                  <span className="label">Ảnh</span>
                  <div className="flex flex-wrap gap-1.5">
                    {images.map((src, k) => (
                      <button key={src} onClick={() => setSlide(i, { ...slide, image: k })} className={`size-12 overflow-hidden rounded-lg border-2 bg-white ${(slide.image ?? 0) === k ? "border-brand-500" : "border-line"}`} aria-label={`Ảnh ${k + 1}`}>
                        <img src={media(src)} alt="" className="size-full object-contain" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex gap-2 border-t border-line pt-3">
                <input className="input h-8 py-0" placeholder={`Góp ý riêng slide ${i + 1}, Claude sửa đúng slide này`} value={notes[i] ?? ""} onChange={(e) => setNotes({ ...notes, [i]: e.target.value })} />
                <button className="btn h-8 shrink-0" disabled={busy || !notes[i]?.trim()} onClick={() => (revise.mutate({ text: notes[i]!, slide: i }), setNotes({ ...notes, [i]: "" }))}>
                  <Wand2 size={13} />
                  Sửa slide
                </button>
              </div>
            </div>
          </article>
        );
      })}

      <section className="card flex flex-wrap items-end gap-2 p-4">
        <label className="w-56">
          <span className="label">Thêm slide</span>
          <select className="input" value={adding} onChange={(e) => setAdding(e.target.value as SlideKind)}>
            {(Object.keys(SLIDE_LABELS) as SlideKind[]).map((k) => (
              <option key={k} value={k}>
                {SLIDE_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" onClick={() => setSpec({ ...spec, slides: [...spec.slides.slice(0, -1), blankSlide(adding, data.itemIds[0]!), ...spec.slides.slice(-1)] })}>
          <Plus size={14} />
          Thêm trước slide cuối
        </button>
      </section>

      <section className="card space-y-3 p-5">
        <h3 className="text-sm font-bold">Caption, hashtag, bình luận ghim</h3>
        <label className="block">
          <span className="label">Caption</span>
          <Checked multiline value={spec.caption} ignored={ignored} onChange={(caption) => setSpec({ ...spec, caption })} />
        </label>
        <label className="block">
          <span className="label">Hashtag (cách nhau bằng dấu cách)</span>
          <Checked value={spec.hashtags.join(" ")} ignored={ignored} onChange={(v) => setSpec({ ...spec, hashtags: v.split(/\s+/) })} />
        </label>
        <label className="block">
          <span className="label">Bình luận ghim</span>
          <Checked multiline rows={2} value={spec.pinned} ignored={ignored} onChange={(pinned) => setSpec({ ...spec, pinned })} />
        </label>
      </section>

      <section className="card space-y-3 p-5">
        <h3 className="flex items-center gap-2 text-sm font-bold">
          <MessageSquareText size={16} />
          Góp ý cho cả bài
        </h3>
        <textarea className="input min-h-20" placeholder="Ví dụ: giọng trẻ trung hơn, bớt chữ mỗi slide, thêm 1 slide mẹo bảo quản pin trước slide cuối" value={feedback} onChange={(e) => setFeedback(e.target.value)} />
        <button className="btn btn-primary" disabled={busy || !feedback.trim()} onClick={() => (revise.mutate({ text: feedback }), setFeedback(""))}>
          <Wand2 size={15} />
          Claude sửa cả bài
        </button>
        {data.versions.length > 0 && (
          <Disclosure label={`Lịch sử phiên bản (${data.versions.length})`}>
            <ul className="space-y-1.5">
              {data.versions.map((v) => (
                <li key={v.id} className="flex items-center gap-2">
                  <History size={12} className="text-fg-muted" />
                  <span className="font-semibold">Bản {v.n}</span>
                  <span className="flex-1 truncate text-fg-muted">
                    {when(v.createdAt).at} · {v.feedback ?? ""}
                  </span>
                  <button className="btn h-7" disabled={busy} onClick={() => restore.mutate(v.id)}>
                    Khôi phục
                  </button>
                </li>
              ))}
            </ul>
          </Disclosure>
        )}
      </section>
    </div>
  );
}

// ───────────────────────── Step 4: export ─────────────────────────

function ExportStep({ data, ctx }: { data: CarouselFull; ctx: SlideContext }) {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const spec = data.spec;
  const problems = spec ? checkAll(specTexts(spec), data.ignored) : [];
  const run = useMutation({
    mutationFn: async () => {
      if (!spec) throw new Error("Chưa có nội dung");
      await document.fonts.ready;
      const form = new FormData();
      for (const [i, node] of refs.current.entries()) {
        if (!node || i >= spec.slides.length) continue;
        setProgress(`Đang dựng ảnh ${i + 1}/${spec.slides.length}`);
        // Every photo is /api/media?p=…; without the query in the cache key all slides would get the first photo.
        const blob = await toBlob(node, { width: W, height: H, pixelRatio: 1, cacheBust: true, includeQueryParams: true });
        if (!blob) throw new Error(`Không dựng được slide ${i + 1}`);
        form.append("files", blob, `${String(i + 1).padStart(2, "0")}.png`);
      }
      setProgress("Đang lưu…");
      return carouselApi.exportSlides(data.id, form);
    },
    onSuccess: () => toast("Đã xuất bộ ảnh."),
    onError: (e) => toast(e.message, "error"),
    onSettled: () => setProgress(null),
  });

  if (!spec) return <Callout kind="info">Chưa có nội dung để xuất.</Callout>;
  const pngs = data.exportFiles.filter((f) => f.endsWith(".png"));
  const zip = data.exportFiles.find((f) => f.endsWith(".zip"));
  const tags = spec.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ");

  return (
    <div className="space-y-4">
      {problems.length > 0 && (
        <Callout kind="error" title={`Còn ${problems.length} chỗ phạm quy tắc`}>
          Sửa ở bước Nội dung trước khi xuất.
        </Callout>
      )}
      <section className="card flex flex-wrap items-center gap-3 p-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold">Xuất bộ ảnh 1080×1920</h2>
          <p className="text-xs text-fg-muted">{data.exportedAt ? `Xuất lần cuối ${when(data.exportedAt).ago}. Xuất lại sẽ ghi đè.` : "Ảnh PNG, caption, bình luận ghim và link (để bạn tự dùng) được gom vào một file zip."}</p>
          {progress && (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-brand-600">
              <LoaderCircle size={13} className="animate-spin" />
              {progress}
            </p>
          )}
        </div>
        <button className="btn btn-primary h-11 px-5" disabled={problems.length > 0 || run.isPending} onClick={() => run.mutate()}>
          <ImageDown size={16} />
          {data.exportedAt ? "Xuất lại" : "Xuất ảnh"}
        </button>
        {zip && data.exportDir && (
          <a className="btn h-11" href={media(`${data.exportDir}/${zip}`)} download>
            <Download size={15} />
            Tải zip
          </a>
        )}
      </section>

      {pngs.length > 0 && data.exportDir && (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {pngs.map((f) => (
            <a key={f} href={media(`${data.exportDir}/${f}`)} target="_blank" rel="noreferrer" className="shrink-0">
              <img src={`${media(`${data.exportDir}/${f}`)}&t=${data.exportedAt}`} alt={f} className="h-80 rounded-xl border border-line" />
            </a>
          ))}
        </div>
      )}

      <section className="card space-y-3 p-5 text-[13px]">
        <div className="flex items-start gap-2">
          <p className="flex-1 whitespace-pre-wrap">
            {spec.caption}
            {"\n\n"}
            <span className="text-brand-600">{tags}</span>
          </p>
          <button className="btn h-8" onClick={() => void copy(`${spec.caption}\n\n${tags}`, "caption")}>
            <Copy size={13} />
            Copy caption
          </button>
        </div>
        <div className="flex items-start gap-2 border-t border-line pt-3">
          <p className="flex-1 whitespace-pre-wrap text-fg-2">Bình luận ghim: {spec.pinned}</p>
          <button className="btn h-8" onClick={() => void copy(spec.pinned, "bình luận ghim")}>
            <Copy size={13} />
            Copy
          </button>
        </div>
      </section>

      {/* Full-size canvases off screen: what gets snapshotted. */}
      <div aria-hidden style={{ position: "fixed", left: -20000, top: 0, pointerEvents: "none" }}>
        {spec.slides.map((slide, i) => (
          <SlideCanvas key={i} ref={(el) => void (refs.current[i] = el)} slide={slide} ctx={{ ...ctx, index: i, total: spec.slides.length }} />
        ))}
      </div>
    </div>
  );
}

// ───────────────────────── Page ─────────────────────────

export function CarouselWorkspace() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { data, error, refetch } = useQuery({ queryKey: ["carousel", id], queryFn: () => carouselApi.one(id) });
  const ctx = useContext(data);
  const [tab, setTab] = useState<CarouselStage | null>(null);
  // A finished step moves the carousel on; follow it rather than stay on the step the user last clicked.
  const [seenStage, setSeenStage] = useState(data?.stage);
  if (seenStage !== data?.stage) {
    setSeenStage(data?.stage);
    setTab(null);
  }
  const remove = useMutation({ mutationFn: () => carouselApi.remove(id), onSuccess: () => navigate("/carousel/list"), onError: (e) => toast(e.message, "error") });
  const retry = useMutation({ mutationFn: (jobId: number) => api.retry(jobId) });

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data || !ctx) return <div className="skeleton h-96 rounded-card" />;
  const current = tab ?? data.stage;
  const reached = STAGES.findIndex((s) => s.key === data.stage);
  const live = liveJobs(data.jobs);
  const failed = data.jobs.find((j) => j.status === "failed" || j.status === "interrupted");
  const laterDone = failed && data.jobs.some((j) => j.id > failed.id && j.step === failed.step && j.status === "done");

  return (
    <div className="space-y-5">
      <PageHeader
        crumb={`#${data.id}`}
        parent={{ to: "/carousel/list", label: "Carousel" }}
        title={data.title}
        description={
          <>
            <Badge tone="violet">{IDEA_FORMATS[data.format]}</Badge> <span className="ml-1">{data.idea.angle}</span>
          </>
        }
        actions={
          <button
            className="btn h-9"
            onClick={() => {
              if (confirm("Xoá carousel này? Hồ sơ sản phẩm vẫn được giữ.")) remove.mutate();
            }}
          >
            <Trash2 size={14} />
            Xoá
          </button>
        }
      />

      <nav className="flex flex-wrap gap-2" aria-label="Các bước">
        {STAGES.map((s, i) => (
          <button
            key={s.key}
            disabled={i > reached && !(s.key === "export" && data.spec)}
            onClick={() => setTab(s.key)}
            className={`flex h-10 items-center gap-2 rounded-xl border px-4 text-[13px] font-semibold transition disabled:opacity-40 ${
              current === s.key ? "border-brand-300 bg-brand-50 text-brand-700 dark:border-brand-500/40 dark:bg-brand-500/15 dark:text-brand-200" : "border-line bg-surface text-fg-2 hover:text-fg"
            }`}
          >
            <span className={`flex size-5 items-center justify-center rounded-full text-[11px] ${i < reached ? "bg-emerald-500 text-white" : "bg-surface-2"}`}>{i < reached ? <Check size={12} /> : i + 1}</span>
            {s.label}
          </button>
        ))}
      </nav>

      {live.length > 0 && (
        <Callout kind="info" title={`Đang chạy: ${STEP_LABELS[live.find((j) => j.status === "running")?.step ?? live[0]!.step] ?? ""}`}>
          {live.length > 1 ? `Còn ${live.length - 1} bước đang chờ. ` : ""}Trang tự cập nhật khi xong.
        </Callout>
      )}
      {failed && !laterDone && !live.length && (
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <Callout kind="error" title={`${STEP_LABELS[failed.step] ?? failed.step} lỗi`}>
              {failed.error}
            </Callout>
          </div>
          <button className="btn h-9" onClick={() => retry.mutate(failed.id)}>
            <RotateCw size={14} />
            Chạy lại
          </button>
        </div>
      )}

      {current === "profiles" && <ProfilesStep data={data} />}
      {current === "hooks" && <HooksStep data={data} />}
      {current === "slides" && <SlidesStep data={data} ctx={ctx} />}
      {current === "export" && <ExportStep data={data} ctx={ctx} />}

      {data.jobs.length > 0 && (
        <Disclosure label="Tiến trình chi tiết">
          <Steps jobs={data.jobs.slice(0, 15).reverse()} />
        </Disclosure>
      )}
      <p className="text-center text-[11px] text-fg-muted">
        <BookOpenText size={11} className="mr-1 inline" />
        Mục tiêu bài: {data.idea.followReason}{" "}
        <Link to="/carousel" className="underline underline-offset-2">
          Về danh sách ý tưởng
        </Link>
      </p>
      {!data.spec && current === "export" && (
        <p className="text-xs text-fg-muted">
          <TriangleAlert size={12} className="mr-1 inline" />
          Chưa có nội dung.
        </p>
      )}
    </div>
  );
}
