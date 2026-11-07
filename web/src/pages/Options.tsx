import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronRight, Film, ListChecks, LoaderCircle, MessagesSquare, Mic, Music2, Package, Rocket, RotateCcw, Search, Sparkles, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import type { OpeningKind, Scene, Selection } from "@shared/contract";
import { api, media, type RunDetail } from "../api";
import { AudioPlayer, Badge, Callout, RadioCard, Switch } from "../components/ui";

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
    ],
  },
];

const OPENING_ICON: Record<OpeningKind, LucideIcon> = { footage: Film, checklist: ListChecks, chat: MessagesSquare, search: Search };

const textOf = (scene: Scene, key: string) => (typeof scene[key] === "string" ? scene[key] : "");
const labelOf = (key: keyof Look, value: string) => LOOKS.find((l) => l.key === key)!.options.find((o) => o.value === value)?.label ?? value;

function Section({ id, step, title, hint, aside, children }: { id: string; step: number; title: string; hint?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="card scroll-mt-24 p-6">
      <div className="mb-4 flex items-start gap-3">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-brand-500 to-violet-600 text-xs font-bold text-white shadow-brand">
          {String(step).padStart(2, "0")}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base leading-7 font-bold">{title}</h2>
          {hint && <p className="text-xs text-fg-muted">{hint}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Options({ run }: { run: RunDetail }) {
  const navigate = useNavigate();
  const analysis = run.analysis!;
  const tracks = useQuery({ queryKey: ["tracks"], queryFn: api.tracks });
  const [hookId, setHookId] = useState((analysis.hooks.find((h) => h.recommended) ?? analysis.hooks[0]!).id);
  const [opening, setOpening] = useState<OpeningKind>("footage");
  const [audio, setAudio] = useState<Selection["audio"]>("voice");
  const [voiceIndex, setVoiceIndex] = useState(0);
  const [trackFile, setTrackFile] = useState<string>();
  const [look, setLook] = useState<Look>({ style: "cinematic", titleFont: "inter", captionMode: "chunk" });
  const [upscale, setUpscale] = useState(true);
  const [edits, setEdits] = useState<Record<string, Scene[]>>({});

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

  const voice = run.voices[voiceIndex];
  const track = tracks.data?.find((t) => t.file === trackFile);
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

  return (
    <div className="space-y-6">
      <div>
        <nav className="mb-2 flex items-center gap-1 text-xs text-fg-muted">
          <Link to="/" className="hover:text-fg">Video</Link>
          <ChevronRight size={13} />
          <span className="font-mono">{run.productId}</span>
        </nav>
        <h1 className="text-[26px] leading-[34px] font-bold">Chọn cấu hình video</h1>
        <p className="mt-1 text-[13px] text-fg-2">
          {analysis.product.name} · {analysis.product.brand}. Chọn từ trên xuống, xong bấm Bắt đầu sản xuất.
        </p>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          {analysis.product.missing.length > 0 && (
            <Callout kind="warning" title={`${analysis.product.missing.length} thông tin cần bổ sung`}>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {analysis.product.missing.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </Callout>
          )}

          <Section id="s-hook" step={1} title="Hook và kịch bản" hint="Câu mở đầu quyết định người xem có ở lại hay không.">
            <div role="radiogroup" aria-label="Hook" className="grid gap-3 lg:grid-cols-2">
              {analysis.hooks.map((h) => (
                <RadioCard key={h.id} selected={h.id === hookId} onSelect={() => setHookId(h.id)}>
                  <div className="mb-1.5 flex flex-wrap items-center gap-2 pr-7">
                    <span className="text-xs font-semibold text-brand-600 dark:text-brand-300">{h.angle}</span>
                    {h.recommended && <Badge tone="emerald">Khuyên dùng</Badge>}
                  </div>
                  <p className="text-sm leading-[22px] font-semibold">"{h.line}"</p>
                  <p className="mt-1 text-xs text-fg-muted">{h.summary}</p>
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
                      return (
                        <RadioCard key={o.kind} selected={o.kind === opening} onSelect={() => setOpening(o.kind)} className="flex gap-3">
                          <Icon size={18} className="mt-0.5 shrink-0 text-cyan-600 dark:text-cyan-400" />
                          <span className="pr-6">
                            <span className="block font-semibold">{o.label}</span>
                            <span className="text-xs text-fg-muted">{o.draft}</span>
                          </span>
                        </RadioCard>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <h3 className="label">Giọng đọc</h3>
                  <div role="radiogroup" aria-label="Giọng đọc" className="grid gap-3 lg:grid-cols-2">
                    {run.voices.map((v, i) => (
                      <RadioCard key={v.name} selected={i === voiceIndex} onSelect={() => setVoiceIndex(i)} className="py-3">
                        <span className="pr-7 font-semibold">{v.label}</span>
                        {v.sample ? (
                          <AudioPlayer src={media(v.sample)} label={v.label} onPlay={() => setVoiceIndex(i)} />
                        ) : (
                          <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">Không sinh được mẫu nghe thử</p>
                        )}
                      </RadioCard>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </Section>

          <Section id="s-music" step={3} title={audio === "voice" ? "Nhạc nền (tuỳ chọn)" : "Nhạc nền"} hint="Chỉ một bài phát cùng lúc khi nghe thử.">
            <div role="radiogroup" aria-label="Nhạc nền" className="grid gap-3 lg:grid-cols-2">
              {audio === "voice" && (
                <RadioCard selected={!trackFile} onSelect={() => setTrackFile(undefined)} className="flex items-center py-3">
                  <span className="font-semibold">Không dùng nhạc</span>
                </RadioCard>
              )}
              {tracks.data?.map((t) => (
                <RadioCard key={t.file} selected={t.file === trackFile} onSelect={() => setTrackFile(t.file)} className="py-3">
                  <span className="block truncate pr-7 font-semibold">{t.title}</span>
                  <AudioPlayer src={media(t.file)} label={t.title} preload="none" onPlay={() => setTrackFile(t.file)} />
                </RadioCard>
              ))}
            </div>
            {tracks.data?.length === 0 && (
              <p className="mt-3 text-xs text-fg-muted">
                Thư viện trống. <Link to="/music" className="font-semibold text-brand-600 dark:text-brand-300">Thêm nhạc ở tab Nhạc</Link>.
              </p>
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
            {submit.error && <Callout kind="error">{submit.error.message}</Callout>}
            {submitButton}
          </div>
        </div>

        <aside className="hidden animate-slide-in-right xl:sticky xl:top-24 xl:block">
          <div className="card overflow-hidden">
            <div className="relative overflow-hidden bg-linear-to-br from-brand-600 via-violet-600 to-fuchsia-600 p-5 text-white">
              <div className="pointer-events-none absolute -top-10 -right-8 size-32 rounded-full bg-white/10 blur-xl" />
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
