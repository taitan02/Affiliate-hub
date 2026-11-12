import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, CheckCheck, ShieldQuestion, X } from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "react-router";
import { STEP_LABELS, type AskAnswer, type JobAsk } from "@shared/contract";
import { api } from "../api";
import { clock, toast, useNow } from "./ui";

/** A tool call Claude wants to make, with the buttons that answer it. */
export function AskCard({ jobId, ask }: { jobId: number; ask: JobAsk }) {
  const [denying, setDenying] = useState(false);
  const [message, setMessage] = useState("");
  const now = useNow(true);
  const reply = useMutation({
    mutationFn: (answer: AskAnswer) => api.answer(jobId, answer),
    onError: (err) => toast(err.message, "error"),
  });

  return (
    <div className="space-y-2.5 rounded-[10px] border border-amber-300 bg-amber-50 p-3 text-xs dark:border-amber-500/40 dark:bg-amber-500/10">
      <div className="flex items-start gap-2">
        <ShieldQuestion size={15} className="mt-px shrink-0 text-amber-600 dark:text-amber-400" />
        <p className="flex-1 font-semibold">{ask.title}</p>
        <span className="shrink-0 font-mono text-fg-muted tabular-nums">chờ {clock((now - ask.since) / 1000)}</span>
      </div>
      <pre className="max-h-40 overflow-auto rounded-md bg-slate-900 p-2.5 font-mono text-[11px] leading-5 break-all whitespace-pre-wrap text-slate-200 dark:bg-black/40">{ask.detail}</pre>
      {ask.reason && <p className="text-fg-muted">{ask.reason}</p>}
      {denying ? (
        <div className="space-y-2">
          <textarea
            className="input min-h-16 w-full text-xs"
            placeholder="Bảo Claude làm cách khác (không bắt buộc)"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <button className="btn h-7 px-2.5 text-xs" onClick={() => setDenying(false)} disabled={reply.isPending}>
              Thôi
            </button>
            <button className="btn h-7 px-2.5 text-xs" onClick={() => reply.mutate({ decision: "deny", message })} disabled={reply.isPending}>
              <X size={12} />
              Từ chối
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary h-7 px-2.5 text-xs" onClick={() => reply.mutate({ decision: "allow" })} disabled={reply.isPending}>
            <Check size={12} />
            Cho phép
          </button>
          {ask.rules.length > 0 && (
            <button className="btn h-7 px-2.5 text-xs" title={`Lưu luật: ${ask.rules.join(", ")}`} onClick={() => reply.mutate({ decision: "always" })} disabled={reply.isPending}>
              <CheckCheck size={12} />
              Luôn cho phép
            </button>
          )}
          <button className="btn h-7 px-2.5 text-xs" onClick={() => setDenying(true)} disabled={reply.isPending}>
            <X size={12} />
            Từ chối…
          </button>
          {ask.rules.length > 0 && <span className="min-w-0 truncate font-mono text-[11px] text-fg-muted">{ask.rules.join(", ")}</span>}
        </div>
      )}
    </div>
  );
}

/** Asks from other products, on every page, since a job sits paused until someone answers. */
export function AskDock() {
  const { data = [] } = useQuery({ queryKey: ["asks"], queryFn: api.asks });
  const { data: products = [] } = useQuery({ queryKey: ["products"], queryFn: api.products });
  const { pathname } = useLocation();
  // The product page already shows its own asks inline among the steps.
  const asks = data.filter((a) => pathname !== `/products/${a.productId}`);
  if (asks.length === 0) return null;

  return (
    <div className="max-h-[70vh] animate-slide-up overflow-hidden rounded-card border border-amber-300 bg-surface shadow-card dark:border-amber-500/40">
      <p className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-[13px] font-semibold">
        <ShieldQuestion size={16} className="text-amber-500" />
        Claude đang xin quyền ({asks.length})
      </p>
      <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto">
        {asks.map((a) => (
          <li key={a.jobId} className="space-y-2 px-4 py-3">
            <Link to={`/products/${a.productId}`} className="block truncate text-xs font-semibold hover:underline">
              {products.find((p) => p.id === a.productId)?.name ?? a.productId} · {STEP_LABELS[a.step] ?? a.step}
            </Link>
            <AskCard jobId={a.jobId} ask={a.ask} />
          </li>
        ))}
      </ul>
    </div>
  );
}
