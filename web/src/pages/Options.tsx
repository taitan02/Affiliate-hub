import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, ExternalLink, Film, ListChecks, LoaderCircle, MessagesSquare, Mic, Music2, Package, Plus, RefreshCw, Rocket, RotateCcw, Search, Sparkles, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { CONCEPTS, contentIdBlocks, OPENING_KINDS, variantLabel, type OpeningKind, type Scene, type Selection, type Track, type VariantUse, type VoiceOption } from "@shared/contract";
import { api, media, type RunDetail } from "../api";
import { AddTrack } from "../components/AddTrack";
import { PixabayDiscover } from "../components/Discover";
import { AbandonRun } from "../components/Lifecycle";
import { trackName } from "../components/Variants";
import { AudioPlayer, Badge, Callout, PageHeader, RadioCard, Section, Segmented, Switch } from "../components/ui";

type Look = Pick<Selection, "style" | "titleFont" | "captionMode">;

const LOOKS: { key: keyof Look; title: string; options: { value: string; label: string; swatch: string }[] }[] = [
  {
    key: "style",
    title: "Phong cách",
    options: [
      { value: "cinematic", label: "Điện ảnh", swatch: "from-slate-900 via-slate-700 to-amber-500" },
      { value: "sale", label: "Khuyến mãi", swatch: "from-rose-500 via-orange-500 to-amber-400" },
      { value: "minimal", label: "Tối giản", swatch: "from-slate-100 via-white to-slate-200" },
      { value: "unbox", label: "Mở hộp", swatch: "from-cyan-500 via-blue-500 to-brand-500" },
    ],
  },
  {
    key: "titleFont",
    title: "Font tiêu đề",
    options: [
      { value: "inter", label: "Inter", swatch: "from-slate-700 to-slate-900" },
      { value: "bevietnam", label: "Be Vietnam", swatch: "from-brand-500 to-violet-600" },
    ],
  },
  {
    key: "captionMode",
    title: "Phụ đề",
    options: [
      { value: "chunk", label: "Từng cụm", swatch: "from-emerald-400 to-cyan-500" },
      { value: "karaoke", label: "Karaoke", swatch: "from-pink-500 to-violet-600" },
      { value: "none", label: "Không sub", swatch: "from-slate-500 to-slate-700" },
    ],
  },
];

const OPENING_ICON: Record<OpeningKind, LucideIcon> = { footage: Film, checklist: ListChecks, chat: MessagesSquare, search: Search };

const PAGE = 4;
const PROVIDER_LABEL: Record<VoiceOption["provider"], string> = { kokoro: "Kokoro", vieneu: "VieNeu", edge: "Edge" };
type Brighten = NonNullable<Selection["brighten"]>;
const BRIGHTEN: { key: Brighten; label: string; hint: string }[] = [
  { key: "auto", label: "Tự động", hint: "Chỉ đoạn tối, đoạn đủ sáng giữ nguyên" },
  { key: "off", label: "Tắt", hint: "Giữ nguyên độ sáng footage" },
  { key: "strong", label: "Mạnh", hint: "Sáng hơn Tự động, vẫn theo từng đoạn" },
];
const STEP_IDS = ["s-hook", "s-audio", "s-music", "s-script", "s-look"] as const;
type StepId = (typeof STEP_IDS)[number];

// The step being read is the first one whose top part sits in the band just under the sticky step bar.
function useActiveStep() {
  const [active, setActive] = useState<StepId>(STEP_IDS[0]);
  useEffect(() => {
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.add(e.target.id);
          else visible.delete(e.target.id);
        }
        const first = STEP_IDS.find((id) => visible.has(id));
        if (first) setActive(first);
      },
      { rootMargin: "-170px 0px -55% 0px" },
    );
    for (const id of STEP_IDS) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);
  return active;
}

const textOf = (scene: Scene, key: string) => (typeof scene[key] === "string" ? scene[key] : "");
const labelOf = (key: keyof Look, value: string) => LOOKS.find((l) => l.key === key)!.options.find((o) => o.value === value)?.label ?? value;

export function Options({ run }: { run: RunDetail }) {
  const navigate = useNavigate();
  const analysis = run.analysis!;
  const usedIn = (match: (u: VariantUse) => boolean) => run.used.filter((u) => u.chosen && match(u)).map((u) => variantLabel(run.productId, u.variantId));
  const usedTag = (labels: string[]) => labels.length > 0 && <span className="mt-1 block text-[11px] font-medium text-fg-muted">Đã dùng ở {labels.join(", ")}</span>;
  // Dimmed, not hidden: an earlier variant's choice is still allowed.
  const dim = (labels: string[], selected: boolean) => (labels.length > 0 && !selected ? "opacity-60" : "");
  const tracks = useQuery({ queryKey: ["tracks"], queryFn: api.tracks });
  // Saved on the run, so a refetch from live updates never asks Claude again.
  const music = useMutation({ mutationFn: () => api.suggestMusic(run.id) });
  const { mutate: suggest } = music;
  const hasTracks = !!tracks.data?.length;
  useEffect(() => {
    if (!run.music && hasTracks && music.isIdle) suggest();
  }, [run.music, hasTracks, music.isIdle, suggest]);
  const [more, setMore] = useState(PAGE);
  const [showAll, setShowAll] = useState(false);
  const [hookId, setHookId] = useState((analysis.hooks.find((h) => h.recommended) ?? analysis.hooks[0]!).id);
  const [opening, setOpening] = useState<OpeningKind>(() => OPENING_KINDS.find((k) => !run.used.some((u) => u.opening === k)) ?? "footage");
  const [audio, setAudio] = useState<Selection["audio"]>("voice");
  const [voiceName, setVoiceName] = useState(() => (run.voices.find((v) => !run.used.some((u) => u.voice === v.name)) ?? run.voices[0])?.name);
  const queryClient = useQueryClient();
  const catalog = useQuery({ queryKey: ["voices"], queryFn: api.voices });
  const addVoice = useMutation({
    mutationFn: (v: VoiceOption) => api.addVoice(run.id, v),
    onSuccess: (v) => {
      setVoiceName(v.name);
      return queryClient.invalidateQueries({ queryKey: ["run"] });
    },
  });
  const [trackFile, setTrackFile] = useState<string>();
  const [look, setLook] = useState<Look>({ style: "cinematic", titleFont: "inter", captionMode: "chunk" });
  const [upscale, setUpscale] = useState(true);
  const [brighten, setBrighten] = useState<Brighten>("auto");
  const [outro, setOutro] = useState(true);
  const [edits, setEdits] = useState<Record<string, Scene[]>>({});
  const active = useActiveStep();
  const [feedback, setFeedback] = useState("");
  const reanalyze = useMutation({ mutationFn: () => api.reanalyze(run.id, feedback), onSuccess: () => navigate(0) });

  const hook = analysis.hooks.find((h) => h.id === hookId)!;
  const openings = audio === "music" ? [] : hook.openings;
  const editKey = `${hookId}/${audio}/${opening}`;
  const first = hook.openings.find((o) => o.kind === opening)?.scene;
  const base = audio === "music" ? analysis.musicScenes : first ? [first, ...hook.scenes] : hook.scenes;
  const scenes = edits[editKey] ?? base;
  const fields = audio === "music" ? (["text", "sub"] as const) : (["voice", "caption"] as const);
  const fieldLabels = audio === "music" ? ["Chữ trên hình", "Dòng phụ"] : ["Lời đọc", "Phụ đề"];

  const setField = (index: number, key: string, value: string) =>
    setEdits({
      ...edits,
      [editKey]: scenes.map((s, i) => {
        if (i !== index) return s;
        const next = { ...s, [key]: value };
        if (key === "caption" && !value) delete next.caption;
        return next;
      }),
    });
  const resetScenes = () => {
    const next = { ...edits };
    delete next[editKey];
    setEdits(next);
  };

  const scenesJson = JSON.stringify(scenes);
  const upscaleSeconds = (run.inputs?.clips ?? [])
    .filter((c) => scenesJson.includes(`footage/${c.slug}.mp4`) && Math.min(c.width, c.height) < 1080)
    .reduce((sum, c) => sum + c.duration * 40, 0);
  const upscaleMinutes = Math.ceil(upscaleSeconds / 60);

  const voice = run.voices.find((v) => v.name === voiceName);
  const moreVoices = (catalog.data ?? []).filter((c) => !run.voices.some((v) => v.provider === c.provider && v.name === c.name));
  const track = tracks.data?.find((t) => t.file === trackFile);
  const blockContentId = contentIdBlocks(analysis);
  // The run is refetched after every write, so it carries later Pixabay finds that an older mutation result lacks.
  const suggestions = run.music ?? music.data;
  const byFile = new Map(tracks.data?.map((t) => [t.file, t]));
  // Picks whose file is gone (its product was deleted) drop out.
  const picks =
    suggestions?.picks.flatMap(({ file, reason }) => {
      const t = byFile.get(file);
      return t ? [{ track: t, reason }] : [];
    }) ?? [];
  const shownPicks = picks.slice(0, more);
  const rest = tracks.data?.filter((t) => !shownPicks.some((p) => p.track.file === t.file)) ?? [];
  const unranked = suggestions ? (tracks.data?.filter((t) => !suggestions.ranked.includes(t.file)).length ?? 0) : 0;
  // A track picked from the full library or just uploaded stays visible next to the suggestions.
  const pinned = track && !showAll && !shownPicks.some((p) => p.track.file === track.file) ? track : undefined;
  const trackCard = (t: Track, reason?: string) => {
    const used = usedIn((u) => !!u.track && trackName(u.track) === trackName(t.file));
    return (
      <RadioCard key={t.file} selected={t.file === trackFile} onSelect={() => setTrackFile(t.file)} className={`py-3 ${dim(used, t.file === trackFile)}`}>
        <span className="block truncate pr-7 font-semibold">{t.title}</span>
        {usedTag(used)}
        {blockContentId && t.contentId && (
          <span className="mt-0.5 block text-xs text-rose-600 dark:text-rose-400">Content ID: YouTube chặn Shorts dài hơn 1 phút</span>
        )}
        {reason && (
          <span className="mt-0.5 flex items-center gap-1 text-xs text-brand-600 dark:text-brand-300">
            <Sparkles size={11} className="shrink-0" /> <span className="truncate">{reason}</span>
          </span>
        )}
        <AudioPlayer src={media(t.file)} label={t.title} preload="none" onPlay={() => setTrackFile(t.file)} />
      </RadioCard>
    );
  };
  // Once Pixabay turned up fresh tracks, the library suggestions collapse so the new ones stand out.
  const hasDiscovered = !!suggestions?.discovered?.length;
  const libraryBlock = (
    <>
      <div role="radiogroup" aria-label="Nhạc gợi ý từ thư viện" className="grid gap-3 lg:grid-cols-2">
        {!suggestions && music.isPending
          ? Array.from({ length: PAGE }, (_, i) => <div key={i} className="skeleton h-[92px] rounded-card" />)
          : shownPicks.map((p) => trackCard(p.track, p.reason))}
      </div>
      {!suggestions && music.isPending && (
        <p className="mt-3 flex items-center gap-2 text-xs text-fg-muted">
          <LoaderCircle size={13} className="animate-spin" /> Claude đang chọn nhạc hợp với sản phẩm…
        </p>
      )}
      {music.error && (
        <div className="mt-3">
          <Callout kind="error" title="Chưa gợi ý được nhạc">
            {music.error.message}{" "}
            <button className="cursor-pointer font-semibold underline underline-offset-2" onClick={() => suggest()}>Thử lại</button>
          </Callout>
        </div>
      )}
      {suggestions && picks.length === 0 && <p className="mt-3 text-xs text-fg-muted">Claude không thấy bài nào trong thư viện hợp với sản phẩm này.</p>}
      {!!tracks.data?.length && (
        <div className="mt-4 flex flex-wrap gap-2">
          {more < picks.length && (
            <button className="btn" onClick={() => setMore(more + PAGE)}>
              <Plus size={15} /> Lấy thêm ({picks.length - more} bài gợi ý)
            </button>
          )}
          <button className="btn" onClick={() => setShowAll(!showAll)} aria-expanded={showAll}>
            <ChevronDown size={15} className={`transition-transform ${showAll ? "rotate-180" : ""}`} />
            {showAll ? "Ẩn" : "Xem"} cả thư viện ({rest.length} bài)
          </button>
        </div>
      )}
      {showAll && <div className="mt-3 grid animate-slide-up gap-3 lg:grid-cols-2">{rest.map((t) => trackCard(t))}</div>}
    </>
  );
  const submit = useMutation({
    mutationFn: () =>
      api.submit(run.id, {
        hookId,
        opening,
        audio,
        voice: voice && { provider: voice.provider, name: voice.name, rate: voice.rate },
        trackFile,
        ...look,
        upscale,
        brighten,
        outro,
        scenes: edits[editKey],
      }),
    onSuccess: () => navigate(0),
  });

  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const summary: { id: string; label: string; value: string }[] = [
    { id: "s-hook", label: "Hook", value: hook.angle },
    ...(audio === "voice"
      ? [
          { id: "s-audio", label: "Mở đầu", value: hook.openings.find((o) => o.kind === opening)?.label ?? opening },
          { id: "s-audio", label: "Giọng", value: voice?.label ?? "Chưa có giọng" },
        ]
      : [{ id: "s-audio", label: "Âm thanh", value: "Chỉ nhạc" }]),
    { id: "s-music", label: "Nhạc nền", value: track?.title ?? "Không dùng" },
    { id: "s-script", label: "Kịch bản", value: `${scenes.length} cảnh${edits[editKey] ? ", đã sửa" : ""}` },
    { id: "s-look", label: "Hiển thị", value: `${labelOf("style", look.style)} · ${labelOf("captionMode", look.captionMode)}` },
  ];

  const steps: Record<StepId, { title: string; value: string }> = {
    "s-hook": { title: "Hook", value: hook.angle },
    "s-audio": { title: "Âm thanh", value: audio === "voice" ? (voice?.label ?? "Chưa có giọng") : "Chỉ nhạc" },
    "s-music": { title: "Nhạc nền", value: track?.title ?? "Không dùng" },
    "s-script": { title: "Kịch bản", value: `${scenes.length} cảnh${edits[editKey] ? ", đã sửa" : ""}` },
    "s-look": { title: "Hiển thị", value: `${labelOf("style", look.style)} · ${labelOf("captionMode", look.captionMode)}` },
  };
  const activeIndex = STEP_IDS.indexOf(active);

  const submitButton = (
    <button className="btn btn-primary h-11 w-full text-sm" onClick={() => submit.mutate()} disabled={submit.isPending}>
      {submit.isPending ? <LoaderCircle size={17} className="animate-spin" /> : <Rocket size={17} />}
      {submit.isPending ? "Đang gửi…" : "Bắt đầu sản xuất"}
    </button>
  );
  const upscaleRow = upscaleMinutes > 0 && (
    <label className="flex items-center justify-between gap-3 text-[13px]">
      <span>
        Upscale clip độ phân giải thấp
        <span className="block text-xs text-fg-muted">Thêm khoảng {upscaleMinutes} phút</span>
      </span>
      <Switch on={upscale} onChange={setUpscale} label="Upscale clip độ phân giải thấp" />
    </label>
  );
  // Only the voiced composition carries the channel end screen.
  const outroRow = audio === "voice" && (
    <label className="flex items-center justify-between gap-3 text-[13px]">
      <span>
        Màn kết theo dõi kênh
        <span className="block text-xs text-fg-muted">{outro ? "Thêm khoảng 3 giây sau cảnh cuối" : "Video dừng ở cảnh cuối"}</span>
      </span>
      <Switch on={outro} onChange={setOutro} label="Màn kết theo dõi kênh" />
    </label>
  );
  const brightenRow = (
    <div className="space-y-2 text-[13px]">
      <p>
        Tăng sáng
        <span className="block text-xs text-fg-muted">{BRIGHTEN.find((b) => b.key === brighten)!.hint}</span>
      </p>
      <Segmented label="Tăng sáng" items={BRIGHTEN} value={brighten} onChange={setBrighten} />
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        crumb={run.productId}
        title={`Chọn cấu hình video${run.variantId && run.variantId !== run.productId ? ` · ${variantLabel(run.productId, run.variantId)}` : ""}`}
        description={`${analysis.product.name} · ${analysis.product.brand}. Chọn từ trên xuống, xong bấm Bắt đầu sản xuất.`}
        actions={<AbandonRun run={run} />}
      />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          <nav aria-label="Các bước" className="card sticky top-20 z-10 flex gap-1 overflow-x-auto p-1.5 shadow-card-hover">
            {STEP_IDS.map((id, i) => {
              const on = i === activeIndex;
              const past = i < activeIndex;
              return (
                <button
                  key={id}
                  onClick={() => jump(id)}
                  aria-current={on ? "step" : undefined}
                  className={`flex min-w-36 shrink-0 cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2 text-left transition-colors lg:min-w-0 lg:flex-1 lg:shrink ${on ? "bg-brand-50 dark:bg-brand-500/15" : "hover:bg-surface-2"}`}
                >
                  <span
                    className={`flex size-6 shrink-0 items-center justify-center rounded-md text-[11px] font-bold transition-colors ${
                      on ? "bg-linear-to-br from-brand-500 to-violet-600 text-white shadow-brand" : past ? "bg-brand-100 text-brand-700 dark:bg-brand-500/20 dark:text-brand-200" : "bg-surface-2 text-fg-muted"
                    }`}
                  >
                    {past ? <Check size={13} strokeWidth={2.5} /> : String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="min-w-0">
                    <span className={`block text-xs font-semibold ${on ? "text-brand-700 dark:text-brand-200" : ""}`}>{steps[id].title}</span>
                    <span key={steps[id].value} className="block animate-fade-in truncate text-[11px] text-fg-muted">{steps[id].value}</span>
                  </span>
                </button>
              );
            })}
          </nav>

          {analysis.product.missing.length > 0 && (
            <Callout kind="warning" title={`${analysis.product.missing.length} thông tin cần bổ sung`}>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {analysis.product.missing.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </Callout>
          )}

          <details className="group card px-5 py-4" open={analysis.product.missing.length > 0}>
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[13px] font-semibold text-fg-2">
              <ChevronDown size={15} className="transition-transform group-open:rotate-180" />
              Chưa ưng kết quả? Bổ sung thông tin để phân tích lại
            </summary>
            <div className="mt-3 space-y-3">
              <textarea
                aria-label="Thông tin cần phân tích lại"
                className="input min-h-24 resize-y leading-5"
                value={feedback}
                placeholder="VD: giá 299k, pin 20 giờ; hook vui hơn, nhắm dân văn phòng; bỏ clip có tay cầm bị rung"
                onChange={(e) => setFeedback(e.target.value)}
              />
              <p className="text-xs text-fg-muted">Claude đọc lại kết quả lần này cùng góp ý, giữ phần không bị nhắc tới. Giọng mẫu và nhạc gợi ý cũng làm lại theo hook mới.</p>
              {reanalyze.error && <Callout kind="error">{reanalyze.error.message}</Callout>}
              <button className="btn" onClick={() => reanalyze.mutate()} disabled={!feedback.trim() || reanalyze.isPending}>
                <RefreshCw size={15} className={reanalyze.isPending ? "animate-spin" : ""} />
                Phân tích lại
              </button>
            </div>
          </details>

          <Section id="s-hook" step={1} title="Hook và kịch bản" hint="Câu mở đầu quyết định người xem có ở lại hay không.">
            {run.used.length > 0 && (
              <div className="mb-4 rounded-xl bg-surface-2 p-3 text-xs">
                <p className="mb-1 font-semibold text-fg-2">Hook của các biến thể khác (Claude đã được dặn tránh)</p>
                <ul className="space-y-0.5 text-fg-muted">
                  {run.used.map((u) => (
                    <li key={u.variantId}>
                      <b className="text-fg-2">{variantLabel(run.productId, u.variantId)}</b>
                      {u.chosen ? ": " : " (đang chọn): "}
                      {u.hooks.map((h) => `${h.angle ? `${h.angle}, ` : ""}"${h.line}"${h.concept ? ` (${CONCEPTS[h.concept]})` : ""}`).join(" · ")}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div role="radiogroup" aria-label="Hook" className="grid gap-3 lg:grid-cols-2">
              {analysis.hooks.map((h) => (
                <RadioCard key={h.id} selected={h.id === hookId} onSelect={() => setHookId(h.id)}>
                  <div className="mb-1.5 flex flex-wrap items-center gap-2 pr-7">
                    <span className="text-xs font-semibold text-brand-600 dark:text-brand-300">{h.angle}</span>
                    {h.recommended && <Badge tone="emerald">Khuyên dùng</Badge>}
                  </div>
                  <p className="text-sm leading-[22px] font-semibold">"{h.line}"</p>
                  <p className="mt-1 text-xs text-fg-muted">{h.summary}</p>
                  {h.concept && (
                    <p className="mt-2 text-xs text-fg-muted">
                      <b className="text-fg-2">{CONCEPTS[h.concept.kind]}</b>: {h.concept.thread}
                    </p>
                  )}
                </RadioCard>
              ))}
            </div>
          </Section>

          <Section id="s-audio" step={2} title="Âm thanh">
            <div role="radiogroup" aria-label="Âm thanh" className="mb-5 grid grid-cols-2 gap-3">
              {([
                ["voice", Mic, "Có giọng đọc", "AI đọc lời theo kịch bản"],
                ["music", Music2, "Chỉ nhạc", "Chữ trên hình, không lời đọc"],
              ] as const).map(([value, Icon, title, hint]) => (
                <RadioCard key={value} selected={audio === value} onSelect={() => setAudio(value)} className="flex items-center gap-3">
                  <span className={`flex size-10 shrink-0 items-center justify-center rounded-[10px] transition-colors ${audio === value ? "bg-brand-500 text-white" : "bg-surface-2 text-fg-2"}`}>
                    <Icon size={19} />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold">{title}</span>
                    <span className="text-xs text-fg-muted">{hint}</span>
                  </span>
                </RadioCard>
              ))}
            </div>

            {audio === "voice" && (
              <div className="animate-slide-up space-y-5">
                <div>
                  <h3 className="label">Cảnh mở đầu</h3>
                  <div role="radiogroup" aria-label="Cảnh mở đầu" className="grid gap-3 lg:grid-cols-2">
                    {openings.map((o) => {
                      const Icon = OPENING_ICON[o.kind];
                      const used = usedIn((u) => u.opening === o.kind);
                      return (
                        <RadioCard key={o.kind} selected={o.kind === opening} onSelect={() => setOpening(o.kind)} className={`flex gap-3 ${dim(used, o.kind === opening)}`}>
                          <Icon size={18} className="mt-0.5 shrink-0 text-cyan-600 dark:text-cyan-400" />
                          <span className="pr-6">
                            <span className="block font-semibold">{o.label}</span>
                            <span className="text-xs text-fg-muted">{o.draft}</span>
                            {usedTag(used)}
                          </span>
                        </RadioCard>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <h3 className="label">Giọng đọc</h3>
                  <div role="radiogroup" aria-label="Giọng đọc" className="grid gap-3 lg:grid-cols-2">
                    {run.voices.map((v) => {
                      const used = usedIn((u) => u.voice === v.name);
                      const selected = v.name === voiceName;
                      return (
                        <RadioCard key={v.name} selected={selected} onSelect={() => setVoiceName(v.name)} className={`py-3 ${dim(used, selected)}`}>
                          <span className="pr-7 font-semibold">{v.label}</span>
                          {usedTag(used)}
                          {v.sample ? (
                            <AudioPlayer src={media(v.sample)} label={v.label} onPlay={() => setVoiceName(v.name)} />
                          ) : (
                            <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">Không sinh được mẫu nghe thử</p>
                          )}
                        </RadioCard>
                      );
                    })}
                  </div>
                  {moreVoices.length > 0 && (
                    <details className="group mt-3 rounded-card border border-line bg-surface px-4 py-3">
                      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[13px] font-semibold text-fg-2">
                        <ChevronDown size={15} className="transition-transform group-open:rotate-180" />
                        Thêm giọng ({moreVoices.length})
                        <span className="font-normal text-fg-muted">· bấm để tạo mẫu nghe thử</span>
                      </summary>
                      {(["kokoro", "vieneu", "edge"] as const).map((provider) => {
                        const group = moreVoices.filter((v) => v.provider === provider);
                        return (
                          group.length > 0 && (
                            <div key={provider} className="mt-3">
                              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-fg-muted">{PROVIDER_LABEL[provider]}</p>
                              <div className="flex flex-wrap gap-2">
                                {group.map((v) => {
                                  const pending = addVoice.isPending && addVoice.variables.name === v.name;
                                  return (
                                    <button key={v.name} className="btn h-8 px-2.5 text-xs" onClick={() => addVoice.mutate(v)} disabled={addVoice.isPending}>
                                      {pending ? <LoaderCircle size={13} className="animate-spin" /> : <Plus size={13} />}
                                      {v.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )
                        );
                      })}
                      {addVoice.error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{addVoice.error.message}</p>}
                    </details>
                  )}
                </div>
              </div>
            )}
          </Section>

          <Section
            id="s-music"
            step={3}
            title={audio === "voice" ? "Nhạc nền (tuỳ chọn)" : "Nhạc nền"}
            hint="Claude gợi ý theo sản phẩm, chỉ dựa vào tên bài. Chỉ một bài phát cùng lúc khi nghe thử."
            aside={
              suggestions && (
                <button className="btn h-8 px-2.5 text-xs" onClick={() => suggest()} disabled={music.isPending}>
                  <RefreshCw size={13} className={music.isPending ? "animate-spin" : ""} />
                  Xếp lại
                </button>
              )
            }
          >
            {unranked > 0 && (
              <p className="mb-3 text-xs text-fg-muted">{unranked} bài mới thêm chưa được xếp. Bấm Xếp lại để Claude xem cả các bài này.</p>
            )}
            <div role="radiogroup" aria-label="Nhạc nền" className="grid gap-3 lg:grid-cols-2">
              {audio === "voice" && (
                <RadioCard selected={!trackFile} onSelect={() => setTrackFile(undefined)} className="flex items-center py-3">
                  <span className="font-semibold">Không dùng nhạc</span>
                </RadioCard>
              )}
              {pinned && trackCard(pinned)}
            </div>
            {hasDiscovered ? (
              <details className="group mt-3 rounded-card border border-line bg-surface px-4 py-3">
                <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[13px] font-semibold text-fg-2">
                  <ChevronDown size={15} className="transition-transform group-open:rotate-180" />
                  {picks.length} bài gợi ý từ thư viện
                </summary>
                <div className="mt-3">{libraryBlock}</div>
              </details>
            ) : (
              <div className="mt-3">{libraryBlock}</div>
            )}

            {tracks.data && (tracks.data.length === 0 || (suggestions && more >= picks.length) || !!suggestions?.discovered?.length) && (
              <div className="mt-5 rounded-card border border-dashed border-line p-4">
                <p className="text-[13px] font-semibold">{tracks.data.length === 0 ? "Thư viện trống. Tìm nhạc trên Pixabay" : "Chưa ưng bài nào? Tìm bài mới trên Pixabay"}</p>
                <p className="mb-3 text-xs text-fg-muted">Claude đọc kết quả tìm, chọn bài hợp với sản phẩm. Nghe thử rồi bấm Thêm và chọn: bài vào thư viện và được chọn luôn cho video này.</p>
                <PixabayDiscover
                  runId={run.id}
                  keywords={suggestions?.keywords ?? []}
                  discovered={suggestions?.discovered ?? []}
                  library={tracks.data}
                  blockContentId={blockContentId}
                  onAdded={setTrackFile}
                />
                <details className="group mt-4">
                  <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-semibold text-fg-2">
                    <ChevronDown size={14} className="transition-transform group-open:rotate-180" />
                    Tự tìm và thêm file
                  </summary>
                  <div className="mt-3">
                    {!!suggestions?.keywords.length && (
                      <div className="mb-4 flex flex-wrap gap-2">
                        {suggestions.keywords.map((k) => (
                          <a
                            key={k}
                            href={`https://pixabay.com/music/search/${encodeURIComponent(k)}/`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 text-xs font-medium transition-colors hover:border-pink-300 hover:text-pink-700 dark:hover:border-pink-500/50 dark:hover:text-pink-300"
                          >
                            <Search size={12} /> {k} <ExternalLink size={11} className="text-fg-muted" />
                          </a>
                        ))}
                      </div>
                    )}
                    <AddTrack onAdded={setTrackFile} />
                  </div>
                </details>
              </div>
            )}
          </Section>

          <Section
            id="s-script"
            step={4}
            title={`Kịch bản · ${scenes.length} cảnh`}
            hint="Sửa trực tiếp; bản sửa giữ riêng cho từng tổ hợp hook, âm thanh và mở đầu."
            aside={
              edits[editKey] && (
                <button className="btn h-8 px-2.5 text-xs" onClick={resetScenes}>
                  <RotateCcw size={13} />
                  Khôi phục bản gốc
                </button>
              )
            }
          >
            <div className="mb-2 hidden grid-cols-[88px_1fr_1fr] gap-3 text-xs font-semibold text-fg-2 lg:grid">
              <span />
              {fieldLabels.map((l) => <span key={l}>{l}</span>)}
            </div>
            <div className="divide-y divide-line-subtle">
              {scenes.map((scene, i) => (
                <div key={`${editKey}-${scene.id}`} className="grid gap-3 py-3 first:pt-0 last:pb-0 lg:grid-cols-[88px_1fr_1fr]">
                  <div className="flex items-center gap-2 lg:flex-col lg:items-start lg:gap-1">
                    <span className="font-mono text-xs font-semibold text-brand-600 dark:text-brand-300">{String(i + 1).padStart(2, "0")}</span>
                    <span className="truncate font-mono text-[11px] text-fg-muted">{scene.id}</span>
                  </div>
                  {fields.map((key, f) => (
                    <textarea
                      key={key}
                      aria-label={`${fieldLabels[f]} cảnh ${i + 1}`}
                      className="input min-h-18 resize-y leading-5"
                      value={textOf(scene, key)}
                      placeholder={key === "caption" ? "Để trống nếu giống lời đọc" : ""}
                      onChange={(e) => setField(i, key, e.target.value)}
                    />
                  ))}
                </div>
              ))}
            </div>
          </Section>

          <Section id="s-look" step={5} title="Phong cách hiển thị">
            <div className="space-y-4">
              {LOOKS.map(({ key, title, options }) => (
                <div key={key}>
                  <h3 className="label">{title}</h3>
                  <div role="radiogroup" aria-label={title} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {options.map((o) => (
                      <RadioCard key={o.value} selected={look[key] === o.value} onSelect={() => setLook({ ...look, [key]: o.value })} className="p-2.5">
                        <span className={`mb-2 block h-12 rounded-lg border border-black/5 bg-linear-to-br ${o.swatch}`} />
                        <span className="block px-0.5 font-semibold">{o.label}</span>
                      </RadioCard>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Section>

          <div className="card sticky bottom-4 z-10 space-y-3 p-4 shadow-card-hover xl:hidden">
            {upscaleRow}
            {brightenRow}
            {outroRow}
            {submit.error && <Callout kind="error">{submit.error.message}</Callout>}
            {submitButton}
          </div>
        </div>

        <aside className="hidden animate-slide-in-right xl:sticky xl:top-24 xl:block">
          <div className="card overflow-hidden">
            <div className="relative overflow-hidden bg-linear-to-br from-brand-600 via-violet-600 to-fuchsia-600 p-5 text-white">
              <div className="orb pointer-events-none -top-14 -right-12 size-44 animate-drift text-white/20" />
              <div className="relative flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm">
                  <Package size={21} />
                </span>
                <div className="min-w-0">
                  <p className="truncate font-semibold">{analysis.product.name}</p>
                  <p className="truncate font-mono text-[11px] text-white/75">{run.productId}</p>
                </div>
              </div>
              {run.inputs && (
                <p className="relative mt-3 text-xs text-white/80">
                  {run.inputs.clips.length} clip · {run.inputs.images.length} ảnh · {analysis.product.facts.length} thông tin sản phẩm
                </p>
              )}
            </div>
            <div className="p-5">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-fg-2">
                <Sparkles size={13} className="text-brand-500" /> Bạn đã chọn
              </p>
              <div className="divide-y divide-line-subtle">
                {summary.map((row) => (
                  <button
                    key={row.label}
                    onClick={() => jump(row.id)}
                    className="flex w-full cursor-pointer items-baseline justify-between gap-3 py-2 text-left text-[13px] transition-colors hover:text-brand-600 dark:hover:text-brand-300"
                  >
                    <span className="shrink-0 text-fg-muted">{row.label}</span>
                    <span key={row.value} className="animate-fade-in truncate text-right font-medium">{row.value}</span>
                  </button>
                ))}
              </div>
              <div className="mt-4 space-y-3 border-t border-line pt-4">
                {upscaleRow}
                {brightenRow}
                {outroRow}
                {submit.error && <Callout kind="error">{submit.error.message}</Callout>}
                {submitButton}
                <p className="text-center text-[11px] text-fg-muted">App dừng ở bước chờ duyệt. Bạn tự bấm Render.</p>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
