import { useMutation, useQuery } from "@tanstack/react-query";
import { History, Inbox, LoaderCircle, Radar as RadarIcon, SlidersHorizontal, TrendingUp, type LucideIcon } from "lucide-react";
import { Link, NavLink, Outlet, useLocation, useOutletContext } from "react-router";
import type { RadarOverview } from "@shared/contract";
import { api } from "../../api";
import { extension } from "../../extension";
import { isLive, LiveScan } from "../../components/Scans";
import { Callout, ErrorState, PageHeader, toast } from "../../components/ui";

export const useRadar = () => useOutletContext<RadarOverview>();

const VOZ_EXTENSION = "0.6.0";

// voz only answers a real browser, so the page asks the extension and hands what it read to the server.
async function readVoz(scanId: number, keywords: string[]) {
  let found: Awaited<ReturnType<typeof extension.voz>>;
  try {
    const { version } = await extension.ping();
    if (version.localeCompare(VOZ_EXTENSION, undefined, { numeric: true }) < 0) {
      throw new Error(`Extension đang ở bản ${version}, cần ${VOZ_EXTENSION}: tải lại ở chrome://extensions`);
    }
    found = await extension.voz(keywords);
  } catch (err) {
    found = { posts: [], error: err instanceof Error ? err.message : String(err) };
  }
  return { ...(await api.vozPosts(scanId, found)), error: found.error };
}

export function RadarLayout() {
  const { pathname } = useLocation();
  const { data, error, refetch } = useQuery({ queryKey: ["radar"], queryFn: api.radar });
  const voz = useMutation({
    mutationFn: ({ id, keywords }: { id: number; keywords: string[] }) => readVoz(id, keywords),
    onSuccess: ({ added, error }) => (error ? toast(error, "error") : toast(`voz: thêm ${added} mục mới.`)),
    onError: (err) => toast(err.message, "error"),
  });
  const scan = useMutation({
    mutationFn: api.scan,
    onSuccess: ({ id }) => {
      toast(`Đã bắt đầu lần quét #${id}.`);
      if (data?.sources.some((s) => s.id === "voz" && s.enabled)) voz.mutate({ id, keywords: data.keywords.map((k) => k.keyword) });
    },
    onError: (err) => toast(err.message, "error"),
  });

  const latest = data?.scans[0];
  const busy = (!!latest && isLive(latest.status)) || voz.isPending;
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
          {voz.isPending && (
            <Callout kind="info" title="Extension đang tìm trên voz">
              Một tab nền trong Chrome mở trang tìm kiếm voz cho từng từ khoá, cách nhau 10 giây. Nếu voz hỏi xác minh, tab sẽ hiện lên để bạn bấm.
            </Callout>
          )}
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
