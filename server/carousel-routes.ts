import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { weightsSchema } from "../shared/carousel.ts";
import {
  addImageUrl,
  carouselDetail,
  createCarousel,
  deleteCarousel,
  listCarousels,
  listIdeaBatches,
  replaceItem,
  restoreVersion,
  saveExport,
  saveHooks,
  savePage,
  saveSpec,
  setImages,
  setOverrides,
  startHooks,
  startIdeas,
  startImages,
  startMoreIdeas,
  startResearch,
  startRevise,
  startScore,
  startSlides,
  suggestSwap,
} from "./carousel.ts";
import { marketOverview, reloadMarket, saveMarketSource, setMarketWeights } from "./market.ts";

const MAX_SLIDE_BYTES = 15 * 1024 * 1024;

/** Every handler answers 400 with a readable message instead of a stack trace. */
const safe =
  <T>(fn: () => T | Promise<T>) =>
  async (reply: FastifyReply) => {
    try {
      return await fn();
    } catch (err) {
      return reply.code(400).send({ error: err instanceof z.ZodError ? (err.issues[0]?.message ?? "Dữ liệu không hợp lệ") : err instanceof Error ? err.message : String(err) });
    }
  };

type Id = { Params: { id: string } };

export function registerCarouselRoutes(app: FastifyInstance) {
  app.get("/api/market", () => marketOverview());
  app.put("/api/market/source", (req, reply) => safe(() => saveMarketSource(req.body))(reply));
  app.post("/api/market/reload", (_req, reply) => safe(() => reloadMarket())(reply));
  app.put("/api/market/weights", (req, reply) => safe(() => (setMarketWeights(weightsSchema.parse(req.body)), { ok: true }))(reply));

  app.get("/api/ideas", () => listIdeaBatches());
  app.post("/api/ideas", (req, reply) => safe(() => startIdeas(req.body))(reply));
  app.post<Id & { Body: { feedback?: string } }>("/api/ideas/:id/again", (req, reply) => safe(() => startMoreIdeas(Number(req.params.id), req.body?.feedback ?? ""))(reply));

  app.get("/api/carousels", () => listCarousels());
  app.post<{ Body: { batchId: number; index: number } }>("/api/carousels", (req, reply) => safe(() => createCarousel(Number(req.body.batchId), Number(req.body.index)))(reply));
  app.get<Id>("/api/carousels/:id", (req, reply) => safe(() => carouselDetail(Number(req.params.id)))(reply));
  app.delete<Id>("/api/carousels/:id", (req, reply) => safe(() => (deleteCarousel(Number(req.params.id)), { ok: true }))(reply));

  app.post<{ Params: { id: string; itemId: string } }>("/api/carousels/:id/products/:itemId/page", (req, reply) =>
    safe(() => savePage(Number(req.params.id), req.params.itemId, req.body))(reply),
  );
  app.post<{ Params: { id: string; itemId: string } }>("/api/carousels/:id/products/:itemId/research", (req, reply) =>
    safe(() => (startResearch(Number(req.params.id), req.params.itemId), { ok: true }))(reply),
  );
  app.post<{ Params: { id: string; itemId: string }; Body: { feedback?: string } }>("/api/carousels/:id/products/:itemId/score", (req, reply) =>
    safe(() => (startScore(Number(req.params.id), req.params.itemId, req.body?.feedback ?? ""), { ok: true }))(reply),
  );
  app.post<{ Params: { id: string; itemId: string } }>("/api/carousels/:id/products/:itemId/images", (req, reply) =>
    safe(() => (startImages(Number(req.params.id), req.params.itemId), { ok: true }))(reply),
  );
  app.post<{ Params: { itemId: string }; Body: { url?: string } }>("/api/profiles/:itemId/images", (req, reply) => safe(() => addImageUrl(req.params.itemId, String(req.body?.url ?? "").trim()))(reply));
  app.put<{ Params: { itemId: string } }>("/api/profiles/:itemId/images", (req, reply) => safe(() => (setImages(req.params.itemId, req.body), { ok: true }))(reply));
  app.post<{ Params: { id: string; itemId: string }; Body: { itemId?: string; text?: string } }>("/api/carousels/:id/products/:itemId/replace", (req, reply) =>
    safe(() => replaceItem(Number(req.params.id), req.params.itemId, { itemId: req.body?.itemId, text: req.body?.text }))(reply),
  );
  app.post<{ Params: { id: string; itemId: string }; Body: { feedback?: string } }>("/api/carousels/:id/products/:itemId/suggest", (req, reply) =>
    safe(() => suggestSwap(Number(req.params.id), req.params.itemId, String(req.body?.feedback ?? "")))(reply),
  );
  app.put<{ Params: { itemId: string } }>("/api/profiles/:itemId/overrides", (req, reply) => safe(() => (setOverrides(req.params.itemId, req.body), { ok: true }))(reply));

  app.post<Id & { Body: { feedback?: string; index?: number } }>("/api/carousels/:id/hooks", (req, reply) =>
    safe(() => (startHooks(Number(req.params.id), { feedback: req.body?.feedback, index: req.body?.index ?? undefined }), { ok: true }))(reply),
  );
  app.put<Id>("/api/carousels/:id/hooks", (req, reply) => safe(() => (saveHooks(Number(req.params.id), req.body), { ok: true }))(reply));

  app.post<Id>("/api/carousels/:id/slides", (req, reply) => safe(() => (startSlides(Number(req.params.id)), { ok: true }))(reply));
  app.post<Id>("/api/carousels/:id/revise", (req, reply) => safe(() => (startRevise(Number(req.params.id), req.body), { ok: true }))(reply));
  app.put<Id>("/api/carousels/:id/spec", (req, reply) => safe(() => (saveSpec(Number(req.params.id), req.body), { ok: true }))(reply));
  app.post<Id & { Body: { versionId: number } }>("/api/carousels/:id/restore", (req, reply) =>
    safe(() => (restoreVersion(Number(req.params.id), Number(req.body.versionId)), { ok: true }))(reply),
  );

  app.post<Id>("/api/carousels/:id/export", async (req, reply) =>
    safe(async () => {
      const files: { name: string; data: Buffer }[] = [];
      for await (const part of req.files({ limits: { fileSize: MAX_SLIDE_BYTES } })) files.push({ name: part.filename, data: await part.toBuffer() });
      return saveExport(Number(req.params.id), files);
    })(reply),
  );
}
