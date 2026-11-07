import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import type { OpeningKind, Scene, Selection } from "@shared/contract";
import { api, media, type RunDetail } from "../api";

const CHOICES = {
  style: ["cinematic", "sale", "minimal", "unbox"],
  titleFont: ["inter", "bevietnam"],
  captionMode: ["chunk", "karaoke"],
} as const;

const textOf = (scene: Scene, key: string) => (typeof scene[key] === "string" ? scene[key] : "");

export function Options({ run }: { run: RunDetail }) {
  const navigate = useNavigate();
  const analysis = run.analysis!;
  const tracks = useQuery({ queryKey: ["tracks"], queryFn: api.tracks });
  const [hookId, setHookId] = useState((analysis.hooks.find((h) => h.recommended) ?? analysis.hooks[0]!).id);
  const [opening, setOpening] = useState<OpeningKind>("footage");
  const [audio, setAudio] = useState<Selection["audio"]>("voice");
  const [voiceIndex, setVoiceIndex] = useState(0);
  const [trackFile, setTrackFile] = useState<string>();
  const [look, setLook] = useState({ style: "cinematic", titleFont: "inter", captionMode: "chunk" } as Pick<Selection, "style" | "titleFont" | "captionMode">);
  const [showLook, setShowLook] = useState(false);
  const [upscale, setUpscale] = useState(true);
  const [edits, setEdits] = useState<Record<string, Scene[]>>({});

  const hook = analysis.hooks.find((h) => h.id === hookId)!;
  const openings = audio === "music" ? [] : hook.openings;
  const editKey = `${hookId}/${audio}/${opening}`;
  const first = hook.openings.find((o) => o.kind === opening)?.scene;
  const base = audio === "music" ? analysis.musicScenes : first ? [first, ...hook.scenes] : hook.scenes;
  const scenes = edits[editKey] ?? base;
  const fields = audio === "music" ? (["text", "sub"] as const) : (["voice", "caption"] as const);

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

  const scenesJson = JSON.stringify(scenes);
  const upscaleSeconds = (run.inputs?.clips ?? [])
    .filter((c) => scenesJson.includes(`footage/${c.slug}.mp4`) && Math.min(c.width, c.height) < 1080)
    .reduce((sum, c) => sum + c.duration * 40, 0);
  const upscaleMinutes = Math.ceil(upscaleSeconds / 60);

  const voice = run.voices[voiceIndex];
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

  return (
    <div className="space-y-4">
      <section className="card p-5">
        <h1 className="mb-1 font-medium">{analysis.product.name}</h1>
        {analysis.product.missing.length > 0 && (
          <ul className="list-disc space-y-0.5 pl-4 text-sm text-amber-700 dark:text-amber-400">
            {analysis.product.missing.map((item) => <li key={item}>{item}</li>)}
          </ul>
        )}
        <h2 className="mt-4 mb-2 text-sm font-medium">Hook và kịch bản</h2>
        <div className="space-y-2">
          {analysis.hooks.map((h) => (
            <button key={h.id} className={`option ${h.id === hookId ? "option-on" : ""}`} onClick={() => setHookId(h.id)}>
              {h.recommended && <span className="chip chip-on mr-2">Khuyên dùng</span>}
              {h.angle}: "{h.line}"
              <span className="mt-1 block text-xs text-stone-500">{h.summary}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-2 text-sm font-medium">Âm thanh</h2>
          <div className="mb-4 flex gap-2">
            <button className={`chip ${audio === "voice" ? "chip-on" : ""}`} onClick={() => setAudio("voice")}>Có giọng đọc</button>
            <button className={`chip ${audio === "music" ? "chip-on" : ""}`} onClick={() => setAudio("music")}>Chỉ nhạc</button>
          </div>
          {audio === "voice" && (
            <>
              <h3 className="label">Cảnh mở đầu</h3>
              <div className="mb-4 space-y-2">
                {openings.map((o) => (
                  <button key={o.kind} className={`option ${o.kind === opening ? "option-on" : ""}`} onClick={() => setOpening(o.kind)}>
                    {o.label}
                    <span className="mt-1 block text-xs text-stone-500">{o.draft}</span>
                  </button>
                ))}
              </div>
              <h3 className="label">Giọng</h3>
              <div className="space-y-2">
                {run.voices.map((v, i) => (
                  <div key={v.name} className={`option ${i === voiceIndex ? "option-on" : ""}`} onClick={() => setVoiceIndex(i)}>
                    {v.label}
                    {v.sample ? <audio controls src={media(v.sample)} onPlay={() => setVoiceIndex(i)} className="mt-2 h-8 w-full" /> : <span className="block text-xs text-stone-500">Không sinh được mẫu</span>}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="card p-5">
          <h2 className="mb-2 text-sm font-medium">Nhạc nền{audio === "voice" && " (tuỳ chọn)"}</h2>
          <div className="space-y-2">
            {audio === "voice" && (
              <button className={`option ${!trackFile ? "option-on" : ""}`} onClick={() => setTrackFile(undefined)}>Không dùng nhạc</button>
            )}
            {tracks.data?.map((t) => (
              <div key={t.file} className={`option ${t.file === trackFile ? "option-on" : ""}`} onClick={() => setTrackFile(t.file)}>
                {t.title}
                <audio controls preload="none" src={media(t.file)} onPlay={() => setTrackFile(t.file)} className="mt-2 h-8 w-full" />
              </div>
            ))}
            {tracks.data?.length === 0 && <p className="text-xs text-stone-500">Thư viện trống. Thêm nhạc ở tab Nhạc.</p>}
          </div>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="mb-3 text-sm font-medium">Kịch bản ({scenes.length} cảnh)</h2>
        <div className="space-y-3">
          {scenes.map((scene, i) => (
            <div key={`${editKey}-${scene.id}`} className="grid gap-2 md:grid-cols-[100px_1fr_1fr]">
              <span className="text-xs text-stone-500">{i + 1}. {scene.id}</span>
              {fields.map((key) => (
                <textarea
                  key={key}
                  className="input min-h-16"
                  value={textOf(scene, key)}
                  placeholder={key === "caption" ? "Phụ đề, để trống nếu giống lời đọc" : ""}
                  onChange={(e) => setField(i, key, e.target.value)}
                />
              ))}
            </div>
          ))}
        </div>
      </section>

      <section className="card space-y-3 p-5 text-sm">
        <p className="text-stone-500">
          Kiểu chữ: {look.style}, {look.titleFont}, phụ đề {look.captionMode} ·{" "}
          <button className="underline" onClick={() => setShowLook(!showLook)}>Đổi</button>
        </p>
        {showLook && (Object.keys(CHOICES) as (keyof typeof CHOICES)[]).map((key) => (
          <div key={key} className="flex flex-wrap gap-1.5">
            {CHOICES[key].map((value) => (
              <button key={value} className={`chip ${look[key] === value ? "chip-on" : ""}`} onClick={() => setLook({ ...look, [key]: value })}>{value}</button>
            ))}
          </div>
        ))}
        {upscaleMinutes > 0 && (
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={upscale} onChange={(e) => setUpscale(e.target.checked)} />
            Upscale clip độ phân giải thấp, khoảng {upscaleMinutes} phút
          </label>
        )}
        <div className="flex items-center justify-end gap-3">
          {submit.error && <p className="text-red-600">{submit.error.message}</p>}
          <button className="btn btn-primary" onClick={() => submit.mutate()} disabled={submit.isPending}>Submit</button>
        </div>
      </section>
    </div>
  );
}
