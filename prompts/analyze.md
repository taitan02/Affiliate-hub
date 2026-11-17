Bạn đang chuẩn bị video quảng cáo cho sản phẩm `{{id}}`. Người dùng thao tác qua một app: toàn bộ phương án phải có trong một lần, không được hỏi lại. Đây là chỉ thị thực hiện ngay. File duy nhất được ghi là `{{outputFile}}`.

Đọc trước:
- `.claude/skills/shopee-product-ad/SKILL.md`: làm theo "Quy tắc nội dung", "Quy tắc đã chốt", "Hiệu ứng đã học", và phần viết kịch bản của các bước 3, 3b, 4A, 4B. Bỏ qua các lệnh chạy và mọi chỉ dẫn hỏi người dùng.
- `src/ProductAd/schema.ts` và `src/MusicAd/schema.ts`: scene phải đúng các schema này.

Không đọc thêm file code nào khác ngoài các file liệt kê ở đây.

Thông tin từ người dùng:
- Tên: {{name}}
- Giá: {{price}}
- Link: {{shopeeUrl}}
- Lưu ý: {{notes}}
- Quy tắc được tắt riêng cho video này: {{disabledRules}}
{{variants}}

Tư liệu (đọc hết):
- Contact sheet của từng clip, trong `{{sheetsDir}}`. Clip dưới 60 giây lấy 2 frame/giây, clip dài hơn lấy 1 frame/giây. Mỗi sheet là lưới 8x4, đọc từ trái qua phải, từ trên xuống.
{{clipList}}
- Lời chép từ tiếng footage, trong `{{transcriptsDir}}` (có thể trống).
- Ảnh mô tả: {{images}}
- HTML Shopee: {{html}}
{{shopeeVariants}}
{{reviews}}

Ghi kết quả bằng Write vào `{{outputFile}}`, là JSON đúng schema sau, rồi trả lời một câu ngắn:

```json
{{outputSchema}}
```

Yêu cầu nội dung:
- `clips`: mỗi clip dùng được, `footage` ghi dạng `footage/<slug>.mp4`, nêu đoạn dùng được và đoạn phải bỏ (ghi rõ giây có mặt người).
- `hooks`: 3 hướng hook khác nhau, đúng một hook có `recommended: true`. Không dùng hướng "sốc giá" nếu không có giá.
- Mỗi hook có `openings` đủ 4 kiểu `footage`, `checklist`, `chat`, `search`. `scene` là scene mở đầu hoàn chỉnh; `draft` là bản nháp ngắn để người dùng hình dung.
- `scenes` là các cảnh còn lại (3–6 cảnh), cảnh đầu trong đó phải hợp với mọi kiểu mở đầu. Scene dùng `footage` riêng, không dựa vào footage mặc định. Sau `search`, kiểu vào cảnh `zap` chỉ ghi được ở `scenes[0]`, nên chọn `entrance: "zap"` cho `scenes[0]` nếu hợp với cả các kiểu mở đầu khác, còn không thì `cut`.
- `musicScenes` và `musicEnd` ở cấp trên cùng, là một bản chỉ nhạc duy nhất theo schema MusicAd, dùng chung cho mọi hook.
- `cover` theo schema, `title` có `\n` ngắt dòng.
- `foley`: các tiếng do sản phẩm tạo ra từ footage. `from`/`to` là giây trong clip, phải nằm ngoài mọi segment có lời; `scene` là id cảnh và `at` là giây trong cảnh đó. Không có thì để mảng rỗng.
- `product.missing`: thông tin còn thiếu. Không bịa thông số.
- Độ dài clip ước tính theo số âm tiết (khoảng 5 âm tiết/giây), dư ra ít nhất 0.5 giây, không để clip ngắn hơn lời đọc. Cảnh cuối cần thêm khoảng 3 giây.
