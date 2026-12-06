import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Images } from "lucide-react";
import { Link } from "react-router";
import { IDEA_FORMATS, type CarouselStage } from "@shared/carousel";
import { Badge, EmptyState, ErrorState, type Tone } from "../../components/ui";
import { when } from "../../components/Scans";
import { carouselApi } from "./api";

const STAGE: Record<CarouselStage, { label: string; tone: Tone }> = {
  profiles: { label: "Hồ sơ sản phẩm", tone: "slate" },
  hooks: { label: "Chọn hook", tone: "amber" },
  slides: { label: "Nội dung", tone: "blue" },
  export: { label: "Đã xuất ảnh", tone: "emerald" },
};

export function CarouselList() {
  const { data, error, refetch } = useQuery({ queryKey: ["carousels"], queryFn: carouselApi.list });
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <div className="skeleton h-60 rounded-card" />;
  if (!data.length)
    return (
      <EmptyState icon={Images} title="Chưa có carousel nào" action={<Link to="/carousel" className="btn btn-primary">Lên ý tưởng</Link>}>
        Chọn một ý tưởng ở tab Ý tưởng để bắt đầu.
      </EmptyState>
    );
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {data.map((c) => (
        <Link key={c.id} to={`/carousel/${c.id}`} className="card group flex flex-col p-4 transition hover:shadow-card-hover">
          <div className="flex items-center gap-2">
            <Badge tone={STAGE[c.stage].tone}>{STAGE[c.stage].label}</Badge>
            <span className="text-[11px] text-fg-muted">{IDEA_FORMATS[c.format]} · {c.itemCount} sản phẩm</span>
          </div>
          <h3 className="mt-2 text-[14px] leading-snug font-bold">{c.title}</h3>
          <p className="mt-auto flex items-center justify-between pt-3 text-[11px] text-fg-muted">
            #{c.id} · {when(c.createdAt).ago}
            <ArrowRight size={14} className="transition group-hover:translate-x-0.5" />
          </p>
        </Link>
      ))}
    </div>
  );
}
