import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { CSV_FIELDS, type CsvMapping } from "@shared/contract";
import { api, type CsvPreview } from "../api";
import { platformLabel, vnd } from "../components/Posts";

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-stone-100 p-3 dark:bg-stone-900">
      <p className="text-xs text-stone-500">{label}</p>
      <p className="text-xl font-medium">{value}</p>
    </div>
  );
}

function ImportCsv() {
  const input = useRef<HTMLInputElement>(null);
  const [csv, setCsv] = useState("");
  const [preview, setPreview] = useState<CsvPreview>();
  const [mapping, setMapping] = useState<CsvMapping>({});
  const open = useMutation({
    mutationFn: async (file: File) => {
      const text = await file.text();
      const result = await api.previewOrders(text);
      setCsv(text);
      setPreview(result);
      setMapping(result.mapping);
    },
  });
  const save = useMutation({
    mutationFn: () => api.importOrders(csv, mapping),
    onSuccess: () => setPreview(undefined),
  });
  const error = open.error ?? save.error;

  return (
    <section className="card space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium">Nhập báo cáo Shopee Affiliate (CSV)</h2>
        <button className="btn" onClick={() => input.current?.click()} disabled={open.isPending}>Chọn file CSV</button>
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) open.mutate(file);
            e.target.value = "";
          }}
        />
      </div>
      {preview && (
        <>
          <p className="text-sm text-stone-500">{preview.count} dòng. Ghép cột rồi nhập, app sẽ nhớ cho lần sau.</p>
          <div className="grid gap-2 md:grid-cols-2">
            {CSV_FIELDS.map(({ key, label }) => (
              <label key={key} className="block">
                <span className="label">{label}</span>
                <select
                  className="input"
                  value={mapping[key] ?? ""}
                  onChange={(e) => setMapping({ ...mapping, [key]: e.target.value || undefined })}
                >
                  <option value="">Không dùng</option>
                  {preview.headers.map((h) => <option key={h}>{h}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div className="text-right">
            <button className="btn btn-primary" onClick={() => save.mutate()} disabled={save.isPending}>Nhập {preview.count} dòng</button>
          </div>
        </>
      )}
      {save.data && (
        <p className="text-sm text-stone-500">
          Đã nhập {save.data.imported} dòng, khớp {save.data.matched}, chưa khớp {save.data.unmatched}.
        </p>
      )}
      {error && <p className="text-sm text-red-600">{error.message}</p>}
    </section>
  );
}

export function Links() {
  const { data, error } = useQuery({ queryKey: ["links"], queryFn: api.links });
  if (error) return <p className="text-sm text-red-600">{error.message}</p>;
  if (!data) return null;
  const { posts, totals, unmatched } = data;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Đơn đã khớp" value={String(totals.orders)} />
        <Metric label="Hoa hồng chờ xử lý" value={vnd(totals.commissionPending)} />
        <Metric label="Hoa hồng hoàn thành" value={vnd(totals.commissionCompleted)} />
        <Metric label="Đơn huỷ" value={String(totals.cancelled)} />
      </div>
      {unmatched.orders > 0 && (
        <p className="text-sm text-stone-500">
          {unmatched.orders} dòng chưa khớp Sub_id nào, hoa hồng {vnd(unmatched.commission)}. Đây thường là đơn từ link không gắn Sub_id của app.
        </p>
      )}
      <ImportCsv />
      <section className="card overflow-x-auto p-5">
        <h2 className="mb-2 text-sm font-medium">Hiệu quả theo nơi đăng</h2>
        {posts.length === 0 ? (
          <p className="text-sm text-stone-500">Thêm nơi đăng ở trang sản phẩm để bắt đầu theo dõi.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-stone-500">
              <tr>
                <th className="py-1 pr-3 font-normal">Video</th>
                <th className="pr-3 font-normal">Nền tảng</th>
                <th className="pr-3 font-normal">Sub_id</th>
                <th className="pr-3 text-right font-normal">Đơn</th>
                <th className="pr-3 text-right font-normal">Giá trị</th>
                <th className="text-right font-normal">Hoa hồng</th>
              </tr>
            </thead>
            <tbody>
              {posts.map((post) => (
                <tr key={post.id} className="border-t border-stone-200 dark:border-stone-800">
                  <td className="py-1.5 pr-3"><Link className="underline" to={`/products/${post.productId}`}>{post.variantId}</Link></td>
                  <td className="pr-3">{platformLabel(post.platform)}{!post.postedAt && <span className="ml-1 text-xs text-stone-500">chưa đăng</span>}</td>
                  <td className="pr-3 text-xs text-stone-500">{post.tag}</td>
                  <td className="pr-3 text-right">{post.orders}</td>
                  <td className="pr-3 text-right">{vnd(post.amount)}</td>
                  <td className="text-right">{vnd(post.commissionCompleted + post.commissionPending)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
