import { CircleX, RotateCw, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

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
    <div className="card flex items-start gap-4 p-5">
      <span className={`flex size-10 shrink-0 items-center justify-center rounded-[10px] ${TONES[tone].icon}`}>
        <Icon size={19} strokeWidth={1.9} />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-fg-muted">{label}</p>
        <p className="text-[28px] leading-9 font-bold tabular-nums">{format(shown)}</p>
        {hint && <p className="truncate text-xs text-fg-muted">{hint}</p>}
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
