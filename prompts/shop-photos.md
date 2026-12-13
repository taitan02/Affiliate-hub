- Ảnh mô tả của shop (mở xem từng ảnh bằng Read trước khi dùng; trong product.json ghi đường dẫn ở cột thứ hai):
{{list}}
- Cảnh dựng từ ảnh shop, dùng được ở cả bản có giọng (`overlay` của ProductAd) và bản chỉ nhạc (`overlay` của MusicAd), schema ở `shopPhotoOverlays` trong `src/ProductAd/schema.ts`. Footage của bạn vẫn là chính: tối đa 2 cảnh ảnh shop mỗi video (không tính `card` và `variants`), không hai cảnh ảnh shop liền nhau, không mở video bằng cảnh ảnh shop trừ `hero`.
  - `hero`: sản phẩm tách nền từ một ảnh shop (ưu tiên ảnh phân loại `shopee/variants/…` nền trơn, sản phẩm rõ) bay vào trên nền footage mờ, kèm `kicker` và `title` ngắn (tên máy, thông số chính). Hợp cho cảnh mở đầu hoặc trước lời chốt.
  - `card`: thẻ ảnh shop bật lên một bên trên footage, 1–3 nhãn thông số shop ghi dưới 16 ký tự. Chọn đoạn footage có sản phẩm ở nửa còn lại (`side` ngược phía sản phẩm).
  - `montage`: 3–6 ảnh shop cắt theo nhịp nhạc (`beat` = 60 / bpm của nhạc, mặc định 0.48), cảnh dài 1.5–3 giây. Hợp cho đoạn chuyển hoặc trước câu chốt.
  - `spot`: một ảnh infographic của shop, khoanh đúng vùng ghi thông số (`box` là x, y, rộng, cao theo tỉ lệ 0–1 của ảnh; mở xem ảnh để đo) rồi zoom cận; `label` nói lại thông số đó ngắn gọn, đúng chữ shop ghi. App tự điền `size`.
  - `versus`: ảnh shop ở trên, clip của chính cảnh đó ở dưới, cùng một chi tiết (ví dụ chân cắm gập, cổng sạc, kích thước so với tay). Chỉ dùng khi clip thật quay đúng chi tiết trong ảnh.
  - `variants`: các màu hoặc phân loại đang bán, ảnh từ danh sách biến thể Shopee bên dưới; bỏ phân loại hết hàng.
  - Không bao giờ dùng ảnh có giá, % giảm, voucher, "giảm đến…", quà tặng hay ngày sale. Thông số trên nhãn chỉ lấy đúng chữ shop ghi, ghi rõ là của shop khi đọc lời. Cảnh `hero`, `montage`, `spot`, `versus` không có `text` (MusicAd) vì đã có chữ riêng.
