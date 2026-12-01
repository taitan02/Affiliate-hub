import { MessagesSquare, Scale, type LucideIcon } from "lucide-react";
import type { SeriesKind, VideoKind } from "@shared/contract";

// Class names are spelled out per kind so Tailwind finds them; both kinds share the Board and Workspace pages.
type Series = {
  path: string;
  label: string;
  icon: LucideIcon;
  heading: string;
  blurb: string;
  hero: string;
  /** Versus videos are still made in chat, so their board has no create button. */
  canCreate: boolean;
  cardHover: string;
  link: string;
  number: string;
  stepActive: string;
  stepNow: string;
  stepNowText: string;
};

export const SERIES: Record<SeriesKind, Series> = {
  buyers: {
    path: "/buyers",
    label: "Người mua nói gì",
    icon: MessagesSquare,
    heading: "Video dựng từ đánh giá thật của người mua",
    blurb: "Đọc review từ nhiều shop, chọn chủ đề, viết lời theo từng cụm, rồi sửa theo từng bản. Bạn tự bấm Render.",
    hero: "from-amber-500 via-orange-500 to-rose-500 shadow-orange-500/20",
    canCreate: true,
    cardHover: "hover:border-amber-300 dark:hover:border-amber-500/50",
    link: "text-amber-700 dark:text-amber-300",
    number: "text-amber-600 dark:text-amber-400",
    stepActive: "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200",
    stepNow: "bg-amber-500 text-white",
    stepNowText: "text-amber-600 dark:text-amber-400",
  },
  versus: {
    path: "/versus",
    label: "So sánh",
    icon: Scale,
    heading: "Video so sánh hai sản phẩm",
    blurb: "Đặt hai sản phẩm cạnh nhau, thỏ dẫn chuyện, trả lời câu hỏi đáng thêm tiền hay không. Hiện vẫn dựng trong chat; ở đây để xem lại kịch bản, giọng và các bản.",
    hero: "from-teal-500 via-cyan-600 to-sky-700 shadow-cyan-600/20",
    canCreate: false,
    cardHover: "hover:border-teal-300 dark:hover:border-teal-500/50",
    link: "text-teal-700 dark:text-teal-300",
    number: "text-teal-600 dark:text-teal-400",
    stepActive: "bg-teal-50 text-teal-800 dark:bg-teal-500/15 dark:text-teal-200",
    stepNow: "bg-teal-500 text-white",
    stepNowText: "text-teal-600 dark:text-teal-400",
  },
};

export const videoPath = (kind: VideoKind, id: string) => (kind === "footage" ? `/products/${id}` : `${SERIES[kind].path}/${id}`);
export const videoLabel = (kind: VideoKind) => (kind === "footage" ? "Video footage" : SERIES[kind].label);
