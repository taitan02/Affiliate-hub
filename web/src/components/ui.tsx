import { Check, ChevronDown, ChevronRight, CircleCheck, CircleX, Info, Pause, Play, RotateCw, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link } from "react-router";

export const clock = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  const two = (n: number) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
};

/** Current time, ticking every second while `active`, for clocks on work that is still going. */
export function useNow(active: boolean, everyMs = 1000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [active, everyMs]);
  return now;
}

export type Tone = "brand" | "violet" | "blue" | "amber" | "emerald" | "rose" | "slate";

export const TONES: Record<Tone, { soft: string; icon: string; dot: string }> = {
  brand: { soft: "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200", icon: "bg-brand-100 text-brand-600 dark:bg-brand-500/20 dark:text-brand-300", dot: "bg-brand-500" },
  violet: { soft: "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-200", icon: "bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300", dot: "bg-violet-500" },
  blue: { soft: "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-200", icon: "bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300", dot: "bg-blue-500" },
  amber: { soft: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-200", icon: "bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300", dot: "bg-amber-500" },
  emerald: { soft: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200", icon: "bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300", dot: "bg-emerald-500" },
  rose: { soft: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200", icon: "bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300", dot: "bg-rose-500" },
  slate: { soft: "bg-slate-100 text-slate-700 dark:bg-slate-500/20 dark:text-slate-200", icon: "bg-slate-100 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300", dot: "bg-slate-400" },
};

export function Badge({ tone, children, pulse }: { tone: Tone; children: ReactNode; pulse?: boolean }) {
  return (
    <span className={`inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold whitespace-nowrap ${TONES[tone].soft}`}>
      <span className={`size-1.5 rounded-full ${TONES[tone].dot} ${pulse ? "animate-pulse-soft" : ""}`} />
      {children}
    </span>
  );
}

// Counts up once on mount only; later SSE refreshes just swap the number.
function useCountUp(target: number) {
  const [value, setValue] = useState(0);
  const [done, setDone] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    if (done) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min((now - start) / 600, 1);
      setValue(Math.round(target * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
      else setDone(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, done]);
  return done ? target : value;
}

export function StatTile({ icon: Icon, label, value, format = String, hint, tone }: { icon: LucideIcon; label: string; value: number; format?: (n: number) => string; hint?: string; tone: Tone }) {
  const shown = useCountUp(value);
  return (
    <div className="card flex min-w-0 flex-col gap-3 p-4 sm:flex-row sm:items-start sm:gap-4 sm:p-5">
      <span className={`flex size-10 shrink-0 items-center justify-center rounded-[10px] ${TONES[tone].icon}`}>
        <Icon size={19} strokeWidth={1.9} />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-fg-muted">{label}</p>
        <p className="text-[28px] leading-9 font-bold tabular-nums">{format(shown)}</p>
        {hint && <p className="text-xs text-fg-muted sm:truncate">{hint}</p>}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex animate-fade-in flex-col items-center rounded-card border border-dashed border-line px-6 py-14 text-center">
      <span className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-linear-to-br from-brand-50 to-violet-100 text-brand-600 dark:from-brand-500/15 dark:to-violet-500/15 dark:text-brand-300">
        <Icon size={36} strokeWidth={1.6} />
      </span>
      <h3 className="text-base font-semibold">{title}</h3>
      {children && <p className="mt-1 max-w-sm text-[13px] text-fg-2">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div className="flex animate-fade-in items-start gap-3 rounded-[10px] border border-rose-200 bg-rose-50 p-4 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
      <CircleX size={18} className="mt-0.5 shrink-0" />
      <div className="flex-1">
        <p className="font-semibold">Không tải được dữ liệu từ server.</p>
        <p className="mt-0.5 text-[13px] opacity-90">{error.message}. Kiểm tra server đang chạy rồi thử lại.</p>
      </div>
      <button className="btn h-8 shrink-0" onClick={onRetry}>
        <RotateCw size={14} />
        Thử lại
      </button>
    </div>
  );
}

const CALLOUT = {
  info: { icon: Info, style: "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200" },
  warning: { icon: TriangleAlert, style: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200" },
  error: { icon: CircleX, style: "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200" },
  success: { icon: CircleCheck, style: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200" },
};

export function Callout({ kind, title, children }: { kind: keyof typeof CALLOUT; title?: string; children?: ReactNode }) {
  const { icon: Icon, style } = CALLOUT[kind];
  return (
    <div role={kind === "error" ? "alert" : undefined} className={`flex animate-fade-in gap-3 rounded-[10px] border p-3.5 text-[13px] ${style}`}>
      <Icon size={17} className="mt-px shrink-0" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </div>
  );
}

export function Switch({ on, disabled, onChange, label }: { on: boolean; disabled?: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40 ${on ? "bg-brand-500" : "bg-slate-300 dark:bg-slate-600"}`}
    >
      <span className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out ${on ? "translate-x-4" : ""}`} />
    </button>
  );
}

// A div, not a button, because a card may hold an audio player and buttons cannot nest.
export function RadioCard({ selected, onSelect, children, className = "" }: { selected: boolean; onSelect: () => void; children: ReactNode; className?: string }) {
  return (
    <div
      role="radio"
      aria-checked={selected}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        onSelect();
      }}
      className={`relative cursor-pointer rounded-xl border p-4 text-left text-[13px] transition duration-200 ease-out ${
        selected
          ? "scale-[1.01] border-brand-500 bg-brand-50 shadow-[0_0_0_3px_rgb(99_102_241/0.15),0_6px_20px_rgb(99_102_241/0.12)] dark:bg-brand-500/10"
          : "border-line bg-surface hover:border-brand-300 hover:shadow-card dark:hover:border-brand-500/50"
      } ${className}`}
    >
      <span
        className={`absolute top-3 right-3 flex size-5 items-center justify-center rounded-full bg-brand-500 text-white transition duration-200 ease-out ${
          selected ? "scale-100 opacity-100" : "scale-50 opacity-0"
        }`}
      >
        <Check size={12} strokeWidth={3} />
      </span>
      {children}
    </div>
  );
}

let playing: HTMLAudioElement | null = null;

export function AudioPlayer({ src, label, onPlay, preload = "metadata" }: { src: string; label: string; onPlay?: () => void; preload?: "metadata" | "none" }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  return (
    <div className="mt-2.5 flex h-9 items-center gap-2.5 rounded-lg bg-surface-2 px-1.5" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <audio
        ref={audio}
        src={src}
        preload={preload}
        onPlay={() => {
          if (playing && playing !== audio.current) playing.pause();
          playing = audio.current;
          setOn(true);
          onPlay?.();
        }}
        onPause={() => setOn(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
      />
      <button
        type="button"
        aria-label={on ? `Dừng ${label}` : `Nghe ${label}`}
        onClick={() => (on ? audio.current?.pause() : void audio.current?.play())}
        className="flex size-6.5 shrink-0 cursor-pointer items-center justify-center rounded-full bg-brand-500 text-white transition hover:bg-brand-600 active:scale-95"
      >
        {on ? <Pause size={12} fill="currentColor" /> : <Play size={12} fill="currentColor" className="translate-x-px" />}
      </button>
      <input
        type="range"
        aria-label={`Tua ${label}`}
        min={0}
        max={duration || 1}
        step={0.1}
        value={time}
        onChange={(e) => {
          if (audio.current) audio.current.currentTime = Number(e.target.value);
        }}
        className="h-1 min-w-0 flex-1 cursor-pointer accent-brand-500"
      />
      <span className="shrink-0 pr-1.5 font-mono text-[11px] text-fg-muted tabular-nums">
        {clock(time)}/{duration ? clock(duration) : "–:––"}
      </span>
    </div>
  );
}

export function Segmented<T extends string | null>({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: { key: T; label: string; count?: number }[];
  value: T;
  onChange: (key: T) => void;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex w-fit flex-wrap gap-1 rounded-xl border border-line bg-surface p-1">
      {items.map((item) => (
        <button
          key={item.key ?? "all"}
          role="tab"
          aria-selected={value === item.key}
          onClick={() => onChange(item.key)}
          className={`flex h-8 cursor-pointer items-center gap-2 rounded-lg px-3 text-[13px] font-medium transition-colors duration-150 ${
            value === item.key ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200" : "text-fg-2 hover:bg-surface-2 hover:text-fg"
          }`}
        >
          {item.label}
          {item.count !== undefined && <span className={`text-[11px] tabular-nums ${value === item.key ? "" : "text-fg-muted"}`}>{item.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function PageHeader({ title, description, actions, crumb, parent = { to: "/", label: "Video" } }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; crumb?: string; parent?: { to: string; label: string } }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {crumb && (
          <nav className="mb-2 flex items-center gap-1 text-xs text-fg-muted">
            <Link to={parent.to} className="hover:text-fg">{parent.label}</Link>
            <ChevronRight size={13} />
            <span className="font-mono">{crumb}</span>
          </nav>
        )}
        <h1 className="text-[26px] leading-[34px] font-bold">{title}</h1>
        {description && <p className="mt-1 text-[13px] text-fg-2">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

type ToastItem = { id: number; kind: keyof typeof CALLOUT; text: string };
let toasts: ToastItem[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const dismiss = (id: number) => {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
};

export function toast(text: string, kind: ToastItem["kind"] = "success") {
  const id = Date.now() + Math.random();
  toasts = [...toasts.slice(-2), { id, kind, text }];
  emit();
  if (kind !== "error") setTimeout(() => dismiss(id), 3000);
}

export function Toaster() {
  const items = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => toasts,
  );
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-3 top-16 z-50 flex flex-col gap-2 sm:inset-x-auto sm:top-20 sm:right-6 sm:w-80">
      {items.map(({ id, kind, text }) => {
        const { icon: Icon, style } = CALLOUT[kind];
        return (
          <div key={id} className={`pointer-events-auto flex animate-slide-in-right items-center gap-2.5 rounded-xl border p-3 text-[13px] font-medium shadow-card-hover ${style}`}>
            <Icon size={17} className="shrink-0" />
            <span className="flex-1">{text}</span>
            <button aria-label="Đóng" className="cursor-pointer rounded p-0.5 opacity-60 hover:opacity-100" onClick={() => dismiss(id)}>
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`Đã copy ${what}.`);
    return true;
  } catch {
    toast(`Không copy được ${what}. Trình duyệt chặn quyền clipboard.`, "error");
    return false;
  }
}

export function Section({ id, step, title, hint, aside, children }: { id?: string; step: number; title: string; hint?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="card scroll-mt-40 p-6">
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

export function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group mt-3 text-xs text-fg-2">
      <summary className="flex cursor-pointer list-none items-center gap-1 font-medium select-none hover:text-fg">
        <ChevronDown size={14} className="-rotate-90 transition-transform duration-200 group-open:rotate-0" />
        {label}
      </summary>
      <div className="mt-2 animate-fade-in">{children}</div>
    </details>
  );
}
