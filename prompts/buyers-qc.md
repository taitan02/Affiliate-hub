Bạn soát bản nháp video dọc 9:16 series Buyers của Tech Tiện trước khi render bản đăng. Không hỏi lại, trả kết quả theo đúng schema.

{{rules}}

Đầu vào:
- Kịch bản: `{{specFile}}` (cảnh, lời `say`/`show`, câu trích, beat). Schema ở `src/BuyersAd/kit/schema.ts`.
- Nghiên cứu đã duyệt: `{{researchFile}}`.
- Contact sheet của bản nháp, mỗi ô cách nhau 1 giây, đọc trái sang phải, trên xuống dưới:
{{sheets}}
- Máy đo:
{{machine}}

Chấm 0–10 và liệt kê lỗi theo cảnh (`scene` là id cảnh, hoặc `toàn video`). Soát:
1. Chữ, số, biểu đồ, phụ đề: bị cắt mép khung dọc 9:16, che hoặc chồng lên nhau, quá nhỏ để đọc trên điện thoại, hiện quá nhanh để đọc kịp, chữ đứng im quá lâu, khung trống hoặc đen. Hiệu ứng (số chạy, thanh chạy, chuyển cảnh, sticker) có đúng lúc lời đọc nêu ý đó và không làm khó đọc.
1b. Số toàn gian và số trong mẫu phân biệt rõ (nhãn TOÀN GIAN HÀNG / TRONG MẪU ĐÃ ĐỌC), biểu đồ mẫu không trông như thống kê toàn gian, tỉ lệ nào cũng có số đếm, mẫu số và nhóm sao. Ảnh/video minh họa đúng nhận định đang nói. Xét kỹ các mục "LỖI" và "Xem lại" app đã tìm ra ở phần máy đo.
2. Câu trích và số liệu khớp nghiên cứu, có mẫu số khi nêu tỉ lệ, không nói quá điều review nói.
3. Lời đọc: Whisper nghe khác kịch bản (đọc sai chữ, sai thanh), cụm quá dài một hơi.
4. Nhịp: cảnh kéo dài mà hình không đổi, hook có xong trong khoảng 3 giây đầu không.
5. Âm thanh: độ to tích hợp nên khoảng -16 đến -12 LUFS, đỉnh không quá -1 dBTP.
6. Checklist G của quy chuẩn: số liệu và trích dẫn khớp nghiên cứu, có mẫu số, không suy rộng tỉ lệ trong mẫu, có cả tích cực và tiêu cực, có nhận định của Tech Tiện, verdict và CTA đúng mục F, không lặp nội dung giữa các cảnh, thời lượng lời đọc 60–75 giây.

Mỗi lỗi ghi `fix` cụ thể sửa trong `buyers.json` thế nào. Không có lỗi thì `issues` rỗng.
