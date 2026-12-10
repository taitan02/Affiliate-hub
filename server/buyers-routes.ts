import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import {
  buyersWork,
  pickTake,
  removeListing,
  runPreflight,
  saveCaption,
  saveListing,
  saveSpec,
  setPicks,
  startCaption,
  startDraft,
  startDrive,
  startFeedback,
  startPreview,
  startRender,
  startReread,
  startResearch,
  startRevise,
  startScript,
  startSound,
  startMedia,
  startSources,
  startVoice,
  takesHeard,
} from "./buyers-pipeline.ts";

/** Every handler answers 400 with a readable message instead of a stack trace. */
const safe =
  <T>(fn: () => T | Promise<T>) =>
  async (reply: FastifyReply) => {
    try {
      return (await fn()) ?? { ok: true };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof z.ZodError ? (err.issues[0]?.message ?? "Dữ liệu không hợp lệ") : err instanceof Error ? err.message : String(err) });
    }
  };

type Id = { Params: { id: string } };
type B<T> = Id & { Body: T };
const text = (v: unknown) => (typeof v === "string" ? v : "");

export function registerBuyersRoutes(app: FastifyInstance) {
  const base = "/api/buyers/:id";
  app.get<Id>(`${base}/work`, (req, reply) => safe(() => buyersWork(req.params.id))(reply));
  app.post<Id>(`${base}/media`, (req, reply) => safe(() => startMedia(req.params.id))(reply));
  app.post<Id>(`${base}/preflight`, (req, reply) => safe(() => runPreflight(req.params.id))(reply));

  // J2
  app.post<Id>(`${base}/listings`, (req, reply) => safe(() => saveListing(req.params.id, req.body))(reply));
  app.delete<B<{ url: string }>>(`${base}/listings`, (req, reply) => safe(() => removeListing(req.params.id, text(req.body?.url)))(reply));
  app.put<Id>(`${base}/picks`, (req, reply) => safe(() => setPicks(req.params.id, req.body))(reply));
  app.post<Id>(`${base}/sources`, (req, reply) => safe(() => startSources(req.params.id))(reply));

  // J3
  app.post<B<{ feedback?: string }>>(`${base}/research`, (req, reply) => safe(() => startResearch(req.params.id, text(req.body?.feedback)))(reply));
  app.post<B<{ hook: number; feedback?: string }>>(`${base}/script`, (req, reply) =>
    safe(() => startScript(req.params.id, Number(req.body?.hook), text(req.body?.feedback)))(reply),
  );
  app.put<Id>(`${base}/spec`, (req, reply) => safe(() => saveSpec(req.params.id, req.body))(reply));
  app.post<B<{ notes: string; through?: boolean }>>(`${base}/revise`, (req, reply) =>
    safe(() => startRevise(req.params.id, text(req.body?.notes), !!req.body?.through))(reply),
  );

  // J4
  app.post<Id>(`${base}/voice`, (req, reply) => safe(() => startVoice(req.params.id, req.body))(reply));
  app.post<B<{ key: string; count?: number }>>(`${base}/reread`, (req, reply) =>
    safe(() => startReread(req.params.id, text(req.body?.key), Number(req.body?.count ?? 3)))(reply),
  );
  app.get<Id & { Querystring: { key: string } }>(`${base}/takes`, (req, reply) => safe(() => takesHeard(req.params.id, req.query.key))(reply));
  app.post<B<{ key: string; take: number }>>(`${base}/take`, (req, reply) => safe(() => pickTake(req.params.id, text(req.body?.key), Number(req.body?.take)))(reply));

  // J5
  app.post<Id>(`${base}/preview`, (req, reply) => safe(() => startPreview(req.params.id, req.body))(reply));
  app.post<Id>(`${base}/sound`, (req, reply) => safe(() => startSound(req.params.id, req.body))(reply));

  // J6
  app.post<Id>(`${base}/draft`, (req, reply) => safe(() => startDraft(req.params.id))(reply));
  app.post<B<{ n: number; notes: Record<string, string> }>>(`${base}/feedback`, (req, reply) =>
    safe(() => startFeedback(req.params.id, Number(req.body?.n), z.record(z.string(), z.string()).parse(req.body?.notes ?? {})))(reply),
  );
  app.post<Id>(`${base}/render`, (req, reply) => safe(() => startRender(req.params.id))(reply));
  app.post<Id>(`${base}/caption`, (req, reply) => safe(() => startCaption(req.params.id))(reply));
  app.put<Id>(`${base}/caption`, (req, reply) => safe(() => saveCaption(req.params.id, req.body))(reply));
  app.post<B<{ parentId: string; folderName: string; itemId: string }>>(`${base}/drive`, (req, reply) =>
    safe(() => startDrive(req.params.id, { parentId: text(req.body?.parentId), folderName: text(req.body?.folderName), itemId: text(req.body?.itemId) }))(reply),
  );
}
