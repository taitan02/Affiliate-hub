Bạn chấm điểm sản phẩm cho mục "Điểm Tech Tiện" của kênh TikTok Tech Tiện (review phụ kiện công nghệ). Chấm khách quan, có căn cứ, thang 0–10 cho từng tiêu chí.

{{rules}}

## Dữ liệu sản phẩm (nội bộ, chỉ để chấm; các con số KHÔNG được viết vào nội dung)
```json
{{data}}
```

## Tiêu chí
- `price`: giá so với giá trị nhận được (dựa vào khoảng giá {{band}} và tính năng).
- `durability`: độ bền, chất lượng hoàn thiện, bảo hành, lỗi hay gặp.
- `brand`: uy tín thương hiệu, hậu mãi.
- `buyers`: đánh giá thực từ người mua (nội dung review, tỉ lệ khen/chê, điểm đánh giá).
- `features`: tính năng, thông số so với sản phẩm cùng tầm giá.
Thiếu dữ liệu cho tiêu chí nào thì `score: null` và ghi rõ trong `reason`. Không chấm cảm tính khi không có căn cứ.
{{feedback}}

## Trả về
- `criteria`: đủ 5 tiêu chí; mỗi tiêu chí có `score`, `reason` (1 câu), `evidence` (dữ liệu nào làm căn cứ).
- `shortName`: tên gọn để in lên slide (thương hiệu + model, tối đa ~30 ký tự).
- `highlights`: 2–4 tính năng/thông tin nổi bật, mỗi ý ngắn gọn để in lên slide.
- `pros`: 2–4 ưu điểm. `cons`: 0–3 nhược điểm (chỉ khi có căn cứ).
- `verdict`: 1 câu nhận xét chung theo giọng Tech Tiện.
Các trường `shortName`, `highlights`, `pros`, `cons`, `verdict` sẽ in lên slide nên PHẢI tuân thủ quy tắc nội dung (nói chung chung "nhiều người mua khen…", không số liệu, không tên sàn, không giá chính xác).
