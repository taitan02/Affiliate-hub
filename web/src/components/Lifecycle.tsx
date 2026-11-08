import { useMutation } from "@tanstack/react-query";
import { Archive, ArchiveRestore, LoaderCircle, Trash2 } from "lucide-react";
import { useNavigate } from "react-router";
import type { ProductCard } from "@shared/contract";
import { api, type RunDetail } from "../api";
import { toast } from "./ui";

/** Archive or restore a product; `compact` is the icon-only form for board cards. */
export function ArchiveButton({ product, compact }: { product: Pick<ProductCard, "id" | "archived" | "column">; compact?: boolean }) {
  const { id, archived } = product;
  const toggle = useMutation({
    mutationFn: () => api.archive(id, !archived),
    onSuccess: () => toast(archived ? "Đã khôi phục sản phẩm." : "Đã lưu trữ. Xem lại ở tab Lưu trữ trên trang Video."),
    onError: (err) => toast(err.message, "error"),
  });
  const click = () => {
    if (!archived && product.column === "running" && !window.confirm("Sản phẩm đang chạy. Lưu trữ sẽ dừng các bước đang chạy. Tiếp tục?")) return;
    toggle.mutate();
  };
  const Icon = toggle.isPending ? LoaderCircle : archived ? ArchiveRestore : Archive;
  const label = archived ? "Khôi phục" : "Lưu trữ";

  return compact ? (
    <button
      title={label}
      aria-label={label}
      onClick={click}
      disabled={toggle.isPending}
      className="relative z-10 flex size-8 cursor-pointer items-center justify-center rounded-control text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
    >
      <Icon size={15} className={toggle.isPending ? "animate-spin" : ""} />
    </button>
  ) : (
    <button className="btn" onClick={click} disabled={toggle.isPending}>
      <Icon size={15} className={toggle.isPending ? "animate-spin" : ""} />
      {label}
    </button>
  );
}

/** Drops an unfinished run. Dropping a product's only run removes the product too, which the server decides. */
export function AbandonRun({ run }: { run: RunDetail }) {
  const navigate = useNavigate();
  const abandon = useMutation({
    mutationFn: () => api.abandonRun(run.id),
    onSuccess: ({ removed }) => {
      toast(removed === "product" ? "Đã bỏ phiên và xoá sản phẩm mới tạo." : "Đã bỏ phiên.");
      navigate(removed === "product" ? "/" : `/products/${run.productId}`, { replace: true });
    },
    onError: (err) => toast(err.message, "error"),
  });
  const confirm = () =>
    window.confirm(
      "Bỏ phiên này? Các bước đang chạy sẽ dừng, kết quả phân tích và lựa chọn bị xoá.\nNếu đây là lần làm đầu tiên của sản phẩm, cả sản phẩm cũng bị xoá (thư mục chuyển vào Thùng rác). Footage gốc không bị đụng tới.",
    ) && abandon.mutate();

  return (
    <button className="btn" onClick={confirm} disabled={abandon.isPending}>
      {abandon.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <Trash2 size={15} />}
      Bỏ phiên
    </button>
  );
}
