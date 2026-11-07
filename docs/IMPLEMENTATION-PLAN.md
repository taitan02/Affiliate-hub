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

## Phase 2: Video Dashboard `[ ]`
- [ ] Hero ngắn + CTA Tạo video.
- [ ] 4 stat tile (Tổng, Đang chạy, Chờ duyệt/Chờ chọn, Đã render) tính từ `/api/products`.
- [ ] Tab lọc theo trạng thái có số đếm, tìm theo id, sắp xếp.
- [ ] Lưới card: cover lớn 9:16, thời lượng (đọc metadata video phía client), id, badge trạng thái, số biến thể, ghi chú lỗi; số đơn/hoa hồng nếu chốt dùng `/api/links`.
- [ ] Loading skeleton, rỗng, lỗi.

## Phase 3: Run Options `[ ]`
- [ ] Bố cục theo câu trả lời ở mục "Cần chốt".
- [ ] Thẻ chọn có thumbnail/audio, trạng thái chọn rõ (viền, glow, check).
- [ ] Trạng thái submit: đang gửi, lỗi tại chỗ, thành công → tiến trình.
- [ ] Màn đang phân tích dùng Steps mới (progress, log, highlight bước đang chạy).
- [ ] Kiểm tra state không mất khi SSE refetch.

## Phase 4: Hoàn thiện `[ ]`
- [ ] Áp shell + primitive cho NewVideo, Product, Links, Radar, Music.
- [ ] Motion: hover card, chuyển tab, panel trượt, thẻ chọn, progress, phản hồi thành công/lỗi.
- [ ] Kiểm tra sáng/tối, 1024px, bàn phím/focus, reduced motion, không lỗi console, `npm run lint` + `npm run build`, xem thật trên trình duyệt.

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
