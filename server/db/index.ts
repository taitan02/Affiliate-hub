import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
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

const { preferences } = schema;
export function getPreference<T>(key: string, fallback: T) {
  return (db.select().from(preferences).where(eq(preferences.key, key)).get()?.value as T | undefined) ?? fallback;
}
// `value` is NOT NULL, so null means "unset": drop the row and let getPreference fall back.
export function setPreference(key: string, value: unknown) {
  if (value === null) return void db.delete(preferences).where(eq(preferences.key, key)).run();
  db.insert(preferences).values({ key, value }).onConflictDoUpdate({ target: preferences.key, set: { value } }).run();
}
