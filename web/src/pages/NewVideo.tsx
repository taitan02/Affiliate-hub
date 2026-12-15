import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, CloudDownload, FileCode2, FolderOpen, Image, LoaderCircle, RefreshCw, Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { RULES, TARGET_LENGTHS, type DriveInput, type TargetLength, type InputScan, type SheetItem, type ShopeePage } from "@shared/contract";
import { api } from "../api";
import { Callout, ErrorState, PageHeader, Section, Segmented } from "../components/ui";
import { extension } from "../extension";

const mb = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`);

function KindSwitch() {
  const [params, setParams] = useSearchParams();
  return (
    <Segmented
      label="Loại video"
      items={[{ key: "footage", label: "Từ footage" }, { key: "buyers", label: "Người mua nói gì" }]}
      value={params.get("kind") === "buyers" ? "buyers" : "footage"}
      onChange={(kind) => setParams(kind === "buyers" ? { kind } : {}, { replace: true })}
    />
  );
}

export function NewVideo() {
  const [params] = useSearchParams();
  const itemId = params.get("sheet");
  const sheet = useQuery({ queryKey: ["sheet"], queryFn: api.sheet, enabled: !!itemId });
  if (!itemId) return params.get("kind") === "buyers" ? <BuyersForm /> : <VideoForm />;
  if (sheet.error) return <ErrorState error={sheet.error} onRetry={() => void sheet.refetch()} />;
  if (!sheet.data) return <div className="skeleton h-96 rounded-card" />;
  const item = sheet.data.items.find((i) => i.itemId === itemId);
  if (!item) return <Callout kind="error" title="Không thấy dòng này trên sheet">Itemid {itemId}. Quét lại ở trang Từ Sheet.</Callout>;
  if (item.hasProduct)
    return (
      <Callout kind="info" title={`Dòng ${item.row} đã có sản phẩm trong app`}>
        <Link className="font-semibold underline" to={`/products/${item.productId}`}>Mở {item.productId}</Link>
      </Callout>
    );
  // Mounted only once the row is known, so the fields start from it and SSE refetches never overwrite what the user typed.
  return <VideoForm key={item.itemId} item={item} />;
}

function VideoForm({ item }: { item?: SheetItem }) {
  const navigate = useNavigate();
  const [inputDir, setInputDir] = useState(item?.localDir ?? "");
  const [inputs, setInputs] = useState<InputScan>();
  const [driveLink, setDriveLink] = useState("");
  const [drive, setDrive] = useState<DriveInput>();
  const [id, setId] = useState(item?.productId ?? "");
  const [name, setName] = useState(item?.name ?? "");
  const [shopeeUrl, setShopeeUrl] = useState(item?.itemLink ?? "");
  const [price, setPrice] = useState(item?.price ?? "");
  const [notes, setNotes] = useState(item && item.fullName && item.fullName !== item.name ? `Tên đầy đủ trên Shopee: ${item.fullName}\n` : "");
  const [disabledRules, setDisabledRules] = useState<string[]>([]);
  const [length, setLength] = useState<TargetLength | "auto">("auto");
  const [page, setPage] = useState<ShopeePage>();
  const images = page?.images;
  const [dropped, setDropped] = useState<string[]>([]);

  const pick = useMutation({
    mutationFn: async () => {
      const { path } = await api.pickFolder();
      if (!path) return;
      const scan = await api.scanInput(path);
      setInputDir(path);
      setInputs(scan.inputs);
      setDrive(undefined);
      setId((current) => current || scan.suggestedId);
    },
  });
  const readDrive = useMutation({
    mutationFn: () => api.driveInput(driveLink.trim()),
    onSuccess: (found) => {
      setDrive(found);
      setInputDir(found.inputDir);
      setInputs(undefined);
      setId((current) => current || found.suggestedId);
    },
  });
  const ext = useQuery({ queryKey: ["extension"], queryFn: extension.ping, retry: false, staleTime: Infinity });
  const outdated = !!ext.data && ext.data.version.localeCompare("0.5.0", undefined, { numeric: true }) < 0;
  const shopee = useMutation({
    mutationFn: () => extension.shopee(shopeeUrl.trim()),
    onSuccess: (found) => {
      setPage(found);
      setDropped([]);
    },
  });
  const { mutate: readShopee } = shopee;
  const autoRead = useRef(false);
  useEffect(() => {
    if (autoRead.current || !item?.itemLink || !ext.isSuccess || outdated) return;
    autoRead.current = true;
    readShopee();
  }, [item, ext.isSuccess, outdated, readShopee]);

  const analyze = useMutation({
    mutationFn: async () => {
      if (page) await api.saveShopee(inputDir, { ...page, images: page.images.filter((url) => !dropped.includes(url)) });
      const settings = { inputDir, id, name, shopeeUrl, price, notes, disabledRules, ...(length === "auto" ? {} : { length }), ...(drive && !item ? { driveFolder: drive.folderId } : {}) };
      return item ? api.makeSheetVideo(item.itemId, settings) : api.createRun(settings);
    },
    onSuccess: (run) => navigate(`/runs/${run.id}`),
  });
  const error = pick.error ?? readDrive.error ?? analyze.error;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tạo video"
        description={
          item
            ? `Điền sẵn từ dòng ${item.row} của sheet. Thêm lưu ý rồi bấm Phân tích; raw được tải về trước khi phân tích.`
            : "Chọn thư mục footage và điền thông tin sản phẩm. Claude sẽ phân tích rồi đưa ra các lựa chọn."
        }
        actions={!item && <KindSwitch />}
      />

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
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
                  <span className="block truncate text-[13px] font-semibold">{drive ? `Drive: ${drive.name}` : inputDir || "Chọn thư mục footage"}</span>
                  <span className="text-xs text-fg-muted">{pick.isPending ? "Đang đọc thư mục…" : inputDir ? "Bấm để chọn thư mục khác" : "Mở hộp thoại chọn thư mục của macOS"}</span>
                </span>
              </button>
              {item?.remote && inputDir === item.localDir && !inputs && (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-fg-muted">
                  <CloudDownload size={14} className="shrink-0" />
                  Raw trên Drive: {item.remote.length} file · {mb(item.remote.reduce((sum, f) => sum + f.size, 0))}
                  {item.local > 0 && `, đã có trên máy ${Math.min(item.local, item.remote.length)}`}. File còn thiếu được tải trước khi phân tích.
                </p>
              )}
              {!item && (
                <form
                  className="mt-2 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (driveLink.trim()) readDrive.mutate();
                  }}
                >
                  <input
                    className="input min-w-0 flex-1"
                    aria-label="Link thư mục footage trên Google Drive"
                    value={driveLink}
                    onChange={(e) => setDriveLink(e.target.value)}
                    placeholder="Hoặc dán link thư mục footage trên Google Drive"
                  />
                  <button type="submit" className="btn shrink-0" disabled={!driveLink.trim() || readDrive.isPending}>
                    {readDrive.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <CloudDownload size={15} />} Đọc
                  </button>
                </form>
              )}
              {drive && inputDir === drive.inputDir && (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-fg-muted">
                  <CloudDownload size={14} className="shrink-0" />
                  Trên Drive: {drive.files.length} file · {mb(drive.files.reduce((sum, f) => sum + f.size, 0))}. Footage được tải về iMac trước khi phân tích.
                </p>
              )}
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
            <div>
              <span className="label">Thời lượng</span>
              <p className="mb-2 text-xs text-fg-muted">Claude chọn số cảnh và viết lời cho vừa, cả bản có giọng lẫn bản chỉ nhạc.</p>
              <Segmented
                label="Thời lượng"
                items={[{ key: "auto" as const, label: "Tự động" }, ...Object.entries(TARGET_LENGTHS).map(([key, t]) => ({ key: key as TargetLength, label: t.label }))]}
                value={length}
                onChange={setLength}
              />
            </div>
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

      <Section
        step={3}
        title="Ảnh mô tả Shopee"
        hint="Claude đọc thông số trong các ảnh này. Bấm vào ảnh để bỏ ảnh thừa như banner, quà tặng."
        aside={
          ext.isSuccess &&
          !outdated && (
            <button className="btn h-8 shrink-0 px-3" disabled={!shopeeUrl.includes("shopee.vn") || shopee.isPending} onClick={() => shopee.mutate()}>
              {shopee.isPending ? <LoaderCircle size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              {images ? "Lấy lại" : "Lấy ảnh"}
            </button>
          )
        }
      >
        {ext.isError ? (
          <Callout kind="info" title="Cần extension TECH AFF trong Chrome">
            Shopee chỉ mở trang sản phẩm khi đã đăng nhập, nên ảnh được đọc bằng Chrome của bạn. Mở <code>chrome://extensions</code>, bật Developer mode, bấm Load
            unpacked, chọn thư mục <code>extension</code> trong repo affiliate-hub, rồi tải lại trang này.
          </Callout>
        ) : outdated ? (
          <Callout kind="info" title={`Extension đang ở bản ${ext.data?.version}, cần 0.5.0`}>
            Mở <code>chrome://extensions</code>, bấm nút tải lại ở thẻ TECH AFF rồi tải lại trang này.
          </Callout>
        ) : shopee.isPending ? (
          <p className="flex items-center gap-2 text-[13px] text-fg-2">
            <LoaderCircle size={15} className="animate-spin" /> Đang mở trang sản phẩm trong Chrome của bạn. Nếu Shopee bắt đăng nhập hay xác minh, tab sẽ hiện lên để bạn làm.
          </p>
        ) : shopee.error ? (
          <Callout kind="error" title="Chưa lấy được ảnh">{shopee.error.message}</Callout>
        ) : !images ? (
          <p className="text-[13px] text-fg-muted">{shopeeUrl.includes("shopee.vn") ? "Bấm Lấy ảnh để đọc phần Mô tả sản phẩm." : "Điền link Shopee ở bước 1 để lấy ảnh."}</p>
        ) : images.length === 0 ? (
          <p className="text-[13px] text-fg-muted">Phần mô tả của sản phẩm này không có ảnh.</p>
        ) : (
          <>
            <p className="mb-3 text-xs text-fg-muted">
              Dùng {images.length - dropped.length}/{images.length} ảnh. Ảnh quá dài được cắt thành nhiều đoạn khi lưu vào thư mục <code>shopee</code> trong thư mục input.
              Kèm {page?.variants.length ?? 0} biến thể và {page?.reviews.items.length ?? 0} đánh giá để Claude làm cảnh biến thể màu, cảnh đánh giá.
            </p>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8">
              {images.map((url, i) => {
                const off = dropped.includes(url);
                return (
                  <button
                    key={url}
                    aria-pressed={!off}
                    aria-label={`Ảnh ${i + 1}`}
                    className={`relative aspect-square cursor-pointer overflow-hidden rounded-lg border-2 bg-surface-2 transition ${off ? "border-transparent opacity-35 grayscale" : "border-brand-400"}`}
                    onClick={() => setDropped(off ? dropped.filter((u) => u !== url) : [...dropped, url])}
                  >
                    <img src={`${url}@resize_w320_nl.webp`} alt="" loading="lazy" className="size-full object-cover object-top" />
                    <span className="absolute top-1 left-1 rounded bg-black/60 px-1 text-[10px] font-semibold text-white tabular-nums">{i + 1}</span>
                    {!off && (
                      <span className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-brand-500 text-white">
                        <Check size={11} strokeWidth={3} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </Section>

      <div className="flex flex-col items-end gap-3">
        {error && <div className="w-full max-w-xl"><Callout kind="error" title="Chưa phân tích được">{error.message}</Callout></div>}
        <button className="btn btn-primary h-11 px-6 text-sm" onClick={() => analyze.mutate()} disabled={analyze.isPending}>
          {analyze.isPending ? <LoaderCircle size={17} className="animate-spin" /> : null}
          {analyze.isPending ? (images ? "Đang lưu ảnh và tạo…" : "Đang tạo…") : "Phân tích"}
          {!analyze.isPending && <ArrowRight size={17} />}
        </button>
      </div>
    </div>
  );
}

function BuyersForm() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [links, setLinks] = useState("");
  const create = useMutation({
    mutationFn: () => api.createBuyers({ name, links: links.split(/\s+/).filter(Boolean) }),
    onSuccess: ({ id }) => navigate(`/buyers/${id}`),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tạo video"
        description="Video dựng từ đánh giá của người mua ở nhiều shop. Thu review, nghiên cứu và kịch bản làm theo từng bước ở trang của video."
        actions={<KindSwitch />}
      />
      <Section step={1} title="Sản phẩm và nguồn đánh giá">
        <div className="max-w-2xl space-y-4">
          <label className="block">
            <span className="label">Tên sản phẩm</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="GOOJODOQ GFS025 quạt cầm tay có camera" />
          </label>
          <label className="block">
            <span className="label">Link sản phẩm ở các shop</span>
            <textarea
              className="input min-h-32 resize-y font-mono text-xs"
              value={links}
              onChange={(e) => setLinks(e.target.value)}
              placeholder={"https://shopee.vn/product/…\nhttps://www.lazada.vn/products/…"}
            />
            <span className="mt-1 block text-xs text-fg-muted">Mỗi dòng một link, Shopee hoặc Lazada. Nên có từ 2 shop trở lên, cùng một phiên bản sản phẩm.</span>
          </label>
        </div>
      </Section>
      <div className="flex flex-col items-end gap-3">
        {create.error && <div className="w-full max-w-xl"><Callout kind="error" title="Chưa tạo được">{create.error.message}</Callout></div>}
        <button className="btn btn-primary h-11 px-6 text-sm" onClick={() => create.mutate()} disabled={create.isPending}>
          {create.isPending && <LoaderCircle size={17} className="animate-spin" />}
          Tạo
          {!create.isPending && <ArrowRight size={17} />}
        </button>
      </div>
    </div>
  );
}
