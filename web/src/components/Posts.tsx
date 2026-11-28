import { useMutation } from "@tanstack/react-query";
import { Copy, ExternalLink, Link2, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { PLATFORMS, type Post } from "@shared/contract";
import { api, type ProductDetail } from "../api";
import { Callout, copy, toast } from "./ui";

export const vnd = (value: number) => `${value.toLocaleString("vi-VN")}₫`;
export const platformLabel = (key: string) => PLATFORMS.find((p) => p.key === key)?.label ?? key;

const PLATFORM_STYLE: Record<string, string> = {
  tiktok: "bg-slate-900 text-white dark:bg-white dark:text-slate-900",
  shopee: "bg-orange-500 text-white",
  facebook: "bg-blue-600 text-white",
  youtube: "bg-red-600 text-white",
  threads: "bg-slate-700 text-white dark:bg-slate-200 dark:text-slate-900",
  comment: "bg-violet-500 text-white",
};

export function PlatformBadge({ platform }: { platform: string }) {
  const code = PLATFORMS.find((p) => p.key === platform)?.code ?? "?";
  return (
    <span className="inline-flex items-center gap-2 text-[13px] font-medium">
      <span className={`flex size-6 shrink-0 items-center justify-center rounded-md text-[10px] font-bold uppercase ${PLATFORM_STYLE[platform] ?? "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-100"}`}>
        {code}
      </span>
      {platformLabel(platform)}
    </span>
  );
}

function Row({ post }: { post: Post }) {
  const [link, setLink] = useState(post.affiliateLink ?? "");
  const [url, setUrl] = useState(post.postUrl ?? "");
  const update = useMutation({
    mutationFn: (body: Parameters<typeof api.updatePost>[1]) => api.updatePost(post.id, body),
    onSuccess: (_, body) => body.posted === undefined && toast("Đã lưu."),
  });
  const remove = useMutation({ mutationFn: () => api.deletePost(post.id) });
  const hasOrders = post.orders + post.cancelled > 0;

  return (
    <li className="space-y-2.5 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <PlatformBadge platform={post.platform} />
          <span className="font-mono text-xs text-fg-muted">{post.variantId}</span>
          <span className="text-xs text-fg-2">{post.orders} đơn</span>
          {post.commissionCompleted + post.commissionPending > 0 && (
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">{vnd(post.commissionCompleted + post.commissionPending)}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            aria-pressed={!!post.postedAt}
            className={`chip ${post.postedAt ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200" : ""}`}
            onClick={() => update.mutate({ posted: !post.postedAt })}
          >
            {post.postedAt ? "Đã đăng" : "Chưa đăng"}
          </button>
          <button className="btn h-8 px-2.5 text-xs" onClick={() => void copy(post.tag, "Sub_id")} title="Copy Sub_id">
            <Copy size={13} />
            <span className="font-mono">{post.tag}</span>
          </button>
          {!hasOrders && (
            <button
              aria-label="Xoá nơi đăng"
              title="Xoá nơi đăng"
              className="flex size-8 cursor-pointer items-center justify-center rounded-control text-fg-muted transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
              onClick={() => window.confirm("Xoá nơi đăng này?") && remove.mutate()}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>
      <div className="grid gap-2 lg:grid-cols-2">
        <input
          className="input"
          aria-label="Link affiliate"
          value={link}
          placeholder="Dán link affiliate đã tạo"
          onChange={(e) => setLink(e.target.value)}
          onBlur={() => link !== (post.affiliateLink ?? "") && update.mutate({ affiliateLink: link })}
        />
        <input
          className="input"
          aria-label="Link bài đăng"
          value={url}
          placeholder="Link bài đăng"
          onChange={(e) => setUrl(e.target.value)}
          onBlur={() => url !== (post.postUrl ?? "") && update.mutate({ postUrl: url })}
        />
      </div>
      {(update.error ?? remove.error) && <Callout kind="error">{(update.error ?? remove.error)!.message}</Callout>}
    </li>
  );
}

/** With `only`, lists and adds posts of that one variant. */
export function Posts({ product, only }: { product: ProductDetail; only?: string }) {
  const [shopeeUrl, setShopeeUrl] = useState(product.shopeeUrl ?? "");
  const [picked, setPicked] = useState(product.variants[0]?.id ?? "");
  const variantId = only ?? picked;
  const posts = only ? product.posts.filter((p) => p.variantId === only) : product.posts;
  const [platform, setPlatform] = useState<string>(PLATFORMS[0].key);
  const save = useMutation({ mutationFn: () => api.setShopeeUrl(product.id, shopeeUrl), onSuccess: () => toast("Đã lưu link Shopee.") });
  const add = useMutation({ mutationFn: () => api.addPost(product.id, { variantId, platform }) });

  return (
    <section className="card p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <Link2 size={18} className="text-brand-500" /> Đăng và link
        </h2>
        <a className="btn h-8 px-2.5 text-xs" href="https://affiliate.shopee.vn" target="_blank" rel="noreferrer">
          <ExternalLink size={13} /> Mở Shopee Affiliate
        </a>
      </div>
      <label className="mb-4 block">
        <span className="label">Link sản phẩm Shopee gốc</span>
        <input
          className="input"
          value={shopeeUrl}
          onChange={(e) => setShopeeUrl(e.target.value)}
          onBlur={() => shopeeUrl !== (product.shopeeUrl ?? "") && save.mutate()}
        />
      </label>
      {(only || product.variants.length > 0) && (
        <div className="flex flex-wrap items-end gap-2 rounded-xl bg-surface-2 p-3">
          {!only && (
            <label>
              <span className="label">Biến thể</span>
              <select className="input w-auto font-mono" value={variantId} onChange={(e) => setPicked(e.target.value)}>
                {product.variants.map((v) => <option key={v.id}>{v.id}</option>)}
              </select>
            </label>
          )}
          <label>
            <span className="label">Nền tảng</span>
            <select className="input w-auto" value={platform} onChange={(e) => setPlatform(e.target.value)}>
              {PLATFORMS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          </label>
          <button className="btn" onClick={() => add.mutate()} disabled={add.isPending}>
            <Plus size={15} /> Thêm nơi đăng
          </button>
        </div>
      )}
      {(save.error ?? add.error) && <div className="mt-3"><Callout kind="error">{(save.error ?? add.error)!.message}</Callout></div>}
      {posts.length > 0 ? (
        <ul className="mt-5 divide-y divide-line-subtle">
          {posts.map((post) => <Row key={post.id} post={post} />)}
        </ul>
      ) : (
        <p className="mt-4 text-[13px] text-fg-muted">Chưa có nơi đăng. Thêm một nơi để lấy Sub_id riêng, rồi tạo link affiliate trên Shopee với Sub_id đó.</p>
      )}
    </section>
  );
}
