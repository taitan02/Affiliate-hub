import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, ExternalLink, Headphones, LoaderCircle, Plus, RefreshCw, Search, Sparkles } from "lucide-react";
import { useState } from "react";
import type { DiscoveredTrack, Track } from "@shared/contract";
import { api, audioProxy } from "../api";
import { extension } from "../extension";
import { AudioPlayer, Badge, Callout, clock, toast } from "./ui";

const PREFETCH = 3;
const CONTENT_ID = "Bài này đăng ký Content ID: YouTube nhận bản quyền, Shorts dài hơn 1 phút bị chặn.";
const pageKey = (url: string) => url.replace(/[?#].*$/, "").replace(/\/$/, "");

async function resolveMp3(runId: number, pages: string[]) {
  const links = (await extension.tracks(pages)).flatMap((l) => (l.mp3 ? [{ page: l.page, mp3: l.mp3, contentId: l.contentId }] : []));
  if (links.length) await api.saveMp3(runId, links);
  return links;
}

function DiscoveredCard({
  runId,
  track,
  added,
  blockContentId,
  onAdded,
}: {
  runId: number;
  track: DiscoveredTrack;
  added: boolean;
  blockContentId: boolean;
  onAdded: (file: string) => void;
}) {
  const listen = useMutation({
    mutationFn: async () => {
      if (!(await resolveMp3(runId, [track.page])).length) throw new Error("Trang bài không có file mp3");
    },
  });
  const add = useMutation({
    mutationFn: async () => {
      const page = track.mp3 && track.contentId !== undefined ? { mp3: track.mp3, contentId: track.contentId } : (await resolveMp3(runId, [track.page]))[0];
      if (!page) throw new Error("Trang bài không có file mp3");
      if (blockContentId && page.contentId) throw new Error(CONTENT_ID);
      const name = `${track.title} - ${track.artist}`.replace(/[\\/:*?"<>|]/g, "-");
      const form = new FormData();
      form.append("sourceUrl", track.page);
      form.append("contentId", String(page.contentId));
      form.append("file", await extension.download(page.mp3, `${name}.mp3`));
      return api.addTrack(form);
    },
    onSuccess: ({ file }) => {
      toast("Đã thêm vào thư viện và chọn cho video này.");
      onAdded(file);
    },
  });
  const error = listen.error ?? add.error;
  const meta = [track.artist, track.duration === null ? null : clock(track.duration), track.genre.join(", ")].filter(Boolean).join(" · ");

  return (
    <div className="rounded-card border border-line bg-surface p-3.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{track.title}</p>
          <p className="truncate text-xs text-fg-muted">{meta}</p>
        </div>
        {track.contentId && <Badge tone="rose">Content ID</Badge>}
        <a
          href={track.page}
          target="_blank"
          rel="noreferrer"
          title="Mở trang bài trên Pixabay"
          aria-label="Mở trang bài trên Pixabay"
          className="flex size-7 shrink-0 items-center justify-center rounded-control text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
        >
          <ExternalLink size={14} />
        </a>
      </div>
      <p className="mt-1 flex items-center gap-1 text-xs text-brand-600 dark:text-brand-300">
        <Sparkles size={11} className="shrink-0" /> <span className="truncate">{track.reason}</span>
      </p>
      {track.mp3 ? (
        <AudioPlayer src={audioProxy(track.mp3)} label={track.title} preload="none" />
      ) : (
        <button className="btn mt-2.5 h-9 w-full text-xs" onClick={() => listen.mutate()} disabled={listen.isPending}>
          {listen.isPending ? <LoaderCircle size={14} className="animate-spin" /> : <Headphones size={14} />}
          {listen.isPending ? "Đang lấy bản nghe thử…" : "Lấy bản nghe thử"}
        </button>
      )}
      {blockContentId && track.contentId && !added && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{CONTENT_ID}</p>}
      <button className={`btn mt-2 h-9 w-full text-xs ${added ? "" : "btn-primary"}`} onClick={() => add.mutate()} disabled={added || add.isPending || (blockContentId && track.contentId)}>
        {added ? <Check size={14} /> : add.isPending ? <LoaderCircle size={14} className="animate-spin" /> : <Plus size={14} />}
        {added ? "Đã có trong thư viện" : add.isPending ? "Đang tải về…" : "Thêm và chọn"}
      </button>
      {error && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{error.message}</p>}
    </div>
  );
}

/** Finds new tracks on Pixabay through the user's own Chrome (the extension), ranked by Claude for this run. */
export function PixabayDiscover({
  runId,
  keywords,
  discovered,
  library,
  blockContentId,
  onAdded,
}: {
  runId: number;
  keywords: string[];
  discovered: DiscoveredTrack[];
  library: Track[];
  blockContentId: boolean;
  onAdded: (file: string) => void;
}) {
  const ext = useQuery({ queryKey: ["extension"], queryFn: extension.ping, retry: false, staleTime: Infinity });
  const [custom, setCustom] = useState("");
  const [phase, setPhase] = useState<string>();
  const words = custom.trim() ? [custom.trim()] : keywords.slice(0, 3);
  const inLibrary = new Set(library.flatMap((t) => (t.sourceUrl ? [pageKey(t.sourceUrl)] : [])));

  const discover = useMutation({
    mutationFn: async () => {
      setPhase("Đang đọc kết quả trên Pixabay…");
      const results = await extension.search(words);
      setPhase("Claude đang chọn bài hợp với sản phẩm…");
      const music = await api.discoverMusic(runId, results);
      // Only the first few get their page opened now; each page load is one more chance for Pixabay to ask for a check.
      const fresh = (music.discovered ?? []).slice(discovered.length, discovered.length + PREFETCH);
      setPhase("Đang lấy bản nghe thử…");
      if (fresh.length) await resolveMp3(runId, fresh.map((t) => t.page));
    },
    onSuccess: () => setCustom(""),
    onSettled: () => setPhase(undefined),
  });

  if (ext.isPending) return null;
  if (ext.isError) {
    return (
      <Callout kind="info" title="Cài extension để Claude tự tìm bài mới trên Pixabay">
        Extension dùng Chrome của bạn nên Pixabay gần như không bắt xác minh. Mở <code>chrome://extensions</code>, bật Developer mode, bấm Load unpacked, chọn
        thư mục <code>extension</code> trong repo affiliate-hub, rồi tải lại trang này.{" "}
        <button className="cursor-pointer font-semibold underline underline-offset-2" onClick={() => void ext.refetch()}>
          Kiểm tra lại
        </button>
      </Callout>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-52 flex-1">
          <span className="label">Từ khoá khác (tuỳ chọn)</span>
          <input
            className="input"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder={keywords.length ? keywords.slice(0, 3).join(", ") : "ví dụ: happy ukulele"}
          />
        </label>
        <button className="btn btn-primary" onClick={() => discover.mutate()} disabled={discover.isPending || words.length === 0}>
          {discover.isPending ? <LoaderCircle size={15} className="animate-spin" /> : discovered.length ? <RefreshCw size={15} /> : <Search size={15} />}
          {discovered.length ? "Tìm thêm bài khác" : "Tìm thêm trên Pixabay"}
        </button>
      </div>
      {phase ? (
        <p className="mt-2 flex items-center gap-2 text-xs text-fg-muted">
          <LoaderCircle size={13} className="animate-spin" /> {phase} Nếu Pixabay hỏi xác minh, tab của nó sẽ hiện lên để bạn bấm.
        </p>
      ) : (
        <p className="mt-2 text-xs text-fg-muted">
          {words.length ? `Tìm với: ${words.join(", ")}. ` : "Nhập một từ khoá tiếng Anh để tìm. "}Mất khoảng 30 giây, Chrome mở Pixabay ở tab nền.
        </p>
      )}
      {discover.error && (
        <div className="mt-3">
          <Callout kind="error" title="Chưa tìm được">{discover.error.message}</Callout>
        </div>
      )}
      {discovered.length > 0 && (
        <div className="mt-4 grid animate-slide-up gap-3 lg:grid-cols-2">
          {discovered.map((t) => (
            <DiscoveredCard key={t.page} runId={runId} track={t} added={inLibrary.has(pageKey(t.page))} blockContentId={blockContentId} onAdded={onAdded} />
          ))}
        </div>
      )}
    </div>
  );
}
