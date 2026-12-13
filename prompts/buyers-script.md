Bạn viết kịch bản cho video dọc 9:16 series Buyers ("Người mua đánh giá") của Tech Tiện về **{{name}}**, dựng bằng bộ khung "kit" của studio. Người dùng thao tác qua một app: không hỏi lại. Chỉ được ghi hai file: `{{specFile}}` và `{{notesFile}}`.

{{rules}}

Đọc trước:
- `src/BuyersAd/kit/schema.ts`: hình dạng chính xác của `buyers.json` (các loại cảnh `hook`, `brand`, `product`, `anatomy`, `score`, `feature`, `tips`, `who`, `verdict` và các `layout` của beat). JSON phải đúng schema này.
- `{{researchFile}}`: nghiên cứu đã được người dùng duyệt (insight có mẫu số, `why`, câu trích nguyên văn, `who`, `value`, `sample`, `verify`). Số liệu chỉ được lấy từ đây và từ bảng shop bên dưới.
- `{{assetsFile}}`: ảnh, clip, ảnh tách nền có trong `public/` (đường dẫn, kích thước, review gốc). Chỉ được trỏ tới những file này.

Không đọc thêm file code nào khác. Được mở xem ảnh shop (`img/shop-…`, `img/variant-…`) để chọn ảnh cho cảnh `product`, và khung hình clip review (`frames/…`) để đặt đứng hình, khoanh vùng.

## Sản phẩm

{{product}}

## Khung hình clip review

Mở xem trước khi đặt `freeze` hay `mark` trên clip; giây trong tên file là thời điểm trong clip gốc.

{{frames}}

## Hướng mở đã chọn

{{hook}}

## Shop (số liệu toàn shop, ghi vào `shops` đúng như sau)

{{shops}}

## Mẫu đã đọc (số liệu trong mẫu)

{{sample}}

**Một bộ dữ liệu duy nhất cho cả video**: mọi mẫu số, tỉ lệ, lời đọc và graphic lấy từ bảng trên và `facts` của nghiên cứu hiện tại. Nếu số ở bản kịch bản cũ, ghi chú hay nghiên cứu khác bảng này thì dùng bảng này và sửa hết theo; không tự suy đoán vì sao số thay đổi (nếu thấy lệch, ghi vào phần Cần xác minh của ghi chú).

Có hai loại số, không được lẫn:
- **Toàn shop**: tổng đánh giá, điểm, phân bổ sao (bảng trên). Chỉ những số này mới nói về cơ cấu đánh giá của shop.
- **Trong mẫu đã đọc**: mọi số về chủ đề (nóng, pin, thiết kế…). Lấy từ `facts` của từng insight trong nghiên cứu (`facts.low` trên review 1–3★ đọc sâu, `facts.high` trên review 4–5★ đã đọc). Luôn kèm mẫu số và nhóm sao, nói "trong mẫu" hoặc "trong số review mình đọc", không bao giờ nói như tỉ lệ của mọi người mua.

## Cấu trúc (mục D của quy chuẩn, dựng bằng các loại cảnh của kit)

**Giọng của video theo toàn shop, không theo mẫu.** {{tone}} Mẫu đã đọc cố ý dồn vào 1–3★ nên nghe tiêu cực hơn thực tế: sản phẩm phần lớn được 4–5★ thì video phải nghe như vậy, điểm mạnh đi trước, điểm cần biết sau, mở bằng "tuy nhiên".

Thứ tự cảnh:

1. `hook`: câu mở theo hướng đã chọn, trên clip review thật (`clip/r-…`; không có thì `clip/product-1.mp4`). Phần lớn đánh giá là 4–5★ mà hướng đã chọn là một lời chê thì giữ ý đó nhưng đặt sau điểm mạnh (kiểu "Hơn … người chấm năm sao cho …, nhưng có một điều nên biết"), không nói lời chê như ý kiến chung.
2. `product` (3–5 giây, 2 cụm) để người xem biết đang nói về sản phẩm gì. **Lời đọc phải có loại sản phẩm, thương hiệu và tên máy** (ví dụ "tai nghe chống ồn Anker sao cờ R sáu mươi i"), rồi 2–3 tính năng nổi bật lấy đúng từ tên/thông tin shop (chống ồn bao nhiêu dB, pin, chuẩn âm thanh, kết nối…), nói rõ "sốp ghi". Thương hiệu chỉ nói điều có nguồn (ví dụ bán ở sốp chính hãng), không tự khen thương hiệu, không nói như đã kiểm chứng. Hình:
   - `photos`: 1–4 ảnh shop, ảnh đầu nên có đủ các màu nếu có; mở xem từng ảnh trước khi chọn. **Không dùng ảnh có giá, % giảm, voucher, "giảm đến…", quà tặng hay ngày sale** (quy chuẩn cấm nêu giá và ưu đãi); ảnh nhiều chữ tiếng Anh thì chỉ dùng khi phần chữ không lấn sản phẩm. Ảnh vuông dùng `fit: "contain"`; ảnh có sản phẩm nhỏ ở giữa có thể `cover` với `position`.
   - `title`: thương hiệu và tên máy. `facts`: 2–3 nhãn ngắn (dưới 20 ký tự) là các tính năng nổi bật đúng chữ shop ghi, kit gắn nhãn "SHOP GHI".
   - `colors`: các màu đang bán theo danh sách ở trên (mã `swatch` gần đúng màu thật trong ảnh, nhãn tiếng Việt như "Đen", "Trắng", "Xanh", "Vàng"). Nếu nguồn màu ghi CẦN XÁC MINH thì vẫn dùng, ghi vào phần Cần xác minh của ghi chú.
   - `source` ví dụ "Ảnh shop · Xiaomi Official Store".
3. `score`: phân bổ sao thật của shop; chọn `chart` là `donut` hoặc `stack` (thanh 100%) thay cho các thanh theo sao khi muốn khác bản trước. Lời đọc nêu phần tích cực trước (bao nhiêu đánh giá năm sao, điểm), không mở bằng số 1–3★.
4. `brand` giới thiệu kênh và series, 2–3 cụm, kiểu: "Mình là Téc Tiện, đây là series Người mua đánh giá: mình đọc và phân tích đánh giá giúp bạn, để bạn khỏi phải đọc." (`show` ghi "Tech Tiện").
5. **Nhìn chung**: một cảnh `feature` ngay sau `brand`, dẫn bằng hình từ toàn shop xuống mẫu: mở bằng `funnel` (tổng đánh giá shop ghi → đã lấy → có nội dung → đọc sâu, tầng đầu `scope: "shop"`, các tầng sau `sample`, số đúng bảng "Mẫu đã đọc"), nói rõ đã đọc bao nhiêu review và mẫu dồn vào 1–3★; rồi một beat tổng quan (`diverge`, `rank` hoặc `scorecard`) với nhận định chung theo toàn shop và 2–3 điểm mạnh được khen nhiều nhất trong mẫu, kết bằng "tuy nhiên có … điều nên biết". Ví dụ lời: "Nhìn chung, đây là tai nghe được phần lớn người mua đánh giá tốt: chống ồn, pin, đeo êm. Tuy nhiên có hai điều nên biết."
6. **Điểm mạnh**: 1–2 cảnh `feature` cho điểm được khen nhiều nhất (có số đếm, mẫu số, bằng chứng). Lưu ý đi kèm điểm mạnh (ví dụ gió to vẫn lọt tiếng) nói ngắn trong cùng cảnh.
7. **Tuy nhiên**: 1–3 cảnh `feature` cho điểm cần biết, cảnh đầu mở bằng "tuy nhiên", mỗi cảnh kèm lời khuyên cụ thể (ví dụ nhận hàng thử ngay cả hai bên tai). Không gộp lỗi shop vào lỗi sản phẩm; lỗi shop nếu đáng nói thì một câu riêng, nói rõ là lỗi của sốp.
   Mọi cảnh `feature` (5–7): **mỗi cảnh một thông điệp chính**, gồm chuyện gì xảy ra, bao nhiêu review (có mẫu số), và vì sao người mua nên quan tâm. Tổng cộng 3–5 insight.
8. Verdict: cảnh `who` (ai nên mua, ai nên cân nhắc, đáng tiền trong điều kiện nào nếu `value` đủ dữ liệu), kèm một câu nhận định riêng của Tech Tiện dựa trên bằng chứng.
9. CTA: cảnh `verdict` cuối, câu hỏi hai lựa chọn gần với nhu cầu người mua (ví dụ dùng để làm gì, ưu tiên điều gì), mời bình luận hoặc xem giá hiện tại ở giỏ hàng. Không nêu giá, không khẳng định có ưu đãi.

## Biểu đồ, bằng chứng và hiệu ứng (chọn theo nội dung, không dùng một kiểu cho mọi cảnh)

Video cần giàu hình và **dẫn dắt bằng hình**, không thêm hiệu ứng chỉ để trang trí: **mỗi cảnh `feature` có 2–3 beat** nối nhau theo thứ tự **nêu số → biểu đồ vẽ ra → bằng chứng** (câu trích, ảnh, footage); cả video dùng **ít nhất 5 kiểu biểu đồ khác nhau**, không kiểu nào quá hai lần.

Đổi bố cục giữa các cảnh: luân phiên footage review, biểu đồ, câu trích, thẻ "Hợp nếu / Cân nhắc nếu". Không mở hai cảnh liền nhau bằng cùng một kiểu, không để cảnh trước kết và cảnh sau mở bằng cùng một biểu đồ. Thanh ngang (`share`, `compare`, `rank`, `sample`, `diverge`) không quá một nửa số biểu đồ: khen/chê theo nhóm dùng `diverge` hoặc `compare` hai thanh; một chủ đề trong một nhóm thử `icons`; tổng kết dùng `matrix` hoặc `scorecard`.

Biểu đồ (beat của cảnh `feature`, xem schema):
- `funnel`: từ toàn shop xuống mẫu (tổng đánh giá shop ghi → review đã lấy → có nội dung người mua → đọc kỹ), mỗi tầng có `scope` riêng. Hợp cho cảnh credibility.
- `sample`: mỗi nhóm sao một thanh: cả thanh là số shop có, phần vàng là số đã đọc. Cho thấy mẫu dồn vào 1–3★.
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
- `media`: clip review + câu trích. `seen`: ảnh + 1–2 câu trích. Hiệu ứng trên clip (chỉ để chỉ vào bằng chứng, không làm sai điều người mua quay):
  - `clip.ramp`: tua nhanh đoạn thừa (mở hộp, lấy máy ra, `rate` 2–3) rồi chậm lại ở khoảnh khắc quan trọng (`rate` 0.5–1), mỗi bước một `at`. Thời điểm trong clip gốc = tổng (thời gian mỗi đoạn × `rate`), tính để đoạn quan trọng rơi đúng lúc lời đọc nói tới.
  - `clip.freeze`: đứng hình 1–1.5 giây đúng khoảnh khắc chứng minh lỗi hoặc điểm khen (`label` ngắn dưới 16 ký tự, ví dụ "Bên phải tắt"), có tiếng màn trập.
  - `clip.mark`: khoanh vùng trên clip (`box` theo tỉ lệ 0–1 của **khung hình gốc**, xem khung hình ở trên), `zoom` cận vào. Luôn đi cùng `freeze` cùng lúc (`mark.at` bằng hoặc ngay sau `freeze.at`) để vật đứng yên trong vùng khoanh.
  - `clip.shakeAt`: rung nhẹ đúng cụm lời đọc nêu lỗi; tối đa hai lần cả video.
  - `enter` của beat `media`: `flash` (chớp trắng) hoặc `whip` (lia nhanh) khi chuyển sang clip; không dùng cho hai clip liền nhau.
  - `style: "review"`: clip nằm trong khung review, câu trích đầu tiên (sao, `meta`, `ref`) làm đầu khung và hiện bên cạnh clip. Hợp với clip dọc, chất lượng thấp, hoặc khi muốn nhấn "đây là người mua thật".
  - Cả video: ít nhất một clip có `freeze` hoặc `mark`; đổi kiểu giữa các clip, không clip nào chồng quá ba hiệu ứng.
- `split`: chia đôi màn hình hai clip cho chủ đề hai phe (bên trái thường là khen `tone: "good"`, bên phải chê `tone: "bad"`), mỗi bên `label` ngắn ("KHEN", "CHÊ", "ĐEO ÊM", "ĐAU TAI"), `stars` của review đó, `quote` ngắn dưới 40 ký tự, bên thứ hai vào ở cụm lời đọc nói tới phe đó. Chỉ dùng khi có clip thật của cả hai phe.
- Câu trích (`quotes` của `media`/`seen`, `clipping`, `wall`): `hot` là 1–3 từ khóa (từ nguyên trong câu) được tô vàng; `hotAt` là cụm lời đọc nói tới ý đó, để từ được tô **đúng lúc đang đọc**. Chỉ ghi `ref` (mã review) khi id có thật trong nghiên cứu; `stars` đúng của review đó.
- Chuyển động máy quay trên ảnh/footage thật: `move` của ảnh/clip là `push` (zoom chậm vào, mặc định), `pull` (zoom ra), `panLeft`/`panRight` (lia chậm), `still`. Đổi kiểu giữa các cảnh liền nhau.
- Ảnh/clip phải **của đúng review** đang nói (xem `reviewId` trong danh sách file); `quote`/`clipping` trích **nguyên văn** từ `quotes` của nghiên cứu (được cắt bớt, nên dưới 80 ký tự), `stars`, `meta` đúng review đó, `ref` là id review, `source` ghi nguồn (ví dụ "Review 1★ · Shopee").

Cảnh `who`: `fit` ("Hợp nếu…") và `reconsider` ("Cân nhắc nếu…", 1–3 ý ngắn).

Hiệu ứng:
- `type` (chữ to đập vào màn hình): một lần cả video, cho câu đắt nhất.
- `enter` của cảnh: dùng đủ các kiểu `cut`, `iris`, `wipe`, `push`, `rise`, không hai cảnh liền nhau cùng kiểu (trừ `cut`). Cảnh có nhiều beat có thể đặt `slide: true` để beat trượt ngang.
- `sticker` của cảnh: một sticker mèo meme ở điểm nhấn của 2–4 cảnh feature (không phải cảnh nào cũng có), chọn trong: 😾 khóc, 🤨 nghi ngờ, 😳 sốc, 😱 hét, 🤯 nổ não, 💀 buồn, 😤 bực, 🥳 vui, 🐶 chó. `at` là cụm lời đọc có điểm nhấn đó. Sticker ở hook do người dùng chọn ở bước Âm thanh, không đặt ở đây.
- SFX (click khi thanh chạy, tiếng dập khi chấm điểm, whoosh khi chuyển cảnh) app tự đặt theo các `at`: không ghi `sfx`.
- `scope`: `sample` cho số trong mẫu, `shop` chỉ cho số toàn shop, `verify` cho số còn CẦN XÁC MINH (nên tránh đưa lên hình).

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
- Gọi nơi bán là "sốp" trong `say` (ví dụ "sốp ghi pin năm mươi giờ"), "shop" trong `show` và chữ trên hình; không dùng chữ "gian".
- `say` là chữ cho giọng AI: số viết thành chữ ("mười bốn trên sáu mươi hai"); tránh từ tiếng Anh, nếu bắt buộc thì viết theo cách đọc Việt. `show` là phụ đề hiển thị khi khác `say` (số viết bằng số).
- `pause` 0.15–0.6 giây, dài hơn trước ý mới. `tempo` chỉ đặt khi thật cần.
- `voiceFile` là `voice/<id cảnh>.wav`; `voiceSec`, `start`, `end` để 0: bước Giọng sẽ ghi lại.
- Luôn nói mẫu số khi nêu tỉ lệ trong mẫu, và gắn nó với nhóm sao ("mười bốn trên sáu mươi hai review một đến ba sao"). Không suy rộng ("cứ mười người thì…"), không từ tuyệt đối.

## Tự soát (Phase 4)

Ghi xong `buyers.json` thì ghi `{{notesFile}}` (Markdown) gồm:
- `## Thời lượng`: số âm tiết lời đọc và ước tính giây.
- `## Tự soát`: từng mục của checklist G, ghi Đạt hoặc chỗ chưa đạt.
- `## Nguồn số liệu`: mỗi con số trong lời đọc, chữ trên hình hoặc biểu đồ: toàn shop hay trong mẫu, lấy từ đâu (bảng shop, `facts` của insight nào).
- `## Bằng chứng`: mỗi ảnh/clip/trích dẫn dùng review id nào, minh họa ý nào.
- `## Cần xác minh`: các điểm chưa chắc (gồm `verify` của nghiên cứu nếu kịch bản có dùng tới). Không có thì ghi "Không có".
{{feedback}}

Xong thì trả lời một dòng tóm tắt các cảnh và thời lượng ước tính.
