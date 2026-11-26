import { useMutation, useQuery } from "@tanstack/react-query";
import { Ban, ChartNoAxesCombined, CircleCheck, FileSpreadsheet, Hourglass, LoaderCircle, ShoppingCart, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { CSV_FIELDS, type CsvMapping } from "@shared/contract";
import { api, type CsvPreview } from "../api";
import { PlatformBadge, vnd } from "../components/Posts";
import { Badge, Callout, EmptyState, ErrorState, PageHeader, StatTile } from "../components/ui";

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
    <section className="card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-[10px] bg-orange-100 text-orange-600 dark:bg-orange-500/20 dark:text-orange-300">
            <FileSpreadsheet size={19} />
          </span>
          <div>
            <h2 className="text-base font-bold">Nhập báo cáo Shopee Affiliate</h2>
            <p className="text-xs text-fg-muted">File CSV xuất từ trang Shopee Affiliate. Đơn được khớp với video qua Sub_id.</p>
          </div>
        </div>
        <button className="btn" onClick={() => input.current?.click()} disabled={open.isPending}>
          {open.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <Upload size={15} />}
          {open.isPending ? "Đang đọc…" : "Chọn file CSV"}
        </button>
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
        <div className="mt-5 animate-slide-up space-y-4 border-t border-line pt-5">
          <p className="text-[13px] text-fg-2">
            <b className="text-fg">{preview.count} dòng.</b> Ghép cột rồi nhập, app sẽ nhớ cho lần sau.
          </p>
          <div className="grid gap-3 lg:grid-cols-3">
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
          <div className="flex justify-end gap-2">
            <button className="btn" onClick={() => setPreview(undefined)}>Huỷ</button>
            <button className="btn btn-primary" onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending && <LoaderCircle size={15} className="animate-spin" />}
              Nhập {preview.count} dòng
            </button>
          </div>
        </div>
      )}
      {(save.data || error) && (
        <div className="mt-4">
          {error ? (
            <Callout kind="error" title="Không nhập được file">{error.message}</Callout>
          ) : (
            <Callout kind="success" title={`Đã nhập ${save.data!.imported} dòng`}>
              Khớp {save.data!.matched}, chưa khớp {save.data!.unmatched}.
            </Callout>
          )}
        </div>
      )}
    </section>
  );
}

export function Links() {
  const { data, error, refetch } = useQuery({ queryKey: ["links"], queryFn: api.links });

  return (
    <div className="space-y-6">
      <PageHeader title="Hiệu quả affiliate" description="Theo dõi đơn hàng và hoa hồng của từng video, từng nơi đăng." />
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton h-[98px] rounded-card" />)}
          </div>
          <div className="skeleton h-64 rounded-card" />
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <StatTile icon={ShoppingCart} label="Đơn đã khớp" value={data.totals.orders} tone="blue" />
            <StatTile icon={Hourglass} label="Hoa hồng chờ xử lý" value={data.totals.commissionPending} format={vnd} tone="amber" />
            <StatTile icon={CircleCheck} label="Hoa hồng hoàn thành" value={data.totals.commissionCompleted} format={vnd} tone="emerald" />
            <StatTile icon={Ban} label="Đơn huỷ" value={data.totals.cancelled} tone="rose" />
          </div>
          {data.radar.orders > 0 && (
            <Callout kind="info" title={`${data.radar.orders} đơn từ câu trả lời Radar`}>
              Hoa hồng {vnd(data.radar.commission)}, đã cộng vào tổng ở trên. Chi tiết theo nguồn, nhu cầu và từ khoá ở Radar, tab Xu hướng.
            </Callout>
          )}
          {data.unmatched.orders > 0 && (
            <Callout kind="warning" title={`${data.unmatched.orders} đơn chưa khớp Sub_id nào`}>
              Hoa hồng {vnd(data.unmatched.commission)}. Thường là đơn từ link không gắn Sub_id của app.
            </Callout>
          )}
          <ImportCsv />
          <section className="card overflow-hidden">
            <h2 className="px-6 pt-5 pb-4 text-base font-bold">Hiệu quả theo nơi đăng</h2>
            {data.posts.length === 0 ? (
              <div className="px-6 pb-6">
                <EmptyState icon={ChartNoAxesCombined} title="Chưa theo dõi nơi đăng nào">
                  Mở trang một sản phẩm, thêm nơi đăng để có Sub_id riêng. Đơn có Sub_id đó sẽ hiện ở đây sau khi nhập CSV.
                </EmptyState>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead className="bg-surface-2 text-left text-xs text-fg-muted">
                    <tr>
                      <th className="py-2.5 pr-3 pl-6 font-semibold">Video</th>
                      <th className="pr-3 font-semibold">Nền tảng</th>
                      <th className="pr-3 font-semibold">Sub_id</th>
                      <th className="pr-3 text-right font-semibold">Đơn</th>
                      <th className="pr-3 text-right font-semibold">Giá trị</th>
                      <th className="pr-6 text-right font-semibold">Hoa hồng</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-subtle">
                    {data.posts.map((post) => (
                      <tr key={post.id} className="h-13 transition-colors hover:bg-surface-2">
                        <td className="pr-3 pl-6">
                          <Link className="font-mono text-xs font-medium text-brand-600 hover:underline dark:text-brand-300" to={`/products/${post.productId}`}>{post.variantId}</Link>
                        </td>
                        <td className="pr-3">
                          <span className="flex items-center gap-2">
                            <PlatformBadge platform={post.platform} />
                            {!post.postedAt && <Badge tone="slate">Chưa đăng</Badge>}
                          </span>
                        </td>
                        <td className="pr-3 font-mono text-xs text-fg-muted">{post.tag}</td>
                        <td className="pr-3 text-right tabular-nums">{post.orders}</td>
                        <td className="pr-3 text-right tabular-nums">{vnd(post.amount)}</td>
                        <td className="pr-6 text-right font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                          {vnd(post.commissionCompleted + post.commissionPending)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
