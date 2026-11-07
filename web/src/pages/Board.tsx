import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import type { ProductCard } from "@shared/contract";
import { api } from "../api";

const COLUMNS: { key: ProductCard["column"]; title: string }[] = [
  { key: "choosing", title: "Chờ chọn" },
  { key: "running", title: "Đang chạy" },
  { key: "review", title: "Chờ duyệt" },
  { key: "rendered", title: "Đã render" },
];

export function Board() {
  const { data: all, error } = useQuery({ queryKey: ["products"], queryFn: api.products });
  const q = useSearchParams()[0].get("q")?.toLowerCase() ?? "";
  if (error) return <p className="text-sm text-red-600">{error.message}</p>;
  if (!all) return null;
  const data = q ? all.filter((p) => p.id.includes(q)) : all;
  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-stone-500">{data.length} sản phẩm</p>
        <Link to="/new" className="btn btn-primary">Tạo video</Link>
      </div>
      <div className="grid gap-3 md:grid-cols-4">
        {COLUMNS.map(({ key, title }) => {
          const items = data.filter((p) => p.column === key);
          return (
            <section key={key} className="min-w-0 rounded-xl bg-stone-100 p-2 dark:bg-stone-900">
              <h2 className="mb-2 px-1 text-xs text-stone-500">{title} · {items.length}</h2>
              <div className="space-y-2">
                {items.map((p) => (
                  <Link
                    key={p.id}
                    to={key === "choosing" && p.activeRunId ? `/runs/${p.activeRunId}` : `/products/${p.id}`}
                    className="card block p-2 text-sm hover:border-stone-400"
                  >
                    <span className="block break-words">{p.id}</span>
                    {p.note && <span className={`text-xs ${p.failed ? "text-red-600" : "text-stone-500"}`}>{p.note}</span>}
                    {!p.note && p.variants.length > 1 && (
                      <span className="text-xs text-stone-500">{p.variants.length} biến thể</span>
                    )}
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
