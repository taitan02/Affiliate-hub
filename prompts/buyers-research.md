Bạn nghiên cứu review thật của người mua cho một video series Buyers ("Người mua đánh giá") của Tech Tiện về **{{name}}**. Người dùng thao tác qua một app: không hỏi lại, trả kết quả theo đúng schema.

{{rules}}

## Các shop đã đọc (thu thập lúc {{collectedAt}})

{{listings}}

## Mẫu đã đọc

{{sample}}

Bên dưới là toàn bộ review có nội dung người mua: **{{readLow}} review 1–3★** và **{{readHigh}} review 4–5★**. Review chỉ có nhãn, chỉ có ảnh/video hay chỉ có phản hồi của shop đã được để riêng, không nằm trong danh sách. App đọc sâu 1–3★ và một phần 4–5★: đây là mẫu có trọng tâm, không đại diện cho toàn bộ người mua. Chỉ phân bổ sao của shop mới nói về cơ cấu đánh giá toàn shop.

## Review đã đọc

Mỗi dòng: `[id] ★sao · shop · ngày · phân loại | nội dung`.

{{reviews}}

## Việc cần làm (Phase 1 và 2 của quy chuẩn)

1. `themes`: các insight người mua thực sự nhắc tới. Mỗi insight:
   - `category`: một nhóm chủ đề trong mục A (hoặc nhóm mới nếu cần).
   - `kind`: `praise`, `complaint` hoặc `mixed` (có ở cả hai phía).
   - **Đếm riêng khen và chê**: một chủ đề người mua vừa khen vừa chê (chất âm, độ vừa tai, pin…) thì tách thành hai insight `praise` và `complaint`, mỗi bên `reviewIds` riêng, để kịch bản nói được "X review khen" mà không lẫn người chê. Chỉ dùng `mixed` khi một review tự nói cả hai phía. Mọi ý chính, kể cả điểm mạnh nghe hiển nhiên, đều phải có số đếm.
   - `group`: mẫu số của insight: `low` (trên {{readLow}} review 1–3★), `high` (trên {{readHigh}} review 4–5★) hoặc `all` (cả hai).
   - `reviewIds`: **mọi** review trong danh sách có nhắc insight, ở cả hai nhóm sao. App tự đếm số và mẫu số cho từng nhóm từ danh sách id này, nên thiếu id là số sai. `count` / `total` cứ ghi theo cách bạn đếm, app sẽ ghi đè bằng số đếm từ id.
   - Một review có thể thuộc nhiều insight: không cộng số giữa các insight.
   - `detail`: chuyện gì xảy ra; phân biệt "nhắc tới" với "gặp lỗi", trải nghiệm một người với điều lặp lại nhiều.
   - `why`: vì sao người mua nên quan tâm (ảnh hưởng quyết định mua thế nào), một câu.
   - `quotes` (tối đa 4, **nguyên văn** từng chữ kể cả lỗi chính tả, được cắt bớt bằng dấu "…" nhưng không sửa chữ, kèm id). App so từng câu trích với review gốc và bỏ câu không khớp.
   - Xếp theo mức đáng chú ý; ưu tiên insight có ở cả 4–5★ và 1–3★.
2. `shopIssues`: lỗi của shop, giao hàng, đóng gói, hậu mãi; để riêng, không tính cho sản phẩm.
3. `who`: ai nên mua (`fits`), ai nên cân nhắc (`notFor`), rút từ review.
4. `value`: đáng tiền không và trong điều kiện nào, chỉ theo điều người mua nói; không đủ dữ liệu thì ghi rõ là chưa đủ.
5. `sample`: một câu nói rõ mẫu đã đọc (bao nhiêu review mỗi nhóm sao) và vì sao không đại diện cho toàn bộ người mua.
6. `verify`: các điểm CẦN XÁC MINH (số liệu mâu thuẫn, review có vẻ của phiên bản khác, nội dung có đánh dấu [BỊ CẮT], ảnh/video không khớp lời review, điều chỉ một người nói mà dễ bị hiểu thành phổ biến…). Không có thì mảng rỗng. Không biết một con số thì ghi "chưa có dữ liệu", không ước lượng.
7. `hooks`: 3 hướng mở video khác nhau, mỗi hướng một câu (`line`, đọc trong 3 giây, đúng sự thật) và lý do (`why`). Không giật tít, không tạo drama. Giọng của hook theo phân bổ sao toàn shop, không theo mẫu (mẫu cố ý dồn vào 1–3★): khi phần lớn đánh giá là 4–5★, ít nhất hai hướng mở bằng điểm mạnh được khen nhiều nhất rồi mới gợi điều cần biết (kiểu "Hơn … người chấm năm sao cho …, nhưng có một điều nên biết"); không hướng nào mở bằng lời chê như thể đó là ý kiến chung.
8. `title`: tên ngắn, đúng phiên bản sản phẩm. `summary`: 3–4 câu, có số liệu và mẫu số; mở bằng nhận định chung theo phân bổ sao toàn shop, rồi điểm mạnh, rồi "tuy nhiên" điểm cần biết.

Không thêm thông số từ hiểu biết riêng, không so sánh với sản phẩm cụ thể khác, không đưa tên hay tài khoản người mua vào bất kỳ chỗ nào.
{{feedback}}
