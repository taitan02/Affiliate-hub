# Làm lại UI: kế hoạch và tiến độ

Nguồn yêu cầu: `docs/UI-BRIEF.md` (nghiệp vụ), `docs/STYLE-GUIDE.md` (thiết kế), yêu cầu người dùng ngày 2026-11-08 (Vibrant Premium, Rich Motion, sáng + tối, desktop ≥1024px). Kiến trúc chung và luật dự án nằm ở `docs/HANDOFF.md`, không chép lại ở đây.

Trạng thái: `[ ]` chưa làm · `[~]` đang làm · `[x]` xong.

## Phase 0: Audit `[x]`

### Hiện trạng web (`web/src`, ~1.200 dòng)
- `main.tsx`: QueryClient, một `EventSource("/api/events")` gọi `invalidateQueries()` cho **mọi** query ở mỗi sự kiện; top nav 4 mục; 7 route.
- `index.css`: Tailwind v4, vài class `.card .btn .btn-primary .input .label .option .chip`. Không có token, không có font, không có icon.
- Tối/sáng: chỉ `dark:` theo `prefers-color-scheme`, không có nút chuyển, không có class `.dark`.
- Trang: `Board` (kanban 4 cột), `NewVideo`, `Run` (→ `Options` khi `stage === "choosing"`), `Product`, `Links`, `Radar`, `Music`.
- Component: `Steps` (job + log + Huỷ/Chạy lại), `Posts` (nơi đăng, Sub_id; export `vnd`, `platformLabel`), `Review` (Studio, Render, yêu cầu sửa), `Sources` (nguồn Radar, `Switch` riêng).
- Loading đang là `return null`; lỗi là một dòng chữ đỏ; rỗng gần như không có.

### Logic phải giữ nguyên
- Toàn bộ `web/src/api.ts` và kiểu trong `shared/contract.ts`. Không đổi endpoint, body, kiểu.
- SSE: server phát `change` sau mọi request không phải GET và mỗi lần job báo tiến độ → client refetch tất cả. Giữ cơ chế, nhưng UI không được remount khi refetch: chỉ hiện skeleton khi `!data`, không khi `isFetching`.
- State form cục bộ phải sống qua refetch:
  - `Options`: hook, opening, audio, giọng, nhạc, kiểu chữ, upscale, `edits` theo khoá `hook/audio/opening`. Submit gửi `scenes` chỉ khi đã sửa; xong gọi `navigate(0)`.
  - `NewVideo`: chọn thư mục → `scanInput` → gợi ý id; `disabledRules`.
  - `LeadCard`: draft lưu khi blur; "Đã trả lời" chỉ bật sau khi copy; khoá Copy khi chạm giới hạn ngày.
  - `Posts`: link affiliate / link bài lưu khi blur; Xoá chỉ khi chưa có đơn; component được key theo `shopeeUrl`.
  - `Radar`: ô giới hạn ngày key theo `dailyLimit`; nút Quét tắt khi đang chạy hoặc không có nguồn sẵn sàng.
  - `Links`: luồng preview CSV → ghép cột → nhập.
- Điều hướng: Board → `/runs/:id` nếu đang "Chờ chọn" có `activeRunId`, ngược lại `/products/:id`; `RunPage` tự chuyển sang `/products/:id` khi stage là review/rendering/done.
- Luật an toàn Radar (UI-BRIEF, HANDOFF): cảnh báo khoá tài khoản phải rõ, không được làm như app tự đăng.

### Tái sử dụng được
`Steps` (đổi giao diện, giữ logic), `Switch`, `vnd`, `platformLabel`, `media()`, `GUIDES` trong `Sources`.

### Dữ liệu thật đang có cho Dashboard
`ProductCard`: `id` (slug), `column`, `note`, `failed`, `variants[]` (mỗi cái có `video`, `cover`, `composition`, `scenes`), `extraVideos`, `activeRunId`, `shopeeUrl`. **Không có**: tên sản phẩm, thời lượng, lượt xem, tương tác, thời gian cập nhật. Đơn và hoa hồng theo video có ở `/api/links` (`posts[]` theo `productId`).

## Phase 1: Nền tảng thiết kế `[x]`
- [x] `lucide-react`; Be Vietnam Pro + DM Mono qua `<link>` trong `web/index.html`.
- [x] `index.css`: token brand (= indigo), biến ngữ nghĩa theo theme ánh xạ qua `@theme inline` thành class `bg-app bg-sidebar bg-surface bg-surface-2 text-fg text-fg-2 text-fg-muted border-line border-line-strong shadow-card shadow-brand rounded-card rounded-control`; `dark:` theo class `.dark`; keyframes `animate-slide-up/fade-in/pulse-soft`; tắt chuyển động khi `prefers-reduced-motion`. Màu trạng thái dùng palette mặc định của Tailwind (emerald, amber, rose, blue, cyan, violet, pink) vì trùng giá trị STYLE-GUIDE.
- [x] Class cũ (`.card .btn .btn-primary .input .label .option .chip`) đổi sang token để trang cũ hợp shell mới; sẽ thay bằng primitive khi làm lại từng trang.
- [x] Theme: script trong `index.html` đặt `.dark` trước khi vẽ; `useTheme` trong `Shell.tsx` (Sáng/Tối/Theo hệ thống, lưu `localStorage`, chuyển màu mượt bằng class `theme-transition`).
- [x] `components/Shell.tsx`: sidebar 224px (Video có số đang chạy, Radar có số lead), header 64px (tìm sản phẩm → `/?q=`, trả lời hôm nay/giới hạn, trạng thái kết nối, chọn theme), nội dung max 1440px, hiệu ứng vào trang theo route. SSE chuyển từ `main.tsx` vào `Shell` (vẫn invalidate mọi query; có thêm invalidate khi kết nối lại).
- [x] `server/routes.ts`: `/api/events` ghi một dòng comment ngay khi mở để trình duyệt nhận `open` (trước đây chỉ mở khi có sự kiện đầu tiên). **Cần khởi động lại server** mới có hiệu lực; trước đó header báo "Đang kết nối lại" dù cập nhật vẫn chạy.
- [x] `Board` lọc theo `?q=`.
- Đã kiểm tra: lint, build, xem thật ở 1280px và 1024px, sáng và tối, không tràn ngang, không lỗi console. Chưa kiểm tra: trạng thái "Trực tiếp" (cần restart server).
- Phát triển UI: `.claude/launch.json` chạy riêng `vite` ở 4101 (proxy `/api` sang 4100), vì server 4100 không nhận asset mới sau khi build lại nếu chưa restart.

## Phase 2: Video Dashboard `[x]`
- [x] Hero gradient + CTA Tạo video (thay cho page header ở trang này).
- [x] 4 StatTile (Sản phẩm, Đang chạy, Chờ bạn xử lý, Đã render), count-up một lần khi trang mở.
- [x] Tab lọc có số đếm (+ "Có lỗi" khi có), lưu ở `?status=`; tìm theo tên/id qua `?q=` của header; sắp xếp: cần xử lý trước / tên / hoa hồng.
- [x] Lưới card: video làm thumbnail (poster = cover), hover nhấc card + zoom + phát video không tiếng, thời lượng đọc từ metadata, badge trạng thái, biến thể, số đơn + hoa hồng (gộp `posts` của `/api/links` theo `productId`), ghi chú lỗi/đang chạy, thanh chạy vô định khi đang chạy, link Shopee.
- [x] Skeleton khi chưa có dữ liệu, ErrorState có Thử lại, EmptyState khi chưa có sản phẩm và khi lọc không ra.
- [x] `components/ui.tsx`: `TONES`, `Badge`, `StatTile`, `EmptyState`, `ErrorState`; `index.css` thêm `.skeleton`, `animate-shimmer`, `animate-indeterminate`.
- [x] Server: `ProductCard.name` = tên nhập ở lần chạy gần nhất trong app, không thì `null` (UI hiện id). **Không** lấy tiêu đề cover của studio vì nhiều cái là câu hook ("BẠN CHỌN MÀU NÀO?"). Ghi chú đang chạy dùng `STEP_LABELS` thay vì mã bước. Cần restart server.
- Đã kiểm tra: lint, build, xem thật ở 1280 và 1024px, sáng và tối, hover phát video, tab lọc, tìm không ra. Chưa thấy thật: trạng thái Đang chạy/Chờ chọn/Có lỗi (dữ liệu hiện chỉ có Đã render), ErrorState, tên sản phẩm (cả 21 sản phẩm đều làm trước khi có app nên chưa có tên).

## Phase 3: Run Options `[x]`
- [x] `Options.tsx`: breadcrumb + tiêu đề, callout thông tin thiếu, 5 bước đánh số (Hook · Âm thanh gồm mở đầu + giọng · Nhạc nền · Kịch bản · Phong cách hiển thị). Phong cách/font/phụ đề thành thẻ chọn có swatch, nhãn tiếng Việt (giá trị gửi đi giữ nguyên).
- [x] Panel tóm tắt dính bên phải (≥1280px, trượt vào từ phải): sản phẩm, những gì đã chọn (bấm để cuộn tới bước), upscale + ước tính, nút Bắt đầu sản xuất (đang gửi / lỗi tại chỗ). Dưới 1280px thay bằng thanh hành động dính đáy.
- [x] Kịch bản: nhãn cột, badge "đã sửa" trong tóm tắt, nút Khôi phục bản gốc (xoá bản sửa của tổ hợp hiện tại).
- [x] Logic giữ nguyên: state, khoá `edits`, cách tính upscale, body `api.submit`, `navigate(0)` khi xong.
- [x] `Run.tsx`: skeleton, ErrorState, màn đang chạy có % tổng, bước hiện tại, callout khi pipeline dừng.
- [x] `Steps.tsx` làm lại (dùng ở Run, Sản phẩm, Radar): icon lucide theo trạng thái, bước đang chạy tô nền brand, thanh % hoặc chạy vô định, log nền tối có Copy log, dòng lỗi đỏ.
- [x] `ui.tsx` thêm `clock`, `Callout`, `Switch` (chuyển từ `Sources.tsx`), `RadioCard` (div role=radio, Enter/Space), `AudioPlayer` (gọn, chỉ một bài phát cùng lúc).
- [x] Sidebar: mục Video sáng cả ở `/new`, `/runs/*`, `/products/*`.
- Không có ảnh sản phẩm trong panel: API không phục vụ file trong thư mục input (chỉ products/data/music), nên dùng ô icon. Không có nút "đổi sản phẩm" vì một run gắn với một sản phẩm.
- Đã kiểm tra bằng dữ liệu giả lập chặn `fetch` ngay trong tab trình duyệt (DB thật chưa có run nào): chọn hook, sửa cảnh, nghe giọng (chỉ một audio phát), submit lỗi, màn đang chạy/lỗi, 1440 và 1024px, sáng/tối. Giả lập refetch (sự kiện online) → bản sửa, lựa chọn và focus ô đang gõ được giữ. **Chưa chạy với một run thật.**

## Phase 4: Hoàn thiện `[x]`
- [x] `ui.tsx` thêm `PageHeader` (có breadcrumb), `Section` (chuyển từ Options), `toast` + `Toaster` (góc trên phải, tự ẩn 3 giây trừ lỗi), `copy()` (copy + toast, báo lỗi nếu clipboard bị chặn). `Toaster` gắn trong `Shell`.
- [x] Tạo video: 2 bước đánh số, ô chọn thư mục kiểu dropzone + chip số video/ảnh/HTML, chip quy tắc có dấu tick, lỗi bằng Callout.
- [x] Sản phẩm: header có breadcrumb và tên; job đang chạy hiện ngay trên đầu, lịch sử ở cuối; mỗi biến thể có badge trạng thái/giọng, cảnh đánh số, khối Duyệt và render (spinner, toast khi đưa vào hàng đợi/gửi yêu cầu sửa). `Posts`: `PlatformBadge` (ô màu + mã nền tảng, vì lucide v1 không có icon thương hiệu), chip Đã đăng/Chưa đăng, Copy Sub_id có toast, xoá bằng icon (vẫn hỏi xác nhận, vẫn chỉ khi chưa có đơn), toast "Đã lưu" khi lưu link.
- [x] Link: 4 StatTile màu riêng (tiền dạng ₫), callout đơn chưa khớp, khối nhập CSV có nút Huỷ và kết quả bằng Callout, bảng có header nền, số căn phải, Sub_id mono, EmptyState.
- [x] Radar: nút Quét ở header (spinner khi đang quét), chip từ khoá có nút xoá riêng, Steps lần quét gần nhất; `Sources` thành lưới thẻ có icon, chấm trạng thái, **callout rủi ro khoá tài khoản luôn hiện** (STYLE-GUIDE §6.7), lưu ý chi tiết vẫn ở phần gấp; lead: ô điểm màu theo mức (80+/60+/40+), bài gốc dạng trích dẫn, nhãn ô trả lời, copy qua `copy()` (chỉ mở bài và bật "Đã trả lời" khi copy được), EmptyState.
- [x] Nhạc: header, form có nhãn, lưới thẻ bài có `AudioPlayer`, EmptyState có CTA, skeleton.
- [x] Bỏ class `.option`/`.option-on` không còn dùng; không còn màu `stone-*`.
- Đã kiểm tra: lint, build, xem thật Sản phẩm, Radar, Link, Tạo video, Nhạc ở 1280 và 1024px, sáng và tối, không tràn ngang, không lỗi console, Tab có viền focus. Chưa bấm thật các nút ghi dữ liệu (Render, Gửi sửa, Thêm nơi đăng, Quét, Đã trả lời, nhập CSV) để không đụng dữ liệu thật; logic gọi API không đổi.

## Quyết định đã chốt (2026-11-08)
1. Run Options giữ đúng các option thật của pipeline (hook, cảnh mở đầu, giọng, nhạc, kịch bản, kiểu chữ, upscale), sắp thành các bước đánh số + panel tóm tắt dính bên phải (sản phẩm, lựa chọn, ước tính upscale, nút chạy). Không thêm video ngang/ngắn, phong cách giả, SEO, ETA không có dữ liệu.
2. Dashboard: bỏ lượt xem/tương tác; dùng số đơn + hoa hồng thật từ `/api/links`; thời lượng đọc từ metadata video ở client; thêm trường `name` (cộng thêm, không phá) vào `ProductCard`.
3. Video Dashboard dùng lưới card (thay cho bảng ở STYLE-GUIDE §6.1).
4. Header không có "tài khoản": thay bằng trạng thái kết nối, mức trả lời Radar hôm nay, nút theme.
5. Thêm `lucide-react` (dependency mới duy nhất). Font qua Google Fonts, mất mạng thì dùng font dự phòng.
6. Không tạo `AI-CONTEXT.md`: bối cảnh chung ở `HANDOFF.md`, tiến độ UI ở file này.
7. Primitive chỉ tạo ở phase nào lần đầu dùng tới, không tạo sẵn component chưa dùng.

## Nhật ký
- 2026-11-08: Phase 0 xong. Chưa sửa code.
- 2026-11-08: Phase 1 xong. File: `package.json`, `web/index.html`, `web/src/index.css`, `web/src/main.tsx`, `web/src/components/Shell.tsx`, `web/src/pages/Board.tsx`, `server/routes.ts`, `.claude/launch.json`.
- 2026-11-08: Phase 2 xong. File: `web/src/pages/Board.tsx`, `web/src/components/ui.tsx`, `web/src/components/Shell.tsx` (placeholder tìm kiếm), `web/src/index.css`, `server/studio.ts`, `shared/contract.ts`.
- 2026-11-08: Phase 3 xong. File: `web/src/pages/Options.tsx`, `web/src/pages/Run.tsx`, `web/src/components/Steps.tsx`, `web/src/components/ui.tsx`, `web/src/components/Sources.tsx`, `web/src/components/Shell.tsx`, `web/src/pages/Board.tsx`, `web/src/index.css`.
- 2026-11-08: Phase 4 xong. File: `web/src/components/{ui,Shell,Posts,Review,Sources}.tsx`, `web/src/pages/{NewVideo,Product,Links,Radar,Music,Options}.tsx`, `web/src/index.css`.
