import { useMutation } from "@tanstack/react-query";
import type { AccountId, RadarSource } from "@shared/contract";
import { api } from "../api";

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

function Switch({ on, disabled, onChange, label }: { on: boolean; disabled: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${on ? "bg-stone-900 dark:bg-stone-100" : "bg-stone-300 dark:bg-stone-700"}`}
    >
      <span
        className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-white transition-transform dark:bg-stone-900 ${on ? "translate-x-4" : ""}`}
      />
    </button>
  );
}

function Row({ source, webDomains }: { source: RadarSource; webDomains: string[] }) {
  const toggle = useMutation({ mutationFn: (enabled: boolean) => api.setSource(source.id, enabled) });
  const account = useMutation({ mutationFn: (action: "login" | "logout") => api.account(source.id as AccountId, action) });
  const domains = useMutation({ mutationFn: api.setWebDomains });
  const state = source.account;
  const active = source.enabled && source.ready;
  const dot = source.warning ? "bg-amber-500" : active ? "bg-green-500" : "bg-stone-300 dark:bg-stone-600";

  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        <span className={`size-1.5 shrink-0 rounded-full ${dot}`} />
        <div className="min-w-0 flex-1">
          <p className={`text-sm ${active ? "" : "text-stone-400 dark:text-stone-500"}`}>{source.label}</p>
          <p className="truncate text-xs text-stone-500">{source.status}</p>
        </div>
        {state && (
          <button
            className="btn px-2.5 py-1 text-xs"
            disabled={account.isPending}
            onClick={() => account.mutate(state === "none" || state === "expired" ? "login" : "logout")}
          >
            {state === "none" || state === "expired" ? "Đăng nhập" : state === "login" ? "Huỷ" : "Đăng xuất"}
          </button>
        )}
        <Switch on={source.enabled && source.ready} disabled={!source.ready} onChange={(on) => toggle.mutate(on)} label={`Bật quét ${source.label}`} />
      </div>
      <div className="space-y-1.5 pl-4.5">
        {source.warning && <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-400">{source.warning}</p>}
        {account.error && <p className="mt-1.5 text-xs text-red-600">{account.error.message}</p>}
        {state && (
          <details className="group mt-1 text-xs text-stone-500">
            <summary className="cursor-pointer list-none select-none hover:text-stone-700 dark:hover:text-stone-300">
              <span className="group-open:hidden">Lưu ý an toàn tài khoản ›</span>
              <span className="hidden group-open:inline">Ẩn lưu ý</span>
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-4 leading-relaxed">
              {GUIDES[source.id as AccountId].map((line) => <li key={line}>{line}</li>)}
            </ul>
          </details>
        )}
        {source.id === "web" && source.ready && (
          <details className="group mt-1 text-xs text-stone-500">
            <summary className="cursor-pointer list-none select-none hover:text-stone-700 dark:hover:text-stone-300">
              <span className="group-open:hidden">Trang web tìm trong đó ›</span>
              <span className="hidden group-open:inline">Ẩn</span>
            </summary>
            <input
              key={webDomains.join(",")}
              className="input mt-2 text-xs"
              defaultValue={webDomains.join(", ")}
              onBlur={(e) => {
                const next = e.target.value.split(",").map((d) => d.trim()).filter(Boolean);
                if (next.join(",") !== webDomains.join(",")) domains.mutate(next);
              }}
            />
            <p className="mt-1">Cách nhau bằng dấu phẩy. Để trống là tìm cả web, sẽ lẫn nhiều trang bán hàng.</p>
          </details>
        )}
      </div>
    </li>
  );
}

export function Sources({ sources, webDomains }: { sources: RadarSource[]; webDomains: string[] }) {
  return (
    <section className="card p-5">
      <h2 className="mb-3 text-sm font-medium">Nguồn quét</h2>
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {sources.map((s) => <Row key={s.id} source={s} webDomains={webDomains} />)}
      </ul>
      <p className="mt-4 border-t border-stone-100 pt-3 text-xs leading-relaxed text-stone-500 dark:border-stone-800">
        Mật khẩu chỉ nhập trên trang của Facebook hoặc Threads trong cửa sổ Chrome, app không nhận và không lưu. App chỉ giữ phiên
        đăng nhập trên máy này, bấm Đăng xuất là xoá hẳn.
      </p>
    </section>
  );
}
