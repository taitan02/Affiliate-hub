import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronRight, History, Inbox, LoaderCircle, Radar as RadarIcon, SlidersHorizontal, Square, TrendingUp, type LucideIcon } from "lucide-react";
import { Link, NavLink, Outlet, useLocation, useOutletContext } from "react-router";
import { STEP_LABELS, type Job, type RadarOverview, type ScanSummary } from "@shared/contract";
import { api } from "../../api";
import { isLive } from "../../components/Scans";
import { Callout, ErrorState, PageHeader, toast } from "../../components/ui";

export const useRadar = () => useOutletContext<RadarOverview>();

function LiveScan({ scan, jobs }: { scan: ScanSummary; jobs: Job[] }) {
  const cancel = useMutation({ mutationFn: api.cancel });
  const job = jobs.find((j) => j.status === "running") ?? jobs.find((j) => j.status === "queued");
  const progress = job?.status === "running" ? job.progress : null;

  return (
    <div className="card flex animate-fade-in items-center gap-4 border-brand-200 px-5 py-3.5 dark:border-brand-500/30">
      <LoaderCircle size={18} className="shrink-0 animate-spin text-brand-500" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px]">
          <span className="font-semibold">Đang quét lần #{scan.id}</span>
          {job && <span className="text-fg-muted"> · {STEP_LABELS[job.step] ?? job.step}{job.detail && `: ${job.detail}`}</span>}
        </p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-brand-100 dark:bg-brand-500/20">
          {progress === null ? (
            <div className="h-full w-2/5 animate-indeterminate rounded-full bg-linear-to-r from-brand-500 to-violet-500" />
          ) : (
            <div className="h-full rounded-full bg-linear-to-r from-brand-500 to-violet-500 transition-[width] duration-500 ease-out" style={{ width: `${progress}%` }} />
          )}
        </div>
      </div>
      {progress !== null && <span className="font-mono text-xs text-fg-muted tabular-nums">{Math.round(progress)}%</span>}
      <Link to={`/radar/scans/${scan.id}`} className="btn h-8 px-2.5 text-xs">
        Chi tiết <ChevronRight size={13} />
      </Link>
      {job?.status === "running" && (
        <button className="btn h-8 px-2.5 text-xs" onClick={() => cancel.mutate(job.id)} disabled={cancel.isPending}>
          <Square size={11} fill="currentColor" /> Huỷ
        </button>
      )}
    </div>
  );
}

export function RadarLayout() {
  const { pathname } = useLocation();
  const { data, error, refetch } = useQuery({ queryKey: ["radar"], queryFn: api.radar });
  const scan = useMutation({
    mutationFn: api.scan,
    onSuccess: ({ id }) => toast(`Đã bắt đầu lần quét #${id}.`),
    onError: (err) => toast(err.message, "error"),
  });

  const latest = data?.scans[0];
  const busy = !!latest && isLive(latest.status);
  const blocker = !data
    ? null
    : data.keywords.length === 0
      ? "Thêm ít nhất một từ khoá"
      : !data.sources.some((s) => s.enabled && s.ready)
        ? "Bật ít nhất một nguồn đã sẵn sàng"
        : null;
  const sourceIssues = data?.sources.filter((s) => s.enabled && s.warning).length ?? 0;

  const tabs: { to: string; label: string; icon: LucideIcon; count?: number; alert?: boolean }[] = [
    { to: "/radar", label: "Hàng đợi", icon: Inbox, count: data?.leads.length },
    { to: "/radar/scans", label: "Lịch sử quét", icon: History },
    { to: "/radar/insights", label: "Xu hướng", icon: TrendingUp },
    { to: "/radar/settings", label: "Thiết lập", icon: SlidersHorizontal, alert: !!blocker || sourceIssues > 0 },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Radar"
        description="Tìm người đang hỏi mua từ từ khoá. App chấm điểm và soạn trả lời, bạn tự đăng."
        actions={
          data && (
            <button
              className="btn btn-primary h-11 px-5 text-sm"
              onClick={() => scan.mutate()}
              disabled={busy || scan.isPending || !!blocker}
              title={blocker ?? undefined}
            >
              {busy || scan.isPending ? <LoaderCircle size={17} className="animate-spin" /> : <RadarIcon size={17} />}
              {busy ? "Đang quét…" : "Quét ngay"}
            </button>
          )
        }
      />

      <nav aria-label="Radar" className="flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map(({ to, label, icon: Icon, count, alert }) => (
          <NavLink
            key={to}
            to={to}
            end
            className={({ isActive }) =>
              `relative flex h-11 shrink-0 items-center gap-2 px-3.5 text-[13px] font-medium transition-colors after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:transition-colors ${
                isActive ? "text-fg after:bg-linear-to-r after:from-brand-500 after:to-violet-500" : "text-fg-muted after:bg-transparent hover:text-fg"
              }`
            }
          >
            <Icon size={16} />
            {label}
            {!!count && (
              <span className="min-w-5 rounded-full bg-pink-100 px-1.5 text-center text-[11px] leading-5 font-semibold text-pink-700 tabular-nums dark:bg-pink-500/20 dark:text-pink-300">
                {count}
              </span>
            )}
            {alert && <span className="size-1.5 rounded-full bg-amber-500" aria-label="Cần xem lại" />}
          </NavLink>
        ))}
      </nav>

      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-28 rounded-card" />)}</div>
          <div className="skeleton h-80 rounded-card" />
        </div>
      ) : (
        <>
          {busy && latest && <LiveScan scan={latest} jobs={data.jobs} />}
          {blocker && pathname !== "/radar/settings" && (
            <Callout kind="info" title="Chưa thể quét">
              {blocker} ở{" "}
              <Link to="/radar/settings" className="font-semibold underline underline-offset-2">
                Thiết lập
              </Link>
              .
            </Callout>
          )}
          <div key={pathname} className="animate-fade-in">
            <Outlet context={data} />
          </div>
        </>
      )}
    </div>
  );
}
