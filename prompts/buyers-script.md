Bạn viết kịch bản cho video dọc 9:16 series Buyers ("Người mua đánh giá") của Tech Tiện về **{{name}}**, dựng bằng bộ khung "kit" của studio. Người dùng thao tác qua một app: không hỏi lại. Chỉ được ghi hai file: `{{specFile}}` và `{{notesFile}}`.

{{rules}}

Đọc trước:
- `src/BuyersAd/kit/schema.ts`: hình dạng chính xác của `buyers.json` (các loại cảnh `hook`, `brand`, `product`, `anatomy`, `score`, `feature`, `tips`, `who`, `verdict` và các `layout` của beat). JSON phải đúng schema này.
- `{{researchFile}}`: nghiên cứu đã được người dùng duyệt (insight có mẫu số, `why`, câu trích nguyên văn, `who`, `value`, `sample`, `verify`). Số liệu chỉ được lấy từ đây và từ bảng gian hàng bên dưới.
- `{{assetsFile}}`: ảnh, clip, ảnh tách nền có trong `public/` (đường dẫn, kích thước, review gốc). Chỉ được trỏ tới những file này.

Không đọc thêm file code nào khác. Được mở xem ảnh gian hàng (`img/shop-…`, `img/variant-…`) để chọn ảnh cho cảnh `product`.

## Sản phẩm

{{product}}

## Hướng mở đã chọn

{{hook}}

## Gian hàng (số liệu toàn gian, ghi vào `shops` đúng như sau)

{{shops}}

## Mẫu đã đọc (số liệu trong mẫu)

{{sample}}

**Một bộ dữ liệu duy nhất cho cả video**: mọi mẫu số, tỉ lệ, lời đọc và graphic lấy từ bảng trên và `facts` của nghiên cứu hiện tại. Nếu số ở bản kịch bản cũ, ghi chú hay nghiên cứu khác bảng này thì dùng bảng này và sửa hết theo; không tự suy đoán vì sao số thay đổi (nếu thấy lệch, ghi vào phần Cần xác minh của ghi chú).

Có hai loại số, không được lẫn:
- **Toàn gian hàng**: tổng đánh giá, điểm, phân bổ sao (bảng trên). Chỉ những số này mới nói về cơ cấu đánh giá của gian.
- **Trong mẫu đã đọc**: mọi số về chủ đề (nóng, pin, thiết kế…). Lấy từ `facts` của từng insight trong nghiên cứu (`facts.low` trên review 1–3★ đọc sâu, `facts.high` trên review 4–5★ đã đọc). Luôn kèm mẫu số và nhóm sao, nói "trong mẫu" hoặc "trong số review mình đọc", không bao giờ nói như tỉ lệ của mọi người mua.

## Cấu trúc (mục D của quy chuẩn, dựng bằng các loại cảnh của kit)

1. `hook`: câu mở theo hướng đã chọn, trên clip review thật (`clip/r-…`; không có thì `clip/product-1.mp4`).
2. Credibility, dẫn bằng hình từ toàn gian xuống mẫu: cảnh `score` (phân bổ sao thật của gian; chọn `chart` là `donut` hoặc `stack` (thanh 100%) thay cho các thanh theo sao khi muốn khác bản trước) → một cảnh `feature` mở bằng `funnel` (tổng đánh giá gian ghi → đã lấy → có nội dung → đọc sâu, tầng đầu `scope: "shop"`, các tầng sau `sample`, số đúng bảng "Mẫu đã đọc") rồi tới insight đầu tiên. Nói rõ đã đọc bao nhiêu review và mẫu có trọng tâm thế nào, không để người xem hiểu tỉ lệ trong mẫu là tỉ lệ của mọi người mua.
3. Ngay sau `hook` luôn có cảnh `product` (3–4 giây, 1–2 cụm) để người xem biết đang nói về máy nào: tên máy và 1–3 điều gian hàng ghi (ví dụ dung lượng pin, chip), nói rõ là "gian ghi"/"hãng công bố", không nói như đã kiểm chứng. Hình:
   - `photos`: 1–4 ảnh gian hàng, ảnh đầu nên có đủ các màu nếu có; mở xem từng ảnh trước khi chọn. **Không dùng ảnh có giá, % giảm, voucher, "giảm đến…", quà tặng hay ngày sale** (quy chuẩn cấm nêu giá và ưu đãi); ảnh nhiều chữ tiếng Anh thì chỉ dùng khi phần chữ không lấn sản phẩm. Ảnh vuông dùng `fit: "contain"`; ảnh có sản phẩm nhỏ ở giữa có thể `cover` với `position`.
   - `facts`: tối đa 3 nhãn ngắn (dưới 20 ký tự) đúng chữ gian ghi, kit gắn nhãn "GIAN GHI".
   - `colors`: các màu đang bán theo danh sách ở trên (mã `swatch` gần đúng màu thật trong ảnh, nhãn tiếng Việt như "Đen", "Trắng", "Xanh", "Vàng"). Nếu nguồn màu ghi CẦN XÁC MINH thì vẫn dùng, ghi vào phần Cần xác minh của ghi chú.
   - `source` ví dụ "Ảnh gian hàng · Xiaomi Official Store".
4. Ngay sau `score` luôn có cảnh `brand` giới thiệu kênh và series, 2–3 cụm, kiểu: "Mình là Téc Tiện, đây là series Người mua đánh giá: mình đọc và phân tích đánh giá giúp bạn, để bạn khỏi phải đọc." (`show` ghi "Tech Tiện").
5. The Good và The Bad: 3–5 insight chính bằng cảnh `feature` (thứ tự theo insight hấp dẫn nhất). **Mỗi cảnh một thông điệp chính**, gồm: chuyện gì xảy ra, bao nhiêu review (có mẫu số), và vì sao người mua nên quan tâm. Không gộp lỗi shop vào lỗi sản phẩm; lỗi shop nếu đáng nói thì một câu riêng, nói rõ là lỗi của gian.
6. Verdict: cảnh `who` (ai nên mua, ai nên cân nhắc, đáng tiền trong điều kiện nào nếu `value` đủ dữ liệu), kèm một câu nhận định riêng của Tech Tiện dựa trên bằng chứng.
7. CTA: cảnh `verdict` cuối, câu hỏi hai lựa chọn liên quan vấn đề vừa phân tích, mời bình luận hoặc xem giá hiện tại ở giỏ hàng. Không nêu giá, không khẳng định có ưu đãi.

## Biểu đồ, bằng chứng và hiệu ứng (chọn theo nội dung, không dùng một kiểu cho mọi cảnh)

Video cần giàu hình và **dẫn dắt bằng hình**, không thêm hiệu ứng chỉ để trang trí: **mỗi cảnh `feature` có 2–3 beat** nối nhau theo thứ tự **nêu số → biểu đồ vẽ ra → bằng chứng** (câu trích, ảnh, footage); cả video dùng **ít nhất 5 kiểu biểu đồ khác nhau**, không kiểu nào quá hai lần.

Đổi bố cục giữa các cảnh: luân phiên footage review, biểu đồ, câu trích, thẻ "Hợp nếu / Cân nhắc nếu". Không mở hai cảnh liền nhau bằng cùng một kiểu, không để cảnh trước kết và cảnh sau mở bằng cùng một biểu đồ. Thanh ngang (`share`, `compare`, `rank`, `sample`, `diverge`) không quá một nửa số biểu đồ: khen/chê theo nhóm dùng `diverge` hoặc `compare` hai thanh; một chủ đề trong một nhóm thử `icons`; tổng kết dùng `matrix` hoặc `scorecard`.

Biểu đồ (beat của cảnh `feature`, xem schema):
- `funnel`: từ toàn gian xuống mẫu (tổng đánh giá gian ghi → review đã lấy → có nội dung người mua → đọc kỹ), mỗi tầng có `scope` riêng. Hợp cho cảnh credibility.
- `sample`: mỗi nhóm sao một thanh: cả thanh là số gian có, phần vàng là số đã đọc. Cho thấy mẫu dồn vào 1–3★.
- `icons`: một chủ đề trong một nhóm thành lưới biểu tượng, mỗi review một icon (`flame` cho nóng, `battery` cho pin, `lag` cho giật lag, `like`/`dislike` cho khen/chê, `chat` cho phản hồi), icon sáng dần đúng bằng số review nhắc. Tối đa 60 review.
- `share`: phần trăm lớn (kit tự tính từ `count`/`total`) và mỗi review một chấm.
- `compare`: hai hoặc ba thanh cùng một chủ đề ở các nhóm, mỗi thanh mẫu số riêng.
- `diverge`: chê bên trái, khen bên phải trên một trục, mỗi hàng là một nhóm sao với mẫu số riêng. Hợp cho chủ đề hai phe (ví dụ pin: chê tụt và khen pin).
- `rank`: nhiều chủ đề trong cùng một nhóm, thanh dài trước.
- `matrix`: bản đồ khen/chê: hàng là chủ đề (2–6), cột là nhóm sao, ô tròn to nhỏ theo tỉ lệ. Hợp cho một cảnh tổng kết trước `who`. Lời đọc không cần đọc hết số trong bảng, chỉ nêu ý chính.
- `scorecard`: bảng chấm ✓ / ✕ / ! với số đứng sau mỗi dòng (`stat`, ví dụ "31/36 review 4–5★"). Hợp cho cảnh tóm lại.
- `spec`: tối đa 3 con số lớn.

Bằng chứng:
- `wall`: 2–5 câu trích ngắn nguyên văn của nhiều người cùng nói một ý, có `hot` (từ được tô), `stars`, `meta`, `ref`. Hợp khi muốn cho thấy "nhiều người nói vậy".
- `press`: ảnh review + câu trích. **Dùng `mark`** để khoanh đúng vùng trên ảnh đang nói (`box` là x, y, rộng, cao theo tỉ lệ 0–1 của ảnh; mở xem ảnh để chắc vùng đó có thật; `label` ngắn). `mark.zoom: true` để camera chuyển cận cảnh vào vùng khoanh sau khi vẽ xong.
- `media`: clip review + câu trích. `seen`: ảnh + 1–2 câu trích.
- Câu trích (`quotes` của `media`/`seen`, `clipping`, `wall`): `hot` là 1–3 từ khóa (từ nguyên trong câu) được tô vàng; `hotAt` là cụm lời đọc nói tới ý đó, để từ được tô **đúng lúc đang đọc**. Chỉ ghi `ref` (mã review) khi id có thật trong nghiên cứu; `stars` đúng của review đó.
- Chuyển động máy quay trên ảnh/footage thật: `move` của ảnh/clip là `push` (zoom chậm vào, mặc định), `pull` (zoom ra), `panLeft`/`panRight` (lia chậm), `still`. Đổi kiểu giữa các cảnh liền nhau.
- Ảnh/clip phải **của đúng review** đang nói (xem `reviewId` trong danh sách file); `quote`/`clipping` trích **nguyên văn** từ `quotes` của nghiên cứu (được cắt bớt, nên dưới 80 ký tự), `stars`, `meta` đúng review đó, `ref` là id review, `source` ghi nguồn (ví dụ "Review 1★ · Shopee").

Cảnh `who`: `fit` ("Hợp nếu…") và `reconsider` ("Cân nhắc nếu…", 1–3 ý ngắn).

Hiệu ứng:
- `type` (chữ to đập vào màn hình): một lần cả video, cho câu đắt nhất.
- `enter` của cảnh: dùng đủ các kiểu `cut`, `iris`, `wipe`, `push`, `rise`, không hai cảnh liền nhau cùng kiểu (trừ `cut`). Cảnh có nhiều beat có thể đặt `slide: true` để beat trượt ngang.
- `sticker` của cảnh: một sticker mèo meme ở điểm nhấn của 2–4 cảnh feature (không phải cảnh nào cũng có), chọn trong: 😾 khóc, 🤨 nghi ngờ, 😳 sốc, 😱 hét, 🤯 nổ não, 💀 buồn, 😤 bực, 🥳 vui, 🐶 chó. `at` là cụm lời đọc có điểm nhấn đó. Sticker ở hook do người dùng chọn ở bước Âm thanh, không đặt ở đây.
- SFX (click khi thanh chạy, tiếng dập khi chấm điểm, whoosh khi chuyển cảnh) app tự đặt theo các `at`: không ghi `sfx`.
- `scope`: `sample` cho số trong mẫu, `shop` chỉ cho số toàn gian, `verify` cho số còn CẦN XÁC MINH (nên tránh đưa lên hình).

Nguyên tắc:
- Mỗi cảnh một thông điệp chính; mỗi lúc chỉ một biểu đồ trên màn hình (beat nối nhau, không chồng lên nhau).
- Câu đọc nêu số nào thì biểu đồ của cảnh đó phải đúng số và mẫu số ấy, và ngược lại (trừ `matrix`/`scorecard` là bảng tổng hợp).
- Nội dung hiện **theo từng lớp đúng nhịp lời đọc**: tiêu đề → số đếm lên / thanh vẽ ra (mỗi thanh, dòng, icon, thẻ một `at` riêng) → từ khóa được tô → bằng chứng. **Không để một beat đứng yên quá 4 giây** không có lớp mới; cũng không dồn nhiều lớp trong dưới nửa giây (khó đọc trên điện thoại).
- Mỗi beat cần đủ thời gian đọc trên điện thoại: ít nhất một cụm lời đọc (khoảng 2 giây), biểu đồ và `wall` nên hai cụm. Muốn thêm beat mà không thêm lời thì đặt `at` dạng `[k, khung]` để beat sau vào giữa cụm, nhưng mỗi beat vẫn hiện ít nhất khoảng 2 giây.
- `at` của từng thanh/dòng/icon khớp với cụm lời đọc nêu số đó, để hình chạy đúng lúc nghe.
- Không dùng biểu đồ thay cho bằng chứng: insight nào cũng cần ít nhất một ảnh/clip/trích dẫn thật đúng nguồn.

Chi tiết dựng:
- Chữ trên hình là điều cần nhớ (con số, từ khóa), tối đa 5 từ một dòng, **không chép lại nguyên câu lời đọc**; từ `hot` phải là một từ nguyên trong dòng. Nhãn thanh/hàng dưới 22 ký tự.
- `anatomy`, `spec.product`, `verdict.lineup`: chỉ dùng ảnh tách nền (kind `cutout`) với đúng `size`; không có thì không dùng các phần này.
- Mỗi cảnh `chapter` ngắn (2–4 từ), `tone` xen kẽ `dark`/`light`.
- `id` của video là `{{id}}`, `renderer` là `"kit"`, `assetRoot` là `""`, `music` là `"music/bed.mp3"`.

## Lời đọc (`phrases`)

- **Thời lượng mục tiêu 60–75 giây lời đọc**: giọng đọc khoảng 3,6 âm tiết mỗi giây kể cả chỗ nghỉ, nên tổng `say` của cả video **không quá 250 âm tiết**. Đếm trước khi ghi; dư thì cắt ý phụ, không nói nhanh hơn.
- Mỗi cảnh chia thành cụm, mỗi cụm 6–16 âm tiết, đọc một hơi. Câu ngắn, tự nhiên như đang kể cho bạn nghe, không đọc báo cáo.
- `say` là chữ cho giọng AI: số viết thành chữ ("mười bốn trên sáu mươi hai"); tránh từ tiếng Anh, nếu bắt buộc thì viết theo cách đọc Việt. `show` là phụ đề hiển thị khi khác `say` (số viết bằng số).
- `pause` 0.15–0.6 giây, dài hơn trước ý mới. `tempo` chỉ đặt khi thật cần.
- `voiceFile` là `voice/<id cảnh>.wav`; `voiceSec`, `start`, `end` để 0: bước Giọng sẽ ghi lại.
- Luôn nói mẫu số khi nêu tỉ lệ trong mẫu, và gắn nó với nhóm sao ("mười bốn trên sáu mươi hai review một đến ba sao"). Không suy rộng ("cứ mười người thì…"), không từ tuyệt đối.

## Tự soát (Phase 4)

Ghi xong `buyers.json` thì ghi `{{notesFile}}` (Markdown) gồm:
- `## Thời lượng`: số âm tiết lời đọc và ước tính giây.
- `## Tự soát`: từng mục của checklist G, ghi Đạt hoặc chỗ chưa đạt.
- `## Nguồn số liệu`: mỗi con số trong lời đọc, chữ trên hình hoặc biểu đồ: toàn gian hay trong mẫu, lấy từ đâu (bảng gian hàng, `facts` của insight nào).
- `## Bằng chứng`: mỗi ảnh/clip/trích dẫn dùng review id nào, minh họa ý nào.
- `## Cần xác minh`: các điểm chưa chắc (gồm `verify` của nghiên cứu nếu kịch bản có dùng tới). Không có thì ghi "Không có".
{{feedback}}

Xong thì trả lời một dòng tóm tắt các cảnh và thời lượng ước tính.
