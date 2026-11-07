import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import { RULES, type InputScan } from "@shared/contract";
import { api } from "../api";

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
    <div className="card p-5">
      <h1 className="mb-4 font-medium">Thiết lập video mới</h1>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-3">
          <div>
            <span className="label">Thư mục input</span>
            <button className="btn w-full justify-start truncate" onClick={() => pick.mutate()} disabled={pick.isPending}>
              {inputDir || "Chọn thư mục"}
            </button>
            {inputs && (
              <p className="mt-1 text-xs text-stone-500">
                Nhận {inputs.clips.length} video, {inputs.images.length} ảnh, {inputs.html.length} file HTML
              </p>
            )}
          </div>
          <label className="block">
            <span className="label">Id</span>
            <input className="input" value={id} onChange={(e) => setId(e.target.value)} placeholder="anker-25k-165w" />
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
        <div className="space-y-3">
          <label className="block">
            <span className="label">Lưu ý cho video này</span>
            <textarea className="input min-h-32" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <div>
            <span className="label">Quy tắc mặc định (bấm để tắt riêng cho video này)</span>
            <div className="flex flex-wrap gap-1.5">
              {RULES.map((rule) => {
                const off = disabledRules.includes(rule.key);
                return (
                  <button
                    key={rule.key}
                    className={`chip ${off ? "line-through" : "chip-on"}`}
                    onClick={() => setDisabledRules(off ? disabledRules.filter((k) => k !== rule.key) : [...disabledRules, rule.key])}
                  >
                    {rule.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      <div className="mt-5 flex items-center justify-end gap-3">
        {error && <p className="text-sm text-red-600">{error.message}</p>}
        <button className="btn btn-primary" onClick={() => analyze.mutate()} disabled={analyze.isPending}>Phân tích</button>
      </div>
    </div>
  );
}
