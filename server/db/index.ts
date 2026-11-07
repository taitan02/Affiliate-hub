import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import fs from "node:fs";
import path from "node:path";
import { config } from "../config.ts";
import * as schema from "./schema.ts";

fs.mkdirSync(config.dataDir, { recursive: true });
const sqlite = new Database(path.join(config.dataDir, "app.db"));
sqlite.pragma("journal_mode = WAL");

export const db = drizzle(sqlite, { schema });
migrate(db, { migrationsFolder: path.join(import.meta.dirname, "migrations") });
export { schema };
