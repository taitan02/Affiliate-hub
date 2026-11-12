Người dùng yêu cầu sửa video `{{variantId}}`. Đây là chỉ thị, thực hiện ngay, không hỏi lại.

Yêu cầu: {{request}}

Sửa `{{file}}` theo `src/ProductAd/schema.ts` (hoặc `src/MusicAd/schema.ts` nếu `composition` là `MusicAd`), và giữ các quy tắc trong `.claude/skills/shopee-product-ad/SKILL.md`.

Có thể tạo hoặc sửa file trong `{{folder}}/` (ví dụ cắt tiếng gốc bằng `ffmpeg` vào `{{folder}}/public/sfx/`). Footage gốc kèm âm thanh ở `{{inputDir}}`; footage trong `public/footage` đã xử lý và có thể không còn tiếng. Lời chép footage (để biết đoạn nào có giọng người) ở `{{runDir}}/transcripts/`. Lệnh nào cần quyền thì cứ chạy, người dùng sẽ được hỏi.

- Mọi file mà `product.json` trỏ tới phải tồn tại thật. Tạo file xong, kiểm tra lại bằng `ffprobe` hoặc `ls` rồi mới thêm vào `product.json`.
- Không làm được thì không sửa `product.json` theo kiểu nửa vời; nói rõ lý do.
- Không chạy render.

Trả lời ngắn: đã đổi gì, tạo file nào.
