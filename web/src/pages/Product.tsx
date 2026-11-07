import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import { api, media } from "../api";
import { Posts } from "../components/Posts";
import { Review } from "../components/Review";
import { Steps } from "../components/Steps";

export function Product() {
  const { id = "" } = useParams();
  const { data, error } = useQuery({ queryKey: ["product", id], queryFn: () => api.product(id) });
  if (error) return <p className="text-sm text-red-600">{error.message}</p>;
  if (!data) return null;
  const open = data.jobs.filter((j) => j.status !== "done" && j.status !== "cancelled");
  const recent = open.length > 0 ? open : data.jobs.slice(0, 8);

  return (
    <div className="space-y-4">
      <h1 className="font-medium">{data.id}</h1>
      {data.variants.map((variant) => (
        <section key={variant.id} className="card grid gap-4 p-5 md:grid-cols-[220px_1fr]">
          <div className="max-w-[220px]">
            {variant.video ? (
              <video controls preload="metadata" poster={variant.cover ? media(variant.cover) : undefined} src={media(variant.video)} className="w-full rounded-lg bg-black" />
            ) : (
              <div className="flex aspect-[9/16] items-center justify-center rounded-lg bg-stone-100 text-xs text-stone-500 dark:bg-stone-800">Chưa render</div>
            )}
          </div>
          <div className="min-w-0 space-y-3">
            <p className="text-sm font-medium">{variant.id}</p>
            <ol className="space-y-1 text-sm">
              {variant.scenes.map((scene) => (
                <li key={scene.id}><span className="text-xs text-stone-500">{scene.id}: </span>{scene.caption ?? scene.voice ?? scene.text}</li>
              ))}
            </ol>
            <Review productId={data.id} variant={variant} />
          </div>
        </section>
      ))}
      <Posts product={data} key={data.shopeeUrl ?? ""} />
      {data.extraVideos.length > 0 && (
        <section className="card p-5">
          <h2 className="mb-2 text-sm font-medium">Video khác</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {data.extraVideos.map((file) => (
              <video key={file} controls preload="metadata" src={media(file)} className="w-full rounded-lg bg-black" />
            ))}
          </div>
        </section>
      )}
      {recent.length > 0 && (
        <section className="card p-5">
          <h2 className="mb-2 text-sm font-medium">Tiến trình</h2>
          <Steps jobs={[...recent].reverse()} />
        </section>
      )}
    </div>
  );
}
