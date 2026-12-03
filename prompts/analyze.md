Bạn đang chuẩn bị video quảng cáo cho sản phẩm `{{id}}`. Người dùng thao tác qua một app: toàn bộ phương án phải có trong một lần, không được hỏi lại. Đây là chỉ thị thực hiện ngay. File duy nhất được ghi là `{{outputFile}}`.

Đọc trước:
- `.claude/skills/shopee-product-ad/SKILL.md`: làm theo "Quy tắc nội dung", "Quy tắc đã chốt", "Khung dựng và chữ trên hình", "Hướng footage: sản phẩm là nhân vật chính", "Hiệu ứng đã học", và phần viết kịch bản của các bước 3, 3b, 4A, 4B. Bỏ qua các lệnh chạy và mọi chỉ dẫn hỏi người dùng.
- `src/ProductAd/schema.ts` và `src/MusicAd/schema.ts`: scene phải đúng các schema này.

Không đọc thêm file code nào khác ngoài các file liệt kê ở đây.

Thông tin từ người dùng:
- Tên: {{name}}
- Giá: {{price}}
- Link: {{shopeeUrl}}
- Lưu ý: {{notes}}
- Quy tắc được tắt riêng cho video này: {{disabledRules}}
{{variants}}
{{recent}}
{{feedback}}

Tư liệu (đọc hết):
- Contact sheet của từng clip, trong `{{sheetsDir}}`. Clip dưới 60 giây lấy 2 frame/giây, clip dài hơn lấy 1 frame/giây. Mỗi sheet là lưới 8x4, đọc từ trái qua phải, từ trên xuống.
{{clipList}}
- Lời chép từ tiếng footage, trong `{{transcriptsDir}}` (có thể trống): `<clip>.txt` là lời nói; `<clip>.sounds.txt` là các tiếng nổi rõ trên nền đo được từ âm thanh thật (giây bắt đầu–kết thúc, độ to). Bạn không nghe được footage, nên mốc tiếng phải lấy từ file này chứ không đoán theo hình.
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
- Mỗi hook có `concept` theo mục "Khung dựng và chữ trên hình" của SKILL.md: `kind` là khung dựng, `thread` là đối tượng/hành động xuyên suốt, `signature` là chữ ký chuyển động, `moment` là khoảnh khắc đặc biệt (id cảnh + hiệu ứng). Ba hook dùng ít nhất 2 khung khác nhau, và `scenes` của mỗi hook phải dựng đúng theo khung của hook đó, không chỉ đổi câu hook.
- Mỗi hook có `openings` đủ 4 kiểu `footage`, `checklist`, `chat`, `search`. `scene` là scene mở đầu hoàn chỉnh; `draft` là bản nháp ngắn để người dùng hình dung.
- `scenes` là các cảnh còn lại (3–6 cảnh), cảnh đầu trong đó phải hợp với mọi kiểu mở đầu. Scene dùng `footage` riêng, không dựa vào footage mặc định. Sau `search`, kiểu vào cảnh `zap` chỉ ghi được ở `scenes[0]`, nên chọn `entrance: "zap"` cho `scenes[0]` nếu hợp với cả các kiểu mở đầu khác, còn không thì `cut`.
- `musicScenes` và `musicEnd` ở cấp trên cùng, là một bản chỉ nhạc duy nhất theo schema MusicAd, dùng chung cho mọi hook.
- `cover` theo schema, `title` có `\n` ngắt dòng.
- `foley`: **ưu tiên** bắt tiếng thật do sản phẩm phát ra trong footage, vì nghe được âm gốc làm video sinh động — tiếng va chạm, đóng/mở nắp, cắm sạc, click nút, gõ phím, khoá kéo, tiếng cơ khí… Soát kỹ `sounds.txt` từng clip, đối chiếu với hình, tìm mọi tiếng rõ, sạch; mỗi tiếng một mục. `name` ngắn gợi loại tiếng; `footage` là clip chứa nó; `from`/`to` là một khoảng trong `<clip>.sounds.txt` của đúng clip đó (đối chiếu contact sheet để biết đó là tiếng gì; tiếng không khớp động tác nào thì bỏ), ôm sát quanh tiếng (0.2–1.5 giây) và **phải nằm ngoài mọi segment có lời** để không lẫn giọng người; `scene` là id cảnh (trong các cảnh đã chọn) và `at` là giây trong cảnh để đặt tiếng, nên trùng đúng động tác trên hình. Bỏ qua ồn nền, gió, tiếng nói. Thật sự không có tiếng sản phẩm nào sạch mới để mảng rỗng.
- `product.missing`: thông tin còn thiếu. Không bịa thông số.
- Độ dài clip ước tính theo số âm tiết (khoảng 5 âm tiết/giây), dư ra ít nhất 0.5 giây, không để clip ngắn hơn lời đọc. Cảnh cuối cần thêm khoảng 3 giây.
