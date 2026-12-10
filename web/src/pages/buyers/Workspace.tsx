import { useQuery } from "@tanstack/react-query";
import { AudioLines, BookOpenText, Check, Clapperboard, ExternalLink, Layers, Link2, ListMusic, ScrollText, Send, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link, NavLink, useParams } from "react-router";
import { BUYERS_STEPS, type BuyersDetail, type BuyersStep, type SeriesKind } from "@shared/contract";
import { api, media } from "../../api";
import { Posts } from "../../components/Posts";
import { AudioPlayer, Badge, Callout, clock, Disclosure, ErrorState, PageHeader } from "../../components/ui";
import { PublishStep, ResearchStep, ScriptStep, SoundStep, SourcesStep, useWork, VersionsStep, VoiceStep } from "./Pipeline";
import { SERIES, videoLabel, videoPath } from "./series";

const ICONS: Record<BuyersStep, LucideIcon> = {
  sources: Link2,
  research: BookOpenText,
  script: ScrollText,
  voice: AudioLines,
  sound: ListMusic,
  versions: Layers,
  publish: Send,
};

// Pilots made by hand in chat, and versus videos, are only looked at here; app-made buyers videos run the pipeline.
const Coming = ({ kind }: { step: BuyersStep; kind: SeriesKind }) => (
  <Callout kind="info" title="Chỉ xem lại">{kind === "versus" ? "Video so sánh vẫn dựng trong chat; trang này chỉ để xem lại." : "Bản pilot dựng trong chat trước khi có app; video mới tạo trong app chạy đủ các bước ở đây."}</Callout>
);

function AppStep({ step, b }: { step: BuyersStep; b: BuyersDetail }) {
  const { data: work, error, refetch } = useWork(b.id);
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!work) return <div className="skeleton h-60 rounded-card" />;
  const Body = { sources: SourcesStep, research: ResearchStep, script: ScriptStep, voice: VoiceStep, sound: SoundStep, versions: VersionsStep, publish: PublishStep }[step];
  return <Body b={b} work={work} />;
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card space-y-4 p-6">
      <h2 className="text-base font-bold">{title}</h2>
      {children}
    </section>
  );
}

const asset = (b: BuyersDetail, rel: string) => media(`${b.dir}/public/${rel}`);
const when = (at: number) => new Date(at).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });

function StepBody({ step, b }: { step: BuyersStep; b: BuyersDetail }) {
  if (b.kind === "buyers" && !b.imported) return <AppStep step={step} b={b} />;
  const spec = b.spec;
  switch (step) {
    case "sources":
      return (
        <Panel title="Nguồn">
          <ul className="space-y-1.5">
            {b.links.map((l) => (
              <li key={l}>
                <a href={l} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-[13px] break-all text-brand-600 hover:underline dark:text-brand-300">
                  <ExternalLink size={13} className="shrink-0" /> {l}
                </a>
              </li>
            ))}
          </ul>
          {b.imported && <p className="text-xs text-fg-muted">Review của bản pilot đọc tay trong chat; số liệu nằm ở bước Nghiên cứu.</p>}
          <Coming step={step} kind={b.kind} />
        </Panel>
      );
    case "research":
      return (
        <Panel title="Nghiên cứu">
          {b.research ? (
            <pre className="max-h-[70vh] overflow-auto rounded-xl bg-surface-2 p-4 font-sans text-[13px] leading-6 whitespace-pre-wrap">{b.research}</pre>
          ) : (
            <p className="text-[13px] text-fg-muted">Chưa có.</p>
          )}
          <Coming step={step} kind={b.kind} />
        </Panel>
      );
    case "script":
      return (
        <Panel title={`Kịch bản${spec ? ` · ${spec.scenes.length} cảnh` : ""}`}>
          {spec ? (
            <ol className="space-y-3">
              {spec.scenes.map((scene, i) => (
                <li key={scene.id} className="rounded-xl border border-line p-4">
                  <p className="mb-2 flex items-center gap-2 text-xs font-semibold">
                    <span className={`font-mono ${SERIES[b.kind].number}`}>{String(i + 1).padStart(2, "0")}</span>
                    <span className="font-mono">{scene.id}</span>
                    {scene.chapter && <span className="font-normal text-fg-muted">{scene.chapter}</span>}
                  </p>
                  <p className="text-[13px] leading-6">
                    {scene.phrases.map((p, j) => (
                      <span key={j}>
                        {p.say}
                        {!!p.pause && <span className="mx-1 font-mono text-[11px] text-fg-muted">· {p.pause}s ·</span>}
                      </span>
                    ))}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-[13px] text-fg-muted">Chưa có.</p>
          )}
          <Coming step={step} kind={b.kind} />
        </Panel>
      );
    case "voice":
      return (
        <Panel title={`Giọng${spec?.voiceName ? ` · ${spec.voiceName}` : ""}`}>
          {spec?.scenes.some((s) => s.voiceFile) ? (
            <ul className="space-y-2">
              {spec.scenes.flatMap((s) =>
                s.voiceFile ? [
                  <li key={s.id} className="flex items-center gap-3">
                    <span className="w-24 shrink-0 truncate font-mono text-xs">{s.id}</span>
                    <div className="min-w-0 flex-1"><AudioPlayer src={asset(b, s.voiceFile)} label={`Giọng cảnh ${s.id}`} /></div>
                  </li>,
                ] : [],
              )}
            </ul>
          ) : (
            <p className="text-[13px] text-fg-muted">Chưa có.</p>
          )}
          <Coming step={step} kind={b.kind} />
        </Panel>
      );
    case "sound":
      return (
        <Panel title="Âm thanh">
          {spec?.music ? (
            <AudioPlayer src={asset(b, spec.music)} label="Nhạc nền" />
          ) : spec?.beds?.length ? (
            <ul className="space-y-2">
              {spec.beds.map((bed) => (
                <li key={bed.from} className="flex items-center gap-3">
                  <span className="w-24 shrink-0 truncate font-mono text-xs" title={bed.file}>từ {bed.from}</span>
                  <div className="min-w-0 flex-1"><AudioPlayer src={asset(b, bed.file)} label={`Nhạc nền từ cảnh ${bed.from}`} /></div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-fg-muted">Chưa có nhạc.</p>
          )}
          <Coming step={step} kind={b.kind} />
        </Panel>
      );
    case "versions":
      return (
        <div className="space-y-5">
          {b.versions.length === 0 && <Panel title="Bản"><p className="text-[13px] text-fg-muted">Chưa có bản nào.</p></Panel>}
          {b.versions.map((v, i) => (
            <section key={v.n} className="card grid gap-6 p-6 lg:grid-cols-[220px_minmax(0,1fr)]">
              {v.video ? (
                <video controls preload="metadata" src={media(v.video)} className="aspect-[9/16] w-full max-w-[220px] rounded-xl bg-slate-900 object-cover shadow-card" />
              ) : (
                <div className="flex aspect-[9/16] w-full max-w-[220px] flex-col items-center justify-center gap-2 rounded-xl bg-linear-to-br from-slate-800 to-slate-900 p-4 text-center text-slate-400">
                  <Clapperboard size={26} strokeWidth={1.5} />
                  <span className="text-xs">Chỉ còn file kịch bản</span>
                </div>
              )}
              <div className="min-w-0 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold">Bản {v.n}</h2>
                  {i === 0 && <Badge tone="emerald">Mới nhất</Badge>}
                  <span className="text-xs text-fg-muted">{when(v.createdAt)}</span>
                </div>
                <p className="font-mono text-[11px] text-fg-muted">{v.spec.startsWith(`${b.dir}/`) ? v.spec.slice(b.dir.length + 1) : v.spec}</p>
                {v.contactSheet && (
                  <a href={media(v.contactSheet)} target="_blank" rel="noreferrer" className="block">
                    <img src={media(v.contactSheet)} alt={`Contact sheet bản ${v.n}`} className="max-h-72 rounded-lg border border-line" />
                  </a>
                )}
                {v.qc && (
                  <Disclosure label="QC và góp ý">
                    <pre className="max-h-[60vh] overflow-auto rounded-xl bg-surface-2 p-4 font-sans text-[13px] leading-6 whitespace-pre-wrap">{v.qc}</pre>
                  </Disclosure>
                )}
              </div>
            </section>
          ))}
          <Coming step={step} kind={b.kind} />
        </div>
      );
    case "publish":
      return <Publish b={b} />;
  }
}

function Publish({ b }: { b: BuyersDetail }) {
  const product = useQuery({ queryKey: ["product", b.id], queryFn: () => api.product(b.id) });
  if (product.error) return <ErrorState error={product.error} onRetry={() => void product.refetch()} />;
  if (!product.data) return <div className="skeleton h-60 rounded-card" />;
  return (
    <div className="space-y-5">
      {/* A buyers video is posted as one video; its versions are revisions, so posts hang off the product id. */}
      <Posts product={product.data} only={b.id} />
      <Coming step="publish" kind={b.kind} />
    </div>
  );
}

export function BuyersWorkspace({ kind }: { kind: SeriesKind }) {
  const { id = "", step } = useParams();
  const { data, error, refetch } = useQuery({ queryKey: [kind, id], queryFn: () => api.seriesOne(kind, id) });
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <div className="skeleton h-96 rounded-card" />;
  const current = (BUYERS_STEPS.find((s) => s.key === step)?.key ?? data.stage) as BuyersStep;
  const reached = BUYERS_STEPS.findIndex((s) => s.key === data.stage);
  const series = SERIES[kind];

  return (
    <div className="space-y-6">
      <PageHeader
        crumb={data.id}
        parent={{ to: series.path, label: series.label }}
        title={data.name ?? data.id}
        description={[
          data.version !== null && `Bản ${data.version}`,
          data.scenes > 0 && `${data.scenes} cảnh`,
          data.voiceSec !== null && `giọng ${clock(data.voiceSec)}`,
          `${data.links.length} link nguồn`,
        ].filter(Boolean).join(" · ")}
      />

      {data.related.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-[13px] text-fg-2">
          Cùng sản phẩm:
          {data.related.map((r) => (
            <Link key={r.id} to={videoPath(r.kind, r.id)} className="chip max-w-md" title={r.name ?? r.id}><span className="truncate">
              {videoLabel(r.kind)}: {r.name ?? r.id}</span>
            </Link>
          ))}
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav aria-label="Các bước" className="card sticky top-20 space-y-1 p-2">
          {BUYERS_STEPS.map((s, i) => {
            const Icon = ICONS[s.key];
            const done = i < reached;
            return (
              <NavLink
                key={s.key}
                to={`${series.path}/${data.id}/${s.key}`}
                aria-current={s.key === current ? "page" : undefined}
                className={`flex h-10 items-center gap-2.5 rounded-[10px] px-2.5 text-[13px] font-medium transition-colors ${
                  s.key === current ? series.stepActive : "text-fg-2 hover:bg-surface-2 hover:text-fg"
                }`}
              >
                <span
                  className={`flex size-6 shrink-0 items-center justify-center rounded-md ${
                    done ? "bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : i === reached ? series.stepNow
                    : "bg-surface-2 text-fg-muted"
                  }`}
                >
                  {done ? <Check size={13} strokeWidth={3} /> : <Icon size={13} />}
                </span>
                <span className="flex-1">{s.label}</span>
                {i === reached && <span className={`text-[10px] font-semibold ${series.stepNowText}`}>Đang ở</span>}
              </NavLink>
            );
          })}
        </nav>
        <div key={current} className="min-w-0 animate-fade-in">
          <StepBody step={current} b={data} />
        </div>
      </div>
    </div>
  );
}
