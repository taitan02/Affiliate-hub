Viết toàn bộ nội dung một bài carousel ảnh TikTok cho kênh Tech Tiện (review phụ kiện công nghệ), khung dọc 9:16. Mục tiêu: người xem lưu bài và follow kênh.

{{rules}}

## Ý tưởng
```json
{{idea}}
```

## Hook đã chọn (dùng cho slide bìa)
```json
{{hook}}
```

## Hồ sơ sản phẩm (điểm Tech Tiện đã tính sẵn, thang 10)
```json
{{products}}
```

## Cấu trúc
- Slide 1 `cover`: `title`/`subtitle` lấy từ hook (được chỉnh nhẹ cho gọn), `itemIds` tối đa 3 sản phẩm để hiện ảnh.
- Với mỗi sản phẩm, theo thứ tự trong ý tưởng:
  - `product`: `name` (tên gọn), `headline` (1 câu tóm ý), `features` 2–4 ý ngắn (thông tin, tính năng nổi bật của sản phẩm/thương hiệu).
  - `proscons`: `pros` 2–3 ý, `cons` 0–3 ý (chỉ khi có căn cứ trong hồ sơ).
  - `score`: `verdict` 1 câu nhận xét. Điểm số app tự in, không viết điểm vào verdict.
  - Bài nhiều sản phẩm (từ 4) có thể gộp `product` và `proscons` cho gọn, nhưng mỗi sản phẩm luôn có `score`.
- Dạng xếp hạng/so sánh: thêm 1 slide `summary` trước slide cuối, `rows` mỗi sản phẩm 1 nhãn ngắn ("Đáng tiền nhất", "Cho người hay đi xa"…).
- Có thể thêm `tip` (mẹo, kiến thức) nếu hợp ý tưởng.
- Slide cuối `cta`: kêu gọi follow kênh để xem phần sau / lưu bài, không ghi @tên kênh.
- Mỗi dòng chữ ngắn (slide là ảnh, chữ to). Tổng số slide khoảng {{slides}}.
- `caption`: 1–3 câu, có câu hỏi kéo bình luận. `hashtags`: 4–8 hashtag tiếng Việt/không dấu, không tên nền tảng. `pinned`: bình luận ghim ngắn (ví dụ hỏi ý kiến hoặc "link ở bio").
- Chỉ dùng `itemId` có trong hồ sơ.
