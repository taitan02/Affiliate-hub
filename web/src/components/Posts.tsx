import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { PLATFORMS, type Post } from "@shared/contract";
import { api, type ProductDetail } from "../api";

export const vnd = (value: number) => `${value.toLocaleString("vi-VN")}₫`;
export const platformLabel = (key: string) => PLATFORMS.find((p) => p.key === key)?.label ?? key;

function Row({ post }: { post: Post }) {
  const [link, setLink] = useState(post.affiliateLink ?? "");
  const [url, setUrl] = useState(post.postUrl ?? "");
  const update = useMutation({ mutationFn: (body: Parameters<typeof api.updatePost>[1]) => api.updatePost(post.id, body) });
  const remove = useMutation({ mutationFn: () => api.deletePost(post.id) });
  const hasOrders = post.orders + post.cancelled > 0;

  return (
    <li className="space-y-2 py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {platformLabel(post.platform)} · {post.variantId}
          <span className="ml-2 text-xs text-stone-500">
            {post.orders} đơn · {vnd(post.commissionCompleted + post.commissionPending)}
          </span>
        </span>
        <span className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs">
            <input type="checkbox" checked={!!post.postedAt} onChange={(e) => update.mutate({ posted: e.target.checked })} />
            Đã đăng
          </label>
          <button className="btn py-0.5 text-xs" onClick={() => void navigator.clipboard.writeText(post.tag)}>Copy Sub_id: {post.tag}</button>
          {!hasOrders && (
            <button className="btn py-0.5 text-xs" onClick={() => window.confirm("Xoá nơi đăng này?") && remove.mutate()}>Xoá</button>
          )}
        </span>
      </div>
      <div className="grid gap-2 md:grid-cols-2">
        <input
          className="input"
          value={link}
          placeholder="Dán link affiliate đã tạo"
          onChange={(e) => setLink(e.target.value)}
          onBlur={() => link !== (post.affiliateLink ?? "") && update.mutate({ affiliateLink: link })}
        />
        <input
          className="input"
          value={url}
          placeholder="Link bài đăng"
          onChange={(e) => setUrl(e.target.value)}
          onBlur={() => url !== (post.postUrl ?? "") && update.mutate({ postUrl: url })}
        />
      </div>
    </li>
  );
}

export function Posts({ product }: { product: ProductDetail }) {
  const [shopeeUrl, setShopeeUrl] = useState(product.shopeeUrl ?? "");
  const [variantId, setVariantId] = useState(product.variants[0]?.id ?? "");
  const [platform, setPlatform] = useState<string>(PLATFORMS[0].key);
  const save = useMutation({ mutationFn: () => api.setShopeeUrl(product.id, shopeeUrl) });
  const add = useMutation({ mutationFn: () => api.addPost(product.id, { variantId, platform }) });

  return (
    <section className="card p-5">
      <h2 className="mb-3 text-sm font-medium">Đăng và link</h2>
      <label className="mb-3 block">
        <span className="label">Link sản phẩm Shopee gốc</span>
        <input
          className="input"
          value={shopeeUrl}
          onChange={(e) => setShopeeUrl(e.target.value)}
          onBlur={() => shopeeUrl !== (product.shopeeUrl ?? "") && save.mutate()}
        />
      </label>
      {product.variants.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <select className="input w-auto" value={variantId} onChange={(e) => setVariantId(e.target.value)}>
            {product.variants.map((v) => <option key={v.id}>{v.id}</option>)}
          </select>
          <select className="input w-auto" value={platform} onChange={(e) => setPlatform(e.target.value)}>
            {PLATFORMS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
          <button className="btn" onClick={() => add.mutate()} disabled={add.isPending}>Thêm nơi đăng</button>
          <a className="text-sm text-blue-600 underline" href="https://affiliate.shopee.vn" target="_blank" rel="noreferrer">Mở Shopee Affiliate</a>
        </div>
      )}
      <ul className="mt-2 divide-y divide-stone-200 dark:divide-stone-800">
        {product.posts.map((post) => <Row key={post.id} post={post} />)}
      </ul>
    </section>
  );
}
