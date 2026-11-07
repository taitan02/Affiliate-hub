import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChartNoAxesCombined, Clapperboard, Monitor, Moon, Music2, Radar, Search, Sparkles, Sun, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useMatch, useNavigate, useSearchParams } from "react-router";
import { api } from "../api";
import { Toaster } from "./ui";

type ThemeMode = "system" | "light" | "dark";

const readMode = (): ThemeMode => {
  try {
    const saved = localStorage.getItem("theme");
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
};

const resolveTheme = (mode: ThemeMode) => mode === "dark" || (mode === "system" && matchMedia("(prefers-color-scheme: dark)").matches);

function useTheme() {
  const [mode, setMode] = useState(readMode);

  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => document.documentElement.classList.toggle("dark", resolveTheme(mode));
    apply();
    if (mode !== "system") return;
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [mode]);

  const choose = (next: ThemeMode) => {
    const root = document.documentElement;
    root.classList.add("theme-transition");
    setTimeout(() => root.classList.remove("theme-transition"), 320);
    try {
      if (next === "system") localStorage.removeItem("theme");
      else localStorage.setItem("theme", next);
    } catch {
      // Private mode: the choice still applies for this tab.
    }
    setMode(next);
  };
  return [mode, choose] as const;
}

// Every server change invalidates all queries; the shell owns the stream so it can show whether it is live.
function useLiveUpdates() {
  const client = useQueryClient();
  const [live, setLive] = useState(false);
  useEffect(() => {
    const source = new EventSource("/api/events");
    source.onopen = () => {
      setLive(true);
      void client.invalidateQueries();
    };
    source.onerror = () => setLive(false);
    source.onmessage = () => void client.invalidateQueries();
    return () => source.close();
  }, [client]);
  return live;
}

const THEMES: { mode: ThemeMode; icon: LucideIcon; label: string }[] = [
  { mode: "light", icon: Sun, label: "Sáng" },
  { mode: "dark", icon: Moon, label: "Tối" },
  { mode: "system", icon: Monitor, label: "Theo hệ thống" },
];

function NavItem({ to, icon: Icon, label, count, tone, also = [] }: { to: string; icon: LucideIcon; label: string; count?: number; tone?: string; also?: string[] }) {
  const { pathname } = useLocation();
  const active = !!useMatch({ path: to, end: to === "/" }) || also.some((prefix) => pathname.startsWith(prefix));
  return (
    <NavLink
      to={to}
      aria-current={active ? "page" : undefined}
      className={`group relative flex h-10.5 items-center gap-3 rounded-[10px] px-3 text-[13px] font-medium transition-colors duration-150 ${
        active ? "bg-nav-active text-nav-active-fg" : "text-fg-2 hover:bg-surface-2 hover:text-fg"
      }`}
    >
      <span className={`absolute top-2.5 bottom-2.5 left-0 w-[3px] rounded-r bg-brand-500 transition-opacity ${active ? "opacity-100" : "opacity-0"}`} />
      <Icon size={19} strokeWidth={1.9} className={`shrink-0 transition-transform duration-150 ${active ? "scale-105" : ""}`} />
      <span className="flex-1">{label}</span>
      {!!count && <span className={`min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-semibold ${tone}`}>{count}</span>}
    </NavLink>
  );
}

export function Shell() {
  const [mode, setMode] = useTheme();
  const live = useLiveUpdates();
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const products = useQuery({ queryKey: ["products"], queryFn: api.products });
  const radar = useQuery({ queryKey: ["radar"], queryFn: api.radar });
  const running = products.data?.filter((p) => p.column === "running").length;
  const q = location.pathname === "/" ? (params.get("q") ?? "") : "";

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-56 shrink-0 flex-col border-r border-line bg-sidebar px-3 py-4">
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <span className="flex size-8 items-center justify-center rounded-[10px] bg-linear-to-br from-brand-500 to-violet-600 text-white shadow-brand">
            <Sparkles size={17} strokeWidth={2} />
          </span>
          <span className="text-[15px] font-bold tracking-tight">Affiliate Hub</span>
        </div>
        <p className="mb-2 px-3 text-[11px] font-medium text-fg-muted">Tổng quan</p>
        <nav className="space-y-1">
          <NavItem to="/" also={["/new", "/runs/", "/products/"]} icon={Clapperboard} label="Video" count={running} tone="bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300" />
          <NavItem to="/radar" icon={Radar} label="Radar" count={radar.data?.leads.length} tone="bg-pink-100 text-pink-700 dark:bg-pink-500/20 dark:text-pink-300" />
          <NavItem to="/links" icon={ChartNoAxesCombined} label="Link" />
          <NavItem to="/music" icon={Music2} label="Nhạc" />
        </nav>
      </aside>

      <div className="relative isolate flex min-w-0 flex-1 flex-col">
        <div aria-hidden className="mesh pointer-events-none fixed inset-y-0 right-0 left-56 -z-10 overflow-hidden">
          <div className="orb -top-40 right-[8%] size-[520px] animate-drift text-violet-400/15 dark:text-violet-500/20" />
          <div className="orb bottom-[-12rem] left-[12%] size-[460px] animate-drift-alt text-cyan-300/15 dark:text-cyan-500/10" />
        </div>
        <header className="sticky top-0 z-20 flex h-16 items-center gap-4 border-b border-line bg-app/80 px-5 backdrop-blur-md xl:px-8">
          <label className="relative w-full max-w-sm">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-fg-muted" />
            <input
              className="input h-9.5 py-0 pl-9"
              type="search"
              aria-label="Tìm sản phẩm"
              placeholder="Tìm sản phẩm theo tên hoặc id"
              value={q}
              onChange={(e) => {
                const value = e.target.value.trim();
                navigate({ pathname: "/", search: value ? `?q=${encodeURIComponent(value)}` : "" }, { replace: location.pathname === "/" });
              }}
            />
          </label>
          <div className="ml-auto flex items-center gap-4 text-xs text-fg-2">
            {radar.data && (
              <span title="Số trả lời Radar hôm nay / giới hạn mỗi ngày">
                Trả lời hôm nay <b className="font-semibold text-fg">{radar.data.repliedToday}/{radar.data.dailyLimit}</b>
              </span>
            )}
            <span className="flex items-center gap-1.5" title={live ? "Đang nhận cập nhật trực tiếp" : "Mất kết nối tới server, đang thử lại"}>
              <span className={`size-2 rounded-full ${live ? "bg-emerald-500" : "animate-pulse-soft bg-amber-500"}`} />
              {live ? "Trực tiếp" : "Đang kết nối lại"}
            </span>
            <div role="radiogroup" aria-label="Giao diện" className="flex rounded-control border border-line bg-surface p-0.5">
              {THEMES.map(({ mode: value, icon: Icon, label }) => (
                <button
                  key={value}
                  role="radio"
                  aria-checked={mode === value}
                  title={label}
                  aria-label={label}
                  onClick={() => setMode(value)}
                  className={`flex size-7 cursor-pointer items-center justify-center rounded-[7px] transition-colors ${
                    mode === value ? "bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-200" : "text-fg-muted hover:text-fg"
                  }`}
                >
                  <Icon size={15} />
                </button>
              ))}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] px-5 py-6 xl:px-8 xl:py-8">
          <div key={location.pathname} className="animate-slide-up">
            <Outlet />
          </div>
        </main>
      </div>
      <Toaster />
    </div>
  );
}
