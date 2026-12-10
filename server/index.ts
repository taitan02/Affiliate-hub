import fastifyMultipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import path from "node:path";
import { importStudioBuyers } from "./buyers.ts";
import { config } from "./config.ts";
import { startQueue } from "./jobs/queue.ts";
import { runStep } from "./jobs/steps.ts";
import { registerRoutes } from "./routes.ts";
import { startSheetTimer } from "./sheet.ts";
import { startBackupTimer } from "./backup.ts";

// Product ids are slugs of the full listing name and can pass Fastify's 100-character default for a route param.
const app = Fastify({ logger: { level: "warn" }, routerOptions: { maxParamLength: 500 } });
await app.register(fastifyMultipart, { limits: { fileSize: 200 * 1024 * 1024 } });
await app.register(fastifyStatic, { root: path.join(config.root, "dist"), wildcard: false, dotfiles: "allow" });
registerRoutes(app);
app.setNotFoundHandler((req, reply) => {
  if (req.url.startsWith("/api/")) return reply.code(404).send({ error: "Not found" });
  return reply.sendFile("index.html");
});

importStudioBuyers();
startQueue(runStep);
startSheetTimer();
startBackupTimer();
await app.listen({ host: "127.0.0.1", port: config.port });
console.log(`http://127.0.0.1:${config.port}`);
