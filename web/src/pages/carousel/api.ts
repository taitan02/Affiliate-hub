import type { CarouselCard, CarouselDetail, CriterionKey, Hook, IdeaBatch, IdeaRequest, MarketItem, MarketLoad, MarketOverview, PageInfo, Spec, Weights } from "@shared/carousel";
import type { Job } from "@shared/contract";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body;
}
const json = <T>(method: string, url: string, body?: unknown) =>
  request<T>(url, { method, ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });

export type CarouselJob = Job & { payload: Record<string, string> };
export type CarouselFull = CarouselDetail & { jobs: CarouselJob[] };

export const carouselApi = {
  market: () => request<MarketOverview>("/api/market"),
  setSource: (url: string) => json<MarketLoad>("PUT", "/api/market/source", { url }),
  reload: () => json<MarketLoad>("POST", "/api/market/reload"),
  setWeights: (weights: Weights) => json("PUT", "/api/market/weights", weights),

  ideas: () => request<IdeaBatch[]>("/api/ideas"),
  startIdeas: (body: IdeaRequest) => json<{ id: number }>("POST", "/api/ideas", body),
  moreIdeas: (batchId: number, feedback: string) => json<{ id: number }>("POST", `/api/ideas/${batchId}/again`, { feedback }),

  list: () => request<CarouselCard[]>("/api/carousels"),
  create: (batchId: number, index: number) => json<{ id: number }>("POST", "/api/carousels", { batchId, index }),
  one: (id: number) => request<CarouselFull>(`/api/carousels/${id}`),
  remove: (id: number) => json("DELETE", `/api/carousels/${id}`),

  savePage: (id: number, itemId: string, page: PageInfo) => json<{ ok: true }>("POST", `/api/carousels/${id}/products/${itemId}/page`, page),
  findImages: (id: number, itemId: string) => json("POST", `/api/carousels/${id}/products/${itemId}/images`, {}),
  addImage: (itemId: string, url: string) => json<{ images: number }>("POST", `/api/profiles/${itemId}/images`, { url }),
  setImages: (itemId: string, images: string[]) => json("PUT", `/api/profiles/${itemId}/images`, images),
  research: (id: number, itemId: string) => json("POST", `/api/carousels/${id}/products/${itemId}/research`, {}),
  rescore: (id: number, itemId: string, feedback: string) => json("POST", `/api/carousels/${id}/products/${itemId}/score`, { feedback }),
  replaceItem: (id: number, itemId: string, by: { itemId?: string; text?: string }) => json<{ item: MarketItem; rewrite: boolean }>("POST", `/api/carousels/${id}/products/${itemId}/replace`, by),
  suggestSwap: (id: number, itemId: string, feedback: string) => json<{ item: MarketItem; reason: string }[]>("POST", `/api/carousels/${id}/products/${itemId}/suggest`, { feedback }),
  setOverrides: (itemId: string, overrides: Partial<Record<CriterionKey, number>>) => json("PUT", `/api/profiles/${itemId}/overrides`, overrides),

  writeHooks: (id: number, body: { feedback?: string; index?: number }) => json("POST", `/api/carousels/${id}/hooks`, body),
  saveHooks: (id: number, hooks: Hook[], hook: number | null) => json("PUT", `/api/carousels/${id}/hooks`, { hooks, hook }),

  writeSlides: (id: number) => json("POST", `/api/carousels/${id}/slides`, {}),
  revise: (id: number, feedback: string, slide?: number) => json("POST", `/api/carousels/${id}/revise`, { feedback, slide }),
  saveSpec: (id: number, spec: Spec, ignored?: string[]) => json("PUT", `/api/carousels/${id}/spec`, { spec, ignored }),
  restore: (id: number, versionId: number) => json("POST", `/api/carousels/${id}/restore`, { versionId }),
  exportSlides: (id: number, form: FormData) => request<{ dir: string; zip: string }>(`/api/carousels/${id}/export`, { method: "POST", body: form }),
};
