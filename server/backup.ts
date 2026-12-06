import fs from "node:fs";
import path from "node:path";
import type { BackupStatus, DriveFolder } from "../shared/contract.ts";
import { config } from "./config.ts";
import { db, getPreference, setPreference } from "./db/index.ts";
import { ALL_DRIVES, API, DriveError, driveStatus, fileSource, FOLDER, gfetch, gjson, upload } from "./drive.ts";
import { events } from "./jobs/queue.ts";
import { folderUrl } from "./studio.ts";

const FOLDER_NAME = "Affiliate Hub - sao lưu";
const KEEP_LOCAL = 7;
const KEEP_DRIVE = 30;
const EVERY = 24 * 60 * 60_000;
const dir = path.join(config.dataDir, "backups");

type Last = { at: number; file: string; error: string | null };
let running = false;

export const backupStatus = (): BackupStatus => ({
  running,
  last: getPreference<Last | null>("backup:last", null),
  folder: getPreference<DriveFolder | null>("backup:folder", null),
  every: EVERY,
});

/** The backup folder in the connected account's My Drive, made on first use and again if someone trashed it. */
async function backupFolder(): Promise<DriveFolder> {
  const saved = getPreference<DriveFolder | null>("backup:folder", null);
  if (saved) {
    try {
      const meta = (await gjson(`${API}/files/${saved.id}?fields=trashed&${ALL_DRIVES}`)) as { trashed: boolean };
      if (!meta.trashed) return saved;
    } catch (err) {
      if (!(err instanceof DriveError && err.status === 404)) throw err;
    }
  }
  const made = (await gjson(`${API}/files?fields=id,name`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER }),
  })) as { id: string; name: string };
  const folder = { id: made.id, name: made.name, url: folderUrl(made.id) };
  setPreference("backup:folder", folder);
  return folder;
}

async function pruneDrive(folderId: string) {
  const params = new URLSearchParams({
    q: `'${folderId}' in parents and trashed = false and mimeType != '${FOLDER}'`,
    fields: "files(id)",
    orderBy: "createdTime desc",
    pageSize: "1000",
  });
  const { files } = (await gjson(`${API}/files?${params}`)) as { files: { id: string }[] };
  // Trash rather than delete: Drive keeps trashed files for 30 days.
  for (const f of files.slice(KEEP_DRIVE)) {
    await gfetch(`${API}/files/${f.id}?${ALL_DRIVES}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) });
  }
}

const stamp = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;

/** Copies app.db with SQLite's online backup (safe while the app writes), keeps the last few here and the last month on Drive. */
export async function backupNow() {
  if (running) throw new Error("Đang sao lưu, chờ lần này xong");
  running = true;
  events.emit("change");
  const file = path.join(dir, `app-${stamp(new Date())}.db`);
  let error: string | null = null;
  try {
    fs.mkdirSync(dir, { recursive: true });
    await db.$client.backup(file);
    const local = fs.readdirSync(dir).filter((f) => /^app-.*\.db$/.test(f)).sort().reverse();
    for (const old of local.slice(KEEP_LOCAL)) fs.rmSync(path.join(dir, old), { force: true });
    if (!driveStatus().connected) {
      error = "Chưa kết nối Google Drive, bản sao lưu chỉ nằm trên iMac";
    } else {
      const folder = await backupFolder();
      await upload({ ...fileSource(file), mime: "application/x-sqlite3" }, folder.id, undefined, new AbortController().signal, () => undefined);
      await pruneDrive(folder.id);
    }
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  } finally {
    running = false;
    setPreference("backup:last", { at: Date.now(), file, error } satisfies Last);
    events.emit("change");
  }
  return backupStatus();
}

export function startBackupTimer() {
  const check = () => {
    const last = getPreference<Last | null>("backup:last", null);
    if (running || (last && Date.now() - last.at < EVERY)) return;
    void backupNow().catch(() => undefined);
  };
  // A few minutes after start, so a restart loop does not back up on every launch; then hourly.
  setTimeout(check, 5 * 60_000);
  setInterval(check, 60 * 60_000);
}
