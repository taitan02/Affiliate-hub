# Affiliate Hub: brief để thiết kế design system

Dán toàn bộ file này cho ChatGPT. Kết quả nó trả về (theo mục "Cần trả về" ở cuối) lưu thành `docs/STYLE-GUIDE.md`, Claude Code sẽ làm lại UI theo đúng file đó.

---

## Bối cảnh

Affiliate Hub là web app chạy local trên Mac, **một người dùng duy nhất** (chính người làm affiliate Shopee), mở ở `http://127.0.0.1:4100` trong trình duyệt desktop. Không có đăng nhập, không có nhiều người dùng, không cần mobile (nhưng không được vỡ khi cửa sổ hẹp ~1024px).

Toàn bộ chữ trên UI là **tiếng Việt** (có dấu, câu thường khá dài). Người dùng mở app hằng ngày, làm việc lâu: cần dễ đọc, gọn, chuyên nghiệp, không loè loẹt, không bày tràn lan.

Ba việc chính:
1. **Video**: đưa footage sản phẩm vào, AI phân tích, người dùng chọn hook/giọng/nhạc/kịch bản trên một trang, app chạy pipeline sản xuất tới bước chờ duyệt. Người dùng tự bấm Render.
2. **Link**: mỗi video ở mỗi nơi đăng có một Sub_id riêng; nhập CSV đơn hàng Shopee để biết video nào ra đơn, bao nhiêu hoa hồng.
3. **Radar**: từ từ khoá, app tự tìm người đang hỏi mua trên YouTube, diễn đàn, web, Facebook, Threads; AI chấm điểm và soạn sẵn câu trả lời. Người dùng tự copy và tự đăng (app không bao giờ tự comment).

Phụ: **Nhạc** là thư viện nhạc nền.

## Ràng buộc kỹ thuật

- React 19 + **Tailwind CSS v4** (cấu hình bằng `@theme` trong CSS), **không dùng thư viện component** (không shadcn, MUI...). Component tự viết, nên design system phải đơn giản để tự dựng.
- Có thể thêm một bộ icon (ví dụ lucide-react) và một font từ Google Fonts. Font phải hỗ trợ tiếng Việt đầy đủ.
- Phải có **cả sáng và tối**, theo cài đặt hệ điều hành.
- Dữ liệu tự làm mới qua SSE, nên nhiều thứ thay đổi trạng thái tại chỗ (job đang chạy → xong).

## UI hiện tại và vấn đề

Nền xám đá (stone), chỉ dùng một màu nhấn xanh dương rất ít; nav là một dòng chữ nhỏ trên cùng; card viền mờ; tiêu đề đều cỡ `text-sm`, thứ bậc chữ gần như phẳng; không có icon; trạng thái đang tải là màn trắng (`return null`); trạng thái rỗng chỉ là một dòng chữ xám; Board Video là 4 cột kanban hầu như trống (21 sản phẩm đều nằm ở cột cuối). Người dùng đánh giá: xấu, thiếu hệ thống.

---

## Điều hướng

4 khu: **Video** (mặc định), **Radar**, **Link**, **Nhạc**. Có các trang con không nằm trên nav: Tạo video, Run (đang phân tích / chọn option), Sản phẩm.

Nên có chỗ hiển thị số đếm nhanh, ví dụ: Video đang chạy, Radar có bao nhiêu lead mới, số đã trả lời hôm nay / giới hạn.

---

## Màn hình

### 1. Video: Danh sách sản phẩm (`/`)

- Dữ liệu mỗi sản phẩm: `id` dạng slug (vd `anker-25k-165w`), số biến thể video, một dòng ghi chú (có thể là lỗi, tô đỏ), trạng thái thuộc 1 trong 4 nhóm: **Chờ chọn**, **Đang chạy**, **Chờ duyệt**, **Đã render**.
- Hiện tại ~21 sản phẩm, đa số "Đã render". Số lượng sẽ tăng dần (vài chục tới vài trăm).
- Hành động: nút chính **Tạo video**; bấm một sản phẩm → trang Sản phẩm (hoặc trang Run nếu đang ở "Chờ chọn").
- Gợi ý: kanban 4 cột không hợp với dữ liệu lệch như vậy; cân nhắc danh sách/bảng có bộ lọc theo trạng thái, có thumbnail video nếu có.

### 2. Tạo video (`/new`)

Form một trang, hai cột:
- Trái: **Thư mục input** (nút mở hộp thoại chọn thư mục của macOS; sau khi chọn hiện "Nhận 5 video, 3 ảnh, 1 file HTML"), **Id** (tự gợi ý), **Tên sản phẩm**, **Link Shopee**, **Giá (tuỳ chọn)**.
- Phải: **Lưu ý cho video này** (textarea), **Quy tắc mặc định**: 7 chip bật/tắt (Không mặt người, Clip 1x, Luôn chuyển động, Không SFX chuyển cảnh, Không so sánh hãng khác, Âm thanh sản phẩm, Không nhắc dòng điện thoại cũ). Mặc định bật hết; tắt thì chip gạch ngang.
- Nút chính **Phân tích** → sang trang Run. Lỗi validate hiện cạnh nút.

### 3. Run: đang phân tích (`/runs/:id`)

Danh sách các bước của job (component **Steps**, xem dưới), có log realtime. Khi phân tích xong tự chuyển sang màn chọn option.

### 4. Run: Chọn option (trang dài nhất, quan trọng nhất)

Các khối:
1. **Tên sản phẩm** + danh sách cảnh báo "thiếu thông tin" (màu vàng/amber) do AI phát hiện.
2. **Hook và kịch bản**: 3–5 lựa chọn dạng thẻ chọn một (radio card). Mỗi thẻ: nhãn "Khuyên dùng" (nếu có), góc tiếp cận, câu hook trong ngoặc kép, một dòng tóm tắt.
3. **Âm thanh** (cột trái): toggle 2 lựa chọn "Có giọng đọc" / "Chỉ nhạc". Nếu có giọng: chọn **Cảnh mở đầu** (2–3 radio card, mỗi cái có nhãn + nháp lời) và chọn **Giọng** (3–6 radio card, mỗi cái có trình phát audio nghe thử).
4. **Nhạc nền** (cột phải): radio card "Không dùng nhạc" + danh sách bài, mỗi bài có trình phát audio.
5. **Kịch bản (N cảnh)**: mỗi cảnh một hàng: số thứ tự + id cảnh, rồi 2 textarea cạnh nhau (Lời đọc + Phụ đề, hoặc Chữ + Phụ khi chỉ nhạc). Khoảng 5–10 cảnh.
6. **Chân trang**: một dòng tóm tắt kiểu chữ (style: cinematic/sale/minimal/unbox; font tiêu đề: inter/bevietnam; phụ đề: chunk/karaoke) với link "Đổi" mở ra các nhóm chip; checkbox "Upscale clip độ phân giải thấp, khoảng N phút" (chỉ hiện khi cần); nút chính **Submit**.

Cần: thứ bậc rõ để người dùng đi từ trên xuống, radio card đẹp và dễ quét, audio player không chiếm quá nhiều chỗ.

### 5. Sản phẩm (`/products/:id`)

- Tiêu đề: id sản phẩm.
- Mỗi **biến thể video** một khối: bên trái video dọc 9:16 (rộng ~220px, có poster; nếu chưa render thì khung placeholder "Chưa render"); bên phải id biến thể, danh sách lời từng cảnh, và khối **Duyệt**: nút "Mở Studio để duyệt" (mở tab mới), nút chính **Render** / "Render lại", ô "Yêu cầu sửa, ví dụ: đổi cảnh 3 cho nhanh hơn" + nút Gửi.
- **Đăng và link**: ô link Shopee gốc; hàng thêm nơi đăng (chọn biến thể + chọn nền tảng: TikTok, Shopee Video, Facebook, YouTube, Threads, Comment trả lời, Khác + nút Thêm + link ngoài "Mở Shopee Affiliate"); danh sách nơi đăng, mỗi dòng: nền tảng · biến thể, "3 đơn · 45.000₫", checkbox Đã đăng, nút "Copy Sub_id: xxx", nút Xoá (chỉ khi chưa có đơn), 2 ô nhập (link affiliate, link bài đăng) tự lưu khi rời ô.
- **Video khác**: lưới video phụ.
- **Tiến trình**: component Steps.

### 6. Link (`/links`)

- 4 ô số liệu: Đơn đã khớp, Hoa hồng chờ xử lý, Hoa hồng hoàn thành, Đơn huỷ (tiền VNĐ dạng `45.000₫`).
- Dòng ghi chú khi có đơn không khớp Sub_id.
- **Nhập CSV**: nút chọn file; sau khi chọn hiện "N dòng" + lưới 6 dropdown ghép cột (Mã đơn hàng, Trạng thái, Giá trị đơn, Hoa hồng, Thời gian đặt, Mã sản phẩm) + nút chính "Nhập N dòng"; sau khi nhập hiện kết quả "Đã nhập X, khớp Y, chưa khớp Z".
- **Hiệu quả theo nơi đăng**: bảng: Video (link), Nền tảng (+ nhãn "chưa đăng"), Sub_id, Đơn, Giá trị, Hoa hồng (số căn phải). Trạng thái rỗng: "Thêm nơi đăng ở trang sản phẩm để bắt đầu theo dõi".

### 7. Radar (`/radar`)

- **Từ khoá**: danh sách chip từ khoá (bấm × để xoá), ô nhập + nút Thêm, nút chính **Quét** (tắt khi đang quét hoặc không có nguồn nào sẵn sàng); bên dưới là Steps của lần quét gần nhất.
- **Nguồn quét**: 5 nguồn (Tinhte, YouTube, Web qua Tavily, Facebook, Threads). Mỗi dòng: chấm trạng thái (xanh = đang bật, vàng = có cảnh báo, xám = tắt/chưa sẵn sàng), tên, một dòng trạng thái nhỏ (vd "4/100 lượt tìm hôm nay", "2/3 lần quét hôm nay"), nút Đăng nhập/Đăng xuất (chỉ Facebook, Threads), công tắc bật/tắt. Có thể có dòng cảnh báo màu vàng (vd bị yêu cầu xác minh, tạm dừng). Mỗi nguồn Facebook/Threads có phần gấp "Lưu ý an toàn tài khoản" (5–6 gạch đầu dòng); nguồn Web có phần gấp để sửa danh sách tên miền. Cuối khối là đoạn nhỏ về việc app không lưu mật khẩu. **Cảnh báo rủi ro bị khoá tài khoản phải thật rõ**, nhưng không được làm trang rối.
- **Xu hướng từ khoá (90 ngày)** và **Câu hỏi lặp lại, gợi ý làm video**: hai danh sách ngắn cạnh nhau (tên + số liệu phụ).
- **Hàng đợi trả lời · N**: góc phải có "Hôm nay 3/[10]" (ô số sửa được giới hạn mỗi ngày). Khi tới giới hạn hiện cảnh báo vàng. Mỗi **lead** là một thẻ:
  - Hàng meta: điểm (0–100, nên có màu theo mức), link sản phẩm liên quan, chủ đề, tên miền nguồn (căn phải).
  - Ngữ cảnh (chữ nhỏ, xám), nội dung bài gốc ("tác giả: nội dung", có thể dài nhiều dòng).
  - Textarea câu trả lời AI soạn sẵn, sửa được, tự lưu.
  - Cảnh báo vàng nếu chưa có link affiliate.
  - 3 nút: Bỏ qua, "Copy và mở bài" (copy rồi mở bài gốc tab mới), nút chính **Đã trả lời** (chỉ bật sau khi đã copy).
  - Có thể có vài chục lead; cần dễ quét, xử lý nhanh từng cái.

### 8. Nhạc (`/music`)

- Ô "Link trang bài trên Pixabay" + nút chính "Thêm file nhạc" (mở chọn file).
- Danh sách bài: tên, nhãn "từ sản phẩm cũ" (nếu có), link "Nguồn", trình phát audio.
- Trạng thái rỗng cần thiết kế.

---

## Component dùng chung cần định nghĩa

- **Steps** (tiến trình job, dùng ở Run, Sản phẩm, Radar): mỗi bước một dòng: biểu tượng trạng thái (chờ ○, đang chạy ●, xong ✓, lỗi ✕, bị ngắt ✕ vàng, đã huỷ –), tên bước tiếng Việt (vd "Claude phân tích", "Enhance footage", "Render"), bên phải: chi tiết đang chạy, thời gian `m:ss`, nút Huỷ (đang chạy) hoặc Chạy lại (lỗi/huỷ). Thanh tiến độ mỏng khi có %. Lỗi in chữ đỏ (có thể dài). Dưới cùng là khung log monospace cuộn được, tối đa ~12 dòng.
- **Button**: chính, phụ, nhỏ (trong hàng), nguy hiểm (Xoá), trạng thái disabled và đang xử lý.
- **Input, Textarea, Select, Checkbox, Switch**; nhãn trên ô; lỗi dưới ô.
- **Radio card** (thẻ chọn một, có thể chứa audio player).
- **Chip**: chip lọc/bật-tắt, chip từ khoá xoá được, badge trạng thái, badge điểm.
- **Card / Section** có tiêu đề, có thể có hành động bên phải tiêu đề.
- **Page header**: tiêu đề trang + mô tả ngắn + hành động chính.
- **Stat tile** (ô số liệu), **Table** (số căn phải, hàng hover).
- **Callout**: info, cảnh báo (amber), lỗi (đỏ), thành công.
- **Disclosure** (phần gấp "Lưu ý ... ›").
- **Audio player** gọn (hiện dùng `<audio controls>` mặc định của trình duyệt, cao 32px).
- **Video thumbnail** 9:16 và placeholder.
- **Empty state**, **Loading** (skeleton), **Error** của cả trang.
- **Toast** nhỏ cho "Đã copy", "Đã lưu".

---

## Cần trả về

Viết một style guide bằng **Markdown**, cụ thể tới mức một lập trình viên dựng lại được mà không phải đoán:

1. **Hướng tổng thể**: 2–3 câu về cảm giác (ví dụ: công cụ nội bộ gọn kiểu Linear), và bố cục khung app (sidebar hay top nav, độ rộng nội dung).
2. **Design tokens** dưới dạng khối CSS dùng được ngay cho Tailwind v4:
   ```css
   @theme { --color-...: ...; --font-sans: ...; --radius-...: ...; }
   ```
   kèm giá trị cho chế độ tối. Gồm: màu nền các lớp, chữ (chính/phụ/mờ), viền, một màu nhấn chính, màu trạng thái (thành công, cảnh báo, lỗi, thông tin, đang chạy), thang cỡ chữ + line-height + độ đậm, thang khoảng cách dùng thực tế, bo góc, bóng đổ. Màu phải đạt tương phản WCAG AA.
3. **Font**: tên font Google Fonts có hỗ trợ tiếng Việt, và font mono cho log.
4. **Icon**: bộ icon và cỡ chuẩn; icon cho từng mục nav và từng nền tảng nếu cần.
5. **Spec từng component** ở danh sách trên: kích thước, padding, các trạng thái (hover, focus, active, disabled, loading), biến thể. Viết bằng class Tailwind hoặc mô tả số đo, không cần code React.
6. **Bố cục từng màn hình** ở mục Màn hình: khối nào ở đâu, lưới mấy cột, cái gì là hành động chính. Có thể vẽ wireframe ASCII.
7. **Quy tắc trạng thái**: rỗng, đang tải, lỗi, cảnh báo rủi ro; cách viết chữ trên UI (ngắn, tiếng Việt tự nhiên, không viết hoa toàn bộ).
8. **Những điều không làm** (ví dụ: không gradient, không dùng quá một màu nhấn...).
