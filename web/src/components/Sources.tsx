import { useMutation } from "@tanstack/react-query";
import { ChevronDown, Globe, LoaderCircle, LogIn, LogOut, Newspaper, ShieldAlert, SquarePlay, type LucideIcon } from "lucide-react";
import { SOURCE_LABELS, type AccountId, type RadarSource, type SourceId } from "@shared/contract";
import { type ReactNode } from "react";
import { api } from "../api";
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

export const SOURCE_ICON: Record<SourceId, LucideIcon | string> = {
  tinhte: Newspaper,
  youtube: SquarePlay,
  web: Globe,
  facebook: "fb",
  threads: "th",
};

export function SourceTag({ source }: { source: SourceId }) {
  const Icon = SOURCE_ICON[source];
  return (
    <span className="inline-flex items-center gap-1 font-medium text-fg-2">
      {typeof Icon === "string" ? <span className="text-[10px] font-bold uppercase">{Icon}</span> : <Icon size={13} />}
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
  const Icon = SOURCE_ICON[source.id];
  const signedOut = state === "none" || state === "expired";

  return (
    <li className={`rounded-xl border p-4 transition-colors duration-200 ${source.warning ? "border-amber-300 dark:border-amber-500/40" : active ? "border-line" : "border-dashed border-line"}`}>
      <div className="flex items-center gap-3">
        <span
          className={`relative flex size-9 shrink-0 items-center justify-center rounded-[10px] text-xs font-bold uppercase transition-colors ${
            active ? "bg-cyan-100 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300" : "bg-surface-2 text-fg-muted"
          }`}
        >
          {typeof Icon === "string" ? Icon : <Icon size={18} />}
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
