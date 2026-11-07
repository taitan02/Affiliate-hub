import { useMutation } from "@tanstack/react-query";
import { ArrowRight, Check, FileCode2, FolderOpen, Image, LoaderCircle, Video } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { RULES, type InputScan } from "@shared/contract";
import { api } from "../api";
import { Callout, PageHeader, Section } from "../components/ui";

export function NewVideo() {
  const navigate = useNavigate();
  const [inputDir, setInputDir] = useState("");
  const [inputs, setInputs] = useState<InputScan>();
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [shopeeUrl, setShopeeUrl] = useState("");
  const [price, setPrice] = useState("");
  const [notes, setNotes] = useState("");
  const [disabledRules, setDisabledRules] = useState<string[]>([]);

  const pick = useMutation({
    mutationFn: async () => {
      const { path } = await api.pickFolder();
      if (!path) return;
      const scan = await api.scanInput(path);
      setInputDir(path);
      setInputs(scan.inputs);
      setId((current) => current || scan.suggestedId);
    },
  });
  const analyze = useMutation({
    mutationFn: () => api.createRun({ inputDir, id, name, shopeeUrl, price, notes, disabledRules }),
    onSuccess: (run) => navigate(`/runs/${run.id}`),
  });
  const error = pick.error ?? analyze.error;

  return (
    <div className="space-y-6">
      <PageHeader title="Tạo video" description="Chọn thư mục footage và điền thông tin sản phẩm. Claude sẽ phân tích rồi đưa ra các lựa chọn." />

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Section step={1} title="Thông tin sản phẩm">
          <div className="space-y-4">
            <div>
              <span className="label">Thư mục input</span>
              <button
                className={`flex w-full cursor-pointer items-center gap-3 rounded-xl border border-dashed p-4 text-left transition duration-200 hover:border-brand-400 hover:bg-brand-50/50 dark:hover:bg-brand-500/5 ${
                  inputDir ? "border-brand-300 bg-brand-50/40 dark:border-brand-500/40 dark:bg-brand-500/5" : "border-line-strong"
                }`}
                onClick={() => pick.mutate()}
                disabled={pick.isPending}
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-brand-100 text-brand-600 dark:bg-brand-500/20 dark:text-brand-300">
                  {pick.isPending ? <LoaderCircle size={19} className="animate-spin" /> : <FolderOpen size={19} />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold">{inputDir || "Chọn thư mục footage"}</span>
                  <span className="text-xs text-fg-muted">{pick.isPending ? "Đang đọc thư mục…" : inputDir ? "Bấm để chọn thư mục khác" : "Mở hộp thoại chọn thư mục của macOS"}</span>
                </span>
              </button>
              {inputs && (
                <div className="mt-2 flex animate-fade-in flex-wrap gap-1.5">
                  {([
                    [Video, inputs.clips.length, "video"],
                    [Image, inputs.images.length, "ảnh"],
                    [FileCode2, inputs.html.length, "file HTML"],
                  ] as const).map(([Icon, n, label]) => (
                    <span key={label} className="chip cursor-default">
                      <Icon size={13} /> {n} {label}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <label className="block">
              <span className="label">Id</span>
              <input className="input font-mono" value={id} onChange={(e) => setId(e.target.value)} placeholder="anker-25k-165w" />
              <span className="mt-1 block text-xs text-fg-muted">Chữ thường, số và dấu gạch ngang. Dùng làm tên thư mục sản phẩm.</span>
            </label>
            <label className="block">
              <span className="label">Tên sản phẩm</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="block">
              <span className="label">Link Shopee</span>
              <input className="input" value={shopeeUrl} onChange={(e) => setShopeeUrl(e.target.value)} />
            </label>
            <label className="block">
              <span className="label">Giá (tuỳ chọn)</span>
              <input className="input" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Để trống nếu chưa có" />
            </label>
          </div>
        </Section>

        <Section step={2} title="Cấu hình video">
          <div className="space-y-4">
            <label className="block">
              <span className="label">Lưu ý cho video này</span>
              <textarea className="input min-h-32 resize-y" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ví dụ: nhấn mạnh pin 20 giờ, không quay cận mặt" />
            </label>
            <div>
              <span className="label">Quy tắc mặc định</span>
              <p className="mb-2 text-xs text-fg-muted">Bấm để tắt riêng cho video này.</p>
              <div className="flex flex-wrap gap-2">
                {RULES.map((rule) => {
                  const off = disabledRules.includes(rule.key);
                  return (
                    <button
                      key={rule.key}
                      aria-pressed={!off}
                      className={`chip ${off ? "text-fg-muted line-through opacity-70" : "chip-on"}`}
                      onClick={() => setDisabledRules(off ? disabledRules.filter((k) => k !== rule.key) : [...disabledRules, rule.key])}
                    >
                      {!off && <Check size={12} strokeWidth={3} />}
                      {rule.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Section>
      </div>

      <div className="flex flex-col items-end gap-3">
        {error && <div className="w-full max-w-xl"><Callout kind="error" title="Chưa phân tích được">{error.message}</Callout></div>}
        <button className="btn btn-primary h-11 px-6 text-sm" onClick={() => analyze.mutate()} disabled={analyze.isPending}>
          {analyze.isPending ? <LoaderCircle size={17} className="animate-spin" /> : null}
          {analyze.isPending ? "Đang tạo…" : "Phân tích"}
          {!analyze.isPending && <ArrowRight size={17} />}
        </button>
      </div>
    </div>
  );
}
