import os from "node:os";
import path from "node:path";
import type { DriveInput } from "../shared/contract.ts";
import { config } from "./config.ts";
import { ALL_DRIVES, API, DriveError, downloadFiles, driveStatus, FOLDER, gjson, listFolderFiles } from "./drive.ts";
import type { JobContext } from "./jobs/queue.ts";
import { sheetSettings } from "./sheet.ts";
import { folderUrl, slugify } from "./studio.ts";

/** Accepts a folder link as copied from Drive (…/folders/<id>, ?id=<id>) or a bare id. */
const folderIdOf = (link: string) => (/\/folders\/([\w-]+)/.exec(link) ?? /[?&]id=([\w-]+)/.exec(link) ?? /^([\w-]{10,})$/.exec(link.trim()))?.[1] ?? null;

// Next to the raw the Sheet page downloads, so all footage from Drive lives in one place.
function baseDir() {
  const folder = sheetSettings()?.folder;
  if (!folder) return path.join(config.dataDir, "drive-inputs");
  return folder === "~" || folder.startsWith("~/") ? path.join(os.homedir(), folder.slice(1)) : folder;
}

/** Reads a footage folder on Drive without downloading it, so the New video form can start from another machine. */
export async function previewDriveInput(link: string): Promise<DriveInput> {
  if (!driveStatus().connected) throw new Error("Chưa kết nối Google Drive (Cài đặt, trên iMac)");
  const id = folderIdOf(link);
  if (!id) throw new Error("Không đọc được id thư mục từ link này");
  let meta: { name: string; mimeType: string; trashed: boolean };
  try {
    meta = (await gjson(`${API}/files/${id}?fields=name,mimeType,trashed&${ALL_DRIVES}`)) as typeof meta;
  } catch (err) {
    if (err instanceof DriveError && (err.status === 400 || err.status === 404)) throw new Error(`Không mở được thư mục: link sai hoặc chưa share cho ${driveStatus().email}`);
    throw err;
  }
  if (meta.mimeType !== FOLDER) throw new Error("Link này là file, không phải thư mục");
  if (meta.trashed) throw new Error(`Thư mục "${meta.name}" đang ở thùng rác`);
  const files = await listFolderFiles(id);
  if (files.length === 0) throw new Error(`Thư mục "${meta.name}" trống`);
  const safe = meta.name.replace(/[/:\\]/g, "-").replace(/\s+/g, " ").trim().slice(0, 80).trim();
  return {
    folderId: id,
    name: meta.name,
    url: folderUrl(id),
    inputDir: path.join(baseDir(), `${safe || "drive"} - ${id.slice(0, 8)}`),
    files,
    suggestedId: slugify(meta.name),
  };
}

/** First step of a run started from a Drive link: brings the footage down before inspect reads it. */
export async function driveInput(ctx: JobContext) {
  const { folderId, dir } = ctx.job.payload;
  if (!folderId || !dir) throw new Error("Thiếu thư mục Drive của job này");
  await downloadFiles(ctx, await listFolderFiles(folderId), dir);
}
