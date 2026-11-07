# Affiliate Hub

App local để tạo và quản lý video quảng cáo sản phẩm mà không cần mở Claude Code. App điều khiển repo `product-ad-studio` từ bên ngoài: output vẫn nằm trong `products/<id>/`, dữ liệu riêng của app nằm trong `data/`.

## Cài đặt

Cần Node.js 20+, ffmpeg, Claude Code đã đăng nhập và `product-ad-studio` đã cài xong.

```bash
npm install
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env
```

Sửa `STUDIO_DIR` trong `.env` nếu cần. `mlx-whisper` dùng để chép lời footage; thiếu thì app bỏ qua bước này.

## Chạy

```bash
npm start
```

Mở http://127.0.0.1:4100. Khi phát triển dùng `npm run dev` (giao diện ở cổng 4101).

## Luồng tạo video

1. Tạo video: chọn thư mục input, nhập thông tin, bấm Phân tích.
2. Chọn hook, cảnh mở đầu, giọng, nhạc trên một trang, sửa lời nếu cần, bấm Submit.
3. App chạy tới khi có giọng và kiểm tra độ dài clip rồi dừng ở Chờ duyệt.
4. Mở Studio để xem, gửi yêu cầu sửa nếu cần, rồi tự bấm Render.

## Link và đơn hàng

1. Ở trang sản phẩm, bấm Thêm nơi đăng. App tạo một Sub_id riêng cho video và nền tảng đó.
2. Copy Sub_id, tạo link có Sub_id trên Shopee Affiliate, dán link về app.
3. Đăng xong thì dán link bài và tick Đã đăng.
4. Định kỳ xuất báo cáo CSV từ Shopee Affiliate rồi nhập ở tab Link. Lần đầu cần ghép cột, app nhớ cho các lần sau. Nhập lại file mới sẽ cập nhật trạng thái đơn, không tạo trùng.

## Radar

App tìm câu hỏi có nhu cầu thật và soạn sẵn trả lời, bạn tự đọc, sửa và tự đăng. App không bao giờ tự comment.

1. Tạo API key YouTube Data v3 miễn phí trên Google Cloud, thêm `YOUTUBE_API_KEY=...` vào `.env`, khởi động lại app.
2. Ở trang sản phẩm, thêm nơi đăng "Comment trả lời" và dán link có Sub_id. Radar dùng link này khi copy trả lời.
3. Ở tab Radar, thêm từ khoá rồi bấm Quét. Facebook và forum thì dán nội dung bài vào ô thủ công.
4. Trong hàng đợi: sửa bản nháp, bấm Copy và mở bài, dán và đăng, rồi bấm Đã trả lời.

Tìm thêm trên forum: tạo key miễn phí ở tavily.com (1000 credit mỗi tháng, không cần thẻ), thêm `TAVILY_API_KEY=...` vào `.env`. Mỗi từ khoá tốn 1 credit mỗi lần quét, chỉ tìm bài trong 1 tháng gần nhất trên các trang ghi ở ô "Trang web Tavily tìm trong đó" (mặc định voz.vn, tinhte.vn, webtretho.com). Trang bán hàng, báo, review bị chấm dưới 60 nên không vào hàng đợi. Facebook, TikTok, Threads không tìm được theo cách này, vẫn dán thủ công.

Quét lấy tối đa 10 video mỗi từ khoá trong 90 ngày gần nhất, đọc bình luận của 5 video nhiều bình luận nhất. YouTube cho 100 lượt search mỗi ngày; app cảnh báo từ lượt 80 và khi chạm giới hạn, phần đã quét vẫn được chấm điểm. Chấm điểm dùng Claude Haiku để tiết kiệm quota.

## Quota

App gọi `claude -p` bằng gói đang đăng nhập và luôn bỏ `ANTHROPIC_API_KEY`, nên không phát sinh tiền API. Quota dùng chung với Claude Code và claude.ai. Chỉ bước phân tích và yêu cầu sửa tốn quota. Hết quota giữa chừng thì bấm Chạy lại, app tiếp tục phiên cũ.
