import { useMutation } from "@tanstack/react-query";
import { Gauge, LoaderCircle, Plus, Sparkles, Tags, X, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { api } from "../../api";
import { Sources } from "../../components/Sources";
import { Callout } from "../../components/ui";
import { useRadar } from "./Layout";

const QUESTION = /\?|nào|nên|tư vấn|xin|review|ở đâu|có .+ không/i;

function CardTitle({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint: string }) {
  return (
    <div className="mb-4 flex items-start gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-cyan-100 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300">
        <Icon size={18} />
      </span>
      <div>
        <h2 className="text-base leading-6 font-bold">{title}</h2>
        <p className="text-xs text-fg-muted">{hint}</p>
      </div>
    </div>
  );
}

export function RadarSettings() {
  const { keywords, dailyLimit, repliedToday, sources, webDomains } = useRadar();
  const [keyword, setKeyword] = useState("");
  const add = useMutation({ mutationFn: api.addKeyword });
  const existing = new Set(keywords.map((k) => k.keyword.toLowerCase()));
  const suggestions = keywords
    .filter((k) => !QUESTION.test(k.keyword))
    .flatMap((k) => [`nên mua ${k.keyword} nào`, `${k.keyword} loại nào tốt`, `tư vấn ${k.keyword}`])
    .filter((s) => !existing.has(s.toLowerCase()));
  const remove = useMutation({ mutationFn: api.deleteKeyword });
  const limit = useMutation({ mutationFn: api.setDailyLimit });
  const ideas = useMutation({ mutationFn: api.suggestKeywords });
  const fresh = ideas.data?.ideas.filter((i) => !existing.has(i.keyword.toLowerCase())) ?? [];
  const failure = add.error ?? remove.error ?? limit.error ?? ideas.error;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="card p-6">
          <CardTitle icon={Tags} title="Từ khoá" hint="Mỗi lần quét dùng toàn bộ danh sách này. Facebook và Threads chỉ lấy 5 từ khoá lâu chưa tìm nhất." />
          {keywords.length > 0 ? (
            <div className="mb-4 flex flex-wrap gap-2">
              {keywords.map((k) => (
                <span key={k.id} className="chip chip-on cursor-default pr-1">
                  {k.keyword}
                  <button
                    aria-label={`Xoá từ khoá ${k.keyword}`}
                    className="flex size-5 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-brand-200 dark:hover:bg-brand-500/30"
                    onClick={() => remove.mutate(k.id)}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="mb-4 rounded-[10px] border border-dashed border-line px-4 py-3 text-[13px] text-fg-muted">Chưa có từ khoá nào. Thêm ít nhất một từ khoá để quét.</p>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (keyword.trim()) add.mutate(keyword, { onSuccess: () => setKeyword("") });
            }}
          >
            <input
              className="input"
              aria-label="Từ khoá mới"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Viết như người đang hỏi: pin dự phòng nào tốt, tư vấn củ sạc"
            />
            <button className="btn shrink-0" disabled={add.isPending || !keyword.trim()}>
              <Plus size={15} /> Thêm
            </button>
          </form>
          <p className="mt-2.5 text-xs text-fg-muted">Từ khoá dạng câu hỏi gặp người đang cần mua; từ khoá trần như "quạt mini" chủ yếu ra bài bán hàng.</p>
          <div className="mt-5 border-t border-line pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-fg-muted">Claude đọc từ khoá nào ra mục đạt điểm, ra đơn, cách người mua tự gọi tên món đồ và nhu cầu chưa có sản phẩm để gợi ý.</p>
              <button className="btn h-8 shrink-0 px-2.5 text-xs" onClick={() => ideas.mutate()} disabled={ideas.isPending}>
                {ideas.isPending ? <LoaderCircle size={13} className="animate-spin" /> : <Sparkles size={13} />}
                {ideas.data ? "Gợi ý lại" : "Gợi ý từ khoá"}
              </button>
            </div>
            {ideas.data && (
              <ul className="mt-3 space-y-2">
                {fresh.length === 0 && <li className="text-xs text-fg-muted">Đã thêm hết gợi ý. Bấm Gợi ý lại để có thêm.</li>}
                {fresh.map((idea) => (
                  <li key={idea.keyword} className="flex items-start gap-3">
                    <button type="button" className="chip shrink-0" disabled={add.isPending} onClick={() => add.mutate(idea.keyword)}>
                      <Plus size={12} /> {idea.keyword}
                    </button>
                    <span className="pt-1 text-xs text-fg-muted">{idea.reason}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {suggestions.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-fg-2">Thử dạng câu hỏi:</span>
              {suggestions.map((s) => (
                <button key={s} type="button" className="chip" disabled={add.isPending} onClick={() => add.mutate(s)}>
                  <Plus size={12} /> {s}
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="card p-6">
          <CardTitle icon={Gauge} title="Giới hạn trả lời" hint="Số câu trả lời tối đa mỗi ngày, để tài khoản không bị đánh spam." />
          <label className="flex items-center gap-3">
            <input
              key={dailyLimit}
              type="number"
              min={1}
              aria-label="Giới hạn trả lời mỗi ngày"
              className="input h-10 w-24 text-center text-base font-semibold"
              defaultValue={dailyLimit}
              onBlur={(e) => Number(e.target.value) !== dailyLimit && limit.mutate(Number(e.target.value))}
            />
            <span className="text-[13px] text-fg-2">câu mỗi ngày</span>
          </label>
          <p className="mt-3 text-xs text-fg-muted">
            Hôm nay đã trả lời <b className="text-fg tabular-nums">{repliedToday}</b>. Khi tới giới hạn, nút Copy trong hàng đợi tạm khoá tới hôm sau.
          </p>
        </section>
      </div>

      {failure && <Callout kind="error">{failure.message}</Callout>}

      <Sources sources={sources} webDomains={webDomains} />
    </div>
  );
}
