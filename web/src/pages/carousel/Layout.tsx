import { useQuery } from "@tanstack/react-query";
import { Database, Images, Lightbulb, type LucideIcon } from "lucide-react";
import { NavLink, Outlet, useLocation } from "react-router";
import { PageHeader } from "../../components/ui";
import { carouselApi } from "./api";

export function CarouselLayout() {
  const { pathname } = useLocation();
  const market = useQuery({ queryKey: ["market"], queryFn: carouselApi.market });
  const list = useQuery({ queryKey: ["carousels"], queryFn: carouselApi.list });
  const tabs: { to: string; label: string; icon: LucideIcon; count?: number; alert?: boolean }[] = [
    { to: "/carousel", label: "Ý tưởng", icon: Lightbulb },
    { to: "/carousel/list", label: "Đang làm", icon: Images, count: list.data?.filter((c) => !c.exportedAt).length },
    { to: "/carousel/data", label: "Dữ liệu", icon: Database, alert: market.data ? !market.data.items.length : false },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Carousel TikTok" description="Lên ý tưởng từ dữ liệu tham khảo, chọn hook, viết nội dung, xuất bộ ảnh 9:16. Mục tiêu: kéo follow cho kênh." />
      <nav aria-label="Carousel" className="flex gap-1 overflow-x-auto border-b border-line">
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
            {!!count && <span className="min-w-5 rounded-full bg-brand-100 px-1.5 text-center text-[11px] leading-5 font-semibold text-brand-700 tabular-nums dark:bg-brand-500/20 dark:text-brand-200">{count}</span>}
            {alert && <span className="size-1.5 rounded-full bg-amber-500" aria-label="Cần nạp dữ liệu" />}
          </NavLink>
        ))}
      </nav>
      <div key={pathname} className="animate-fade-in">
        <Outlet />
      </div>
    </div>
  );
}
