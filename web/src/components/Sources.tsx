import { useMutation } from "@tanstack/react-query";
import { ChevronDown, LoaderCircle, LogIn, LogOut, ShieldAlert } from "lucide-react";
import { SOURCE_LABELS, type AccountId, type RadarSource, type SourceId } from "@shared/contract";
import { type ReactNode } from "react";
import { api } from "../api";
import tavilyLogo from "../assets/brands/tavily.svg";
import tinhteLogo from "../assets/brands/tinhte.png";
import { Callout, Switch } from "./ui";

const COMMON = [
  "Khi quét, một cửa sổ Chrome tự mở, tìm và cuộn trang. Để yên đến khi nó tự đóng.",
  "Nền tảng vẫn có thể nhận ra trình duyệt tự động. Bị yêu cầu xác minh hoặc báo tạm chặn thì app dừng ngay nguồn đó. Bạn xác minh trên điện thoại và để app nghỉ vài ngày.",
  "Quét trên mạng quen thuộc, không bật VPN: đổi vị trí đột ngột rất dễ bị yêu cầu xác minh.",
  "Comment cùng một link ở nhiều nơi là lý do bị khoá phổ biến nhất. Trả lời bằng tay, viết khác nhau và giữ giới hạn mỗi ngày ở hàng đợi.",
];
const GUIDES: Record<AccountId, string[]> = {
  facebook: [
    "App chỉ đọc kết quả tìm kiếm. Không like, không comment, không tham gia nhóm thay bạn.",
    "Tối đa 3 lần quét mỗi ngày, mỗi lần 5 từ khoá, nghỉ 15–30 giây giữa hai lần tìm. Mức này thấp có chủ đích.",
    ...COMMON,
  ],
  threads: [
    "Threads đăng nhập bằng tài khoản Instagram, nên bị hạn chế ở Threads có thể ảnh hưởng cả Instagram.",
    "App chỉ đọc kết quả tìm kiếm, không thích, không trả lời, không theo dõi thay bạn.",
    "Tối đa 4 lần quét mỗi ngày, mỗi lần 5 từ khoá, nghỉ 15–30 giây giữa hai lần tìm.",
    ...COMMON,
  ],
};

// Glyphs from simple-icons (CC0). Threads is monochrome, so it follows the text colour.
const GLYPHS: Partial<Record<SourceId, { d: string; fill: string }>> = {
  facebook: {
    fill: "#0866FF",
    d: "M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z",
  },
  youtube: {
    fill: "#FF0000",
    d: "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z",
  },
  threads: {
    fill: "currentColor",
    d: "M18.263 11.097c-.03-3.486-1.92-5.586-5.111-5.586-2.13 0-3.922.963-4.863 2.499l2.062 1.438c.535-.843 1.272-1.543 2.628-1.543 1.528 0 2.318.85 2.544 2.431a15 15 0 0 0-2.236-.173c-4.125 0-6.068 1.867-6.068 4.336s1.943 3.99 4.804 3.99c3.139 0 5.013-2.115 5.781-4.735.798.361 1.348 1.204 1.348 2.47 0 3.387-3.907 5.232-7.22 5.232-4.885 0-8.077-3.207-8.077-8.424 0-6.392 4.223-10.487 9.9-10.487 3.808 0 5.69 1.671 6.97 3.914l2.108-1.475C21.44 2.078 18.331 0 13.663 0 6.227 0 1.168 5.277 1.168 12.934c0 7 4.953 11.066 10.856 11.066 4.878 0 9.809-2.846 9.809-7.716 0-2.545-1.46-4.231-3.569-5.187m-6.33 4.855c-1.077 0-2.026-.512-2.026-1.453 0-1.483 1.822-1.934 3.606-1.934.678 0 1.34.045 1.927.173-.422 1.927-1.671 3.215-3.508 3.214Z",
  },
};
const IMAGES: Partial<Record<SourceId, string>> = { tinhte: tinhteLogo, web: tavilyLogo };

export function SourceLogo({ source, size, muted }: { source: SourceId; size: number; muted?: boolean }) {
  const cls = `shrink-0 transition-[filter,opacity] duration-200 ${muted ? "opacity-50 grayscale" : ""}`;
  const glyph = GLYPHS[source];
  if (glyph) {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className={cls} aria-hidden>
        <path d={glyph.d} fill={glyph.fill} />
      </svg>
    );
  }
  return <img src={IMAGES[source]} width={size} height={size} alt="" className={`${cls} rounded-[22%]`} />;
}

export function SourceTag({ source }: { source: SourceId }) {
  return (
    <span className="inline-flex items-center gap-1 font-medium text-fg-2">
      <SourceLogo source={source} size={13} />
      {SOURCE_LABELS[source]}
    </span>
  );
}

function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group mt-3 text-xs text-fg-2">
      <summary className="flex cursor-pointer list-none items-center gap-1 font-medium select-none hover:text-fg">
        <ChevronDown size={14} className="-rotate-90 transition-transform duration-200 group-open:rotate-0" />
        {label}
      </summary>
      <div className="mt-2 animate-fade-in">{children}</div>
    </details>
  );
}

function SourceCard({ source, webDomains }: { source: RadarSource; webDomains: string[] }) {
  const toggle = useMutation({ mutationFn: (enabled: boolean) => api.setSource(source.id, enabled) });
  const account = useMutation({ mutationFn: (action: "login" | "logout") => api.account(source.id as AccountId, action) });
  const domains = useMutation({ mutationFn: api.setWebDomains });
  const state = source.account;
  const active = source.enabled && source.ready;
  const signedOut = state === "none" || state === "expired";

  return (
    <li className={`rounded-xl border p-4 transition-colors duration-200 ${source.warning ? "border-amber-300 dark:border-amber-500/40" : active ? "border-line" : "border-dashed border-line"}`}>
      <div className="flex items-center gap-3">
        <span
          className={`relative flex size-9 shrink-0 items-center justify-center rounded-[10px] border transition-colors ${
            active ? "border-line bg-white text-fg dark:bg-white/10" : "border-transparent bg-surface-2 text-fg-muted"
          }`}
        >
          <SourceLogo source={source.id} size={20} muted={!active} />
          <span
            className={`absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-surface ${
              source.warning ? "bg-amber-500" : active ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"
            }`}
          />
        </span>
        <div className="min-w-0 flex-1">
          <p className={`text-[13px] font-semibold ${active ? "" : "text-fg-muted"}`}>{source.label}</p>
          <p className="truncate text-xs text-fg-muted">{source.status}</p>
        </div>
        {state && (
          <button
            className="btn h-8 px-2.5 text-xs"
            disabled={account.isPending}
            onClick={() => account.mutate(signedOut ? "login" : "logout")}
          >
            {account.isPending ? <LoaderCircle size={13} className="animate-spin" /> : signedOut ? <LogIn size={13} /> : <LogOut size={13} />}
            {signedOut ? "Đăng nhập" : state === "login" ? "Huỷ" : "Đăng xuất"}
          </button>
        )}
        <Switch on={active} disabled={!source.ready} onChange={(on) => toggle.mutate(on)} label={`Bật quét ${source.label}`} />
      </div>
      {source.warning && <div className="mt-3"><Callout kind="warning">{source.warning}</Callout></div>}
      {(account.error ?? toggle.error ?? domains.error) && (
        <div className="mt-3"><Callout kind="error">{(account.error ?? toggle.error ?? domains.error)!.message}</Callout></div>
      )}
      {state && (
        <Disclosure label="Lưu ý an toàn tài khoản">
          <ul className="list-disc space-y-1 pl-4 leading-relaxed">
            {GUIDES[source.id as AccountId].map((line) => <li key={line}>{line}</li>)}
          </ul>
        </Disclosure>
      )}
      {source.id === "web" && source.ready && (
        <Disclosure label="Trang web tìm trong đó">
          <input
            key={webDomains.join(",")}
            aria-label="Tên miền tìm trong đó"
            className="input text-xs"
            defaultValue={webDomains.join(", ")}
            onBlur={(e) => {
              const next = e.target.value.split(",").map((d) => d.trim()).filter(Boolean);
              if (next.join(",") !== webDomains.join(",")) domains.mutate(next);
            }}
          />
          <p className="mt-1 text-fg-muted">Cách nhau bằng dấu phẩy. Để trống là tìm cả web, sẽ lẫn nhiều trang bán hàng.</p>
        </Disclosure>
      )}
    </li>
  );
}

export function Sources({ sources, webDomains }: { sources: RadarSource[]; webDomains: string[] }) {
  const social = sources.some((s) => s.account !== null);
  return (
    <section className="card p-6">
      <h2 className="mb-4 text-base font-bold">Nguồn quét</h2>
      {social && (
        <div className="mb-4">
          <Callout kind="warning" title="Facebook và Threads có thể khoá tài khoản">
            App chỉ đọc kết quả tìm kiếm trong cửa sổ Chrome bạn tự đăng nhập, quét ít lần mỗi ngày. Nền tảng vẫn có thể nhận ra trình duyệt tự động: bị yêu cầu xác minh thì app dừng nguồn đó, bạn xác minh trên điện thoại và để nghỉ vài ngày.
          </Callout>
        </div>
      )}
      <ul className="grid gap-3 xl:grid-cols-2">
        {sources.map((s) => <SourceCard key={s.id} source={s} webDomains={webDomains} />)}
      </ul>
      <p className="mt-4 flex gap-2 border-t border-line pt-4 text-xs leading-relaxed text-fg-muted">
        <ShieldAlert size={15} className="shrink-0 text-fg-muted" />
        Mật khẩu chỉ nhập trên trang của Facebook hoặc Threads trong cửa sổ Chrome, app không nhận và không lưu. App chỉ giữ phiên đăng nhập trên máy này, bấm Đăng xuất là xoá hẳn.
      </p>
    </section>
  );
}
