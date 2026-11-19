import { useMutation } from "@tanstack/react-query";
import { Clapperboard, Copy, LoaderCircle, Plus, ScanSearch, Sparkles, X, Zap } from "lucide-react";
import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { variantLabel, type Stage, type VariantRequest } from "@shared/contract";
import { api, variantCover, type ProductDetail } from "../api";
import { vnd } from "./Posts";
import { Badge, Callout, RadioCard, Segmented, toast } from "./ui";

export const RUN_STAGE: Partial<Record<Stage, string>> = { analyzing: "đang phân tích", choosing: "chờ chọn", producing: "đang sản xuất" };
const OPENING: Record<string, string> = { footage: "Mở bằng cảnh quay", checklist: "Mở bằng checklist", chat: "Mở bằng tin nhắn", search: "Mở bằng ô tìm kiếm" };

/** A track path from the library or a variant's cut file, compared by name since the two never share a folder. */
export const trackName = (file: string) => file.split("/").pop()!.replace(/\.\w+$/, "");

/** Variants in their natural order: V1, V2…, then studio-made ones by name. */
export function variantOrder(productId: string, ids: string[]) {
  const rank = (id: string) => {
    const label = variantLabel(productId, id);
    return /^V\d+$/.test(label) ? Number(label.slice(1)) : 1000;
  };
  return [...new Set(ids)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

export function VariantGrid({ product, onOpen }: { product: ProductDetail; onOpen: (variantId: string) => void }) {
  const navigate = useNavigate();
  const ids = variantOrder(product.id, [...product.variants.map((v) => v.id), ...product.openRuns.map((r) => r.variantId)]);
  const sales = new Map(
    ids.map((id) => {
      const mine = product.posts.filter((p) => p.variantId === id);
      return [id, { orders: mine.reduce((n, p) => n + p.orders, 0), commission: mine.reduce((n, p) => n + p.commissionPending + p.commissionCompleted, 0) }];
    }),
  );
  const best = ids.reduce<string | null>((top, id) => {
    const s = sales.get(id)!;
    const t = top ? sales.get(top)! : null;
    return s.orders > 0 && (!t || s.commission > t.commission || (s.commission === t.commission && s.orders > t.orders)) ? id : top;
  }, null);

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
      {ids.map((id) => {
        const variant = product.variants.find((v) => v.id === id);
        const open = product.openRuns.find((r) => r.variantId === id);
        const use = product.used.find((u) => u.variantId === id);
        const hook = use?.chosen ? use.hooks[0] : undefined;
        const s = sales.get(id)!;
        const details = use?.chosen
          ? [use.opening && OPENING[use.opening], use.audio === "music" ? "Chỉ nhạc" : use.voice && `Giọng ${use.voice}`, use.track && `Nhạc ${trackName(use.track)}`].filter(Boolean)
          : [];
        return (
          <button
            key={id}
            onClick={() => (open && !variant ? navigate(`/runs/${open.id}`) : onOpen(id))}
            className={`card flex cursor-pointer gap-3 p-3 text-left transition duration-200 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-card-hover dark:hover:border-brand-500/50 ${id === best ? "border-emerald-400 ring-2 ring-emerald-500/20 dark:border-emerald-500/60" : ""}`}
          >
            <div className="w-20 shrink-0">
              {variant && variantCover(product.id, variant) ? (
                <img src={variantCover(product.id, variant)!} alt="" className="aspect-[9/16] w-full rounded-lg bg-slate-900 object-cover" />
              ) : (
                <div className="flex aspect-[9/16] w-full items-center justify-center rounded-lg bg-linear-to-br from-slate-800 to-slate-900 text-slate-400">
                  {open ? <LoaderCircle size={20} className="animate-spin" /> : <Clapperboard size={20} strokeWidth={1.5} />}
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-bold">{variantLabel(product.id, id)}</span>
                {open ? (
                  <Badge tone="blue" pulse={open.stage !== "choosing"}>{RUN_STAGE[open.stage]}</Badge>
                ) : (
                  <Badge tone={variant?.video || variant?.onDrive ? "emerald" : "amber"}>{variant?.video ? "Đã render" : variant?.onDrive ? "Trên Drive" : "Chờ render"}</Badge>
                )}
                {id === best && (
<Badge tone="emerald">Bán tốt nhất</Badge>
                )}
              </div>
              {hook ? (
                <p className="line-clamp-3 text-[13px] leading-5 font-semibold">
                  {hook.angle && <span className="block truncate text-xs font-semibold text-brand-600 dark:text-brand-300">{hook.angle}</span>}"{hook.line}"
                </p>
              ) : (
                <p className="text-xs text-fg-muted">{open ? "Chưa chọn hook" : "Không rõ hook"}</p>
              )}
              {details.length > 0 && <p className="line-clamp-2 text-xs text-fg-muted">{details.join(" · ")}</p>}
              <p className="text-xs text-fg-2">
                {s.orders} đơn
                {s.commission > 0 && <span className="ml-2 font-semibold text-emerald-600 dark:text-emerald-400">{vnd(s.commission)}</span>}
              </p>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function NewVariantButton({ product }: { product: ProductDetail }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState(0);
  // Studio-made products have no run, so the app does not know where their footage is.
  const disabled = !product.run;
  return (
    <>
      <button
        className="btn btn-primary"
        disabled={disabled}
        title={disabled ? "Sản phẩm làm trong studio trước khi có app: không biết thư mục footage" : undefined}
        onClick={() => {
          setForm((n) => n + 1);
          dialog.current?.showModal();
        }}
      >
        <Plus size={15} /> Biến thể mới
      </button>
      <dialog
        ref={dialog}
        className="m-auto w-[min(36rem,calc(100%-2rem))] rounded-card border border-line bg-surface p-0 text-fg shadow-card backdrop:bg-black/50 backdrop:backdrop-blur-sm"
      >
        <VariantForm key={form} product={product} onClose={() => dialog.current?.close()} />
      </dialog>
    </>
  );
}

function VariantForm({ product, onClose }: { product: ProductDetail; onClose: () => void }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<VariantRequest["mode"]>("fast");
  const [note, setNote] = useState("");
  const [count, setCount] = useState<"1" | "2" | "3">("1");
  const create = useMutation({
    mutationFn: () => api.createVariants(product.id, { mode, note: note.trim() || undefined, count: Number(count) }),
    onSuccess: (runs) => {
      onClose();
      toast(runs.length > 1 ? `Đã tạo ${runs.length} biến thể, phân tích lần lượt.` : "Đã tạo biến thể mới.");
      navigate(`/runs/${runs[0]!.id}`);
    },
  });

  return (
    <form
      className="space-y-5 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate();
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold">Biến thể mới</h3>
          <p className="text-xs text-fg-muted">Đi lại phân tích, chọn option, sản xuất. Claude được cho biết các biến thể đã có để chọn hook, giọng, nhạc khác.</p>
        </div>
        <button type="button" className="btn size-8 shrink-0 p-0" aria-label="Đóng" onClick={onClose}>
          <X size={15} />
        </button>
      </div>

      <div role="radiogroup" aria-label="Cách phân tích" className="grid gap-3 sm:grid-cols-2">
        {([
          ["fast", Zap, "Nhanh", "Dùng lại frame và lời chép footage, chỉ chạy lại Claude"],
          ["full", ScanSearch, "Phân tích lại", "Đọc lại footage từ đầu, lâu hơn"],
        ] as const).map(([value, Icon, title, hint]) => (
          <RadioCard key={value} selected={mode === value} onSelect={() => setMode(value)} className="flex gap-3">
            <Icon size={18} className="mt-0.5 shrink-0 text-brand-500" />
            <span className="pr-6">
              <span className="block font-semibold">{title}</span>
              <span className="text-xs text-fg-muted">{hint}</span>
            </span>
          </RadioCard>
        ))}
      </div>

      <label className="block">
        <span className="label">Hướng cho biến thể (tuỳ chọn)</span>
        <textarea
          className="input min-h-18 resize-y leading-5"
          value={note}
          maxLength={500}
          placeholder="Ví dụ: vui hơn, nhắm dân văn phòng"
          onChange={(e) => setNote(e.target.value)}
        />
      </label>

      <div>
        <p className="label">Số biến thể</p>
        <Segmented
          label="Số biến thể"
          items={(["1", "2", "3"] as const).map((n) => ({ key: n, label: n }))}
          value={count}
          onChange={setCount}
        />
        {count !== "1" && <p className="mt-1.5 text-xs text-fg-muted">Phân tích lần lượt; biến thể sau tránh cả hook đã đề xuất cho biến thể trước.</p>}
      </div>

      {create.error && <Callout kind="error">{create.error.message}</Callout>}

      <div className="flex justify-end gap-2">
        <button type="button" className="btn" onClick={onClose}>
          Huỷ
        </button>
        <button className="btn btn-primary" disabled={create.isPending}>
          {create.isPending ? <LoaderCircle size={15} className="animate-spin" /> : count === "1" ? <Sparkles size={15} /> : <Copy size={15} />}
          Tạo {count === "1" ? "biến thể" : `${count} biến thể`}
        </button>
      </div>
    </form>
  );
}
