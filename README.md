# TECH AFF

App local để tạo và quản lý video quảng cáo sản phẩm mà không cần mở Claude Code. App điều khiển repo `product-ad-studio` từ bên ngoài: output vẫn nằm trong `products/<id>/`, dữ liệu riêng của app nằm trong `data/`.

## Cài đặt (máy mới)

Mỗi người cài một bản trên Mac của mình và dùng tài khoản Claude của chính mình. App chạy cho một người trên một máy; không mở cho người khác dùng chung qua mạng.

### Cài nhanh

Xin chủ repo quyền đọc hai repo trên GitHub, lấy file `scripts/install.sh` rồi chạy:

```bash
bash ~/Downloads/install.sh
```

Script cài Homebrew, Xcode Command Line Tools, node, ffmpeg, python, gh và Claude Code; đăng nhập GitHub; clone hai repo vào `~/tech-aff`; cài gói và venv; chạy `npm run doctor`; tạo ứng dụng **Affiliate Hub** trong `~/Applications`. Bấm ứng dụng đó để mở app: lần đầu nó mở Terminal chạy server (tắt bằng Ctrl+C) rồi mở trình duyệt; khi app đang chạy thì chỉ mở trình duyệt. Chạy lại script để cập nhật bản mới.

Sau khi cài vẫn cần tự làm: chạy `claude` một lần để đăng nhập, rồi làm mục 6–8 bên dưới nếu cần. Các bước 1–5 là cách cài tay, dùng khi script lỗi.

### 1. Phần mềm cần có

- macOS, nên là chip Apple (M1 trở lên). Máy chip Intel vẫn chạy được nhưng không có bước chép lời footage.
- Homebrew (https://brew.sh), rồi:

```bash
brew install node ffmpeg python
```

```bash
xcode-select --install
```

- Claude Code (https://claude.com/claude-code). Mở Terminal, chạy `claude` một lần để đăng nhập bằng gói **Pro hoặc Max của chính bạn**. App chỉ dùng gói này, không dùng API key, không tốn tiền API.

### 2. Lấy hai repo, đặt cạnh nhau

Xin chủ repo quyền đọc hai repo trên GitHub, rồi:

```bash
mkdir -p ~/tech-aff && cd ~/tech-aff
```

```bash
git clone https://github.com/taitan02/Affiliate-hub.git affiliate-hub
```

```bash
git clone https://github.com/taitan02/short-footage-ads.git product-ad-studio
```

Thư mục studio phải tên là `product-ad-studio`, nằm cạnh `affiliate-hub`.

### 3. Cài studio (dựng video)

```bash
cd ~/tech-aff/product-ad-studio && npm install && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && cp .env.example .env
```

Bước pip tải khá nhiều (torch, model giọng), mất vài phút. Lần đầu sinh giọng VieNeu/Kokoro còn tải thêm model khoảng 600 MB.

Real-ESRGAN (chỉ cần khi bật upscale cho cảnh zoom): làm theo mục `--upscale` trong README của studio.

### 4. Cài app

```bash
cd ~/tech-aff/affiliate-hub && npm install && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && cp .env.example .env
```

`.env` để mặc định là chạy được (`STUDIO_DIR=../product-ad-studio`). Các key Google/YouTube/Tavily chỉ cần cho Drive, Sheet và Radar, xem chú thích trong file.

### 5. Kiểm tra máy

```bash
npm run doctor
```

Mục ✗ là bắt buộc, mỗi dòng có lệnh sửa ngay bên dưới. Mục ! là tuỳ chọn. Hết ✗ thì chạy được.

### 6. Nhạc và giọng mẫu (đưa riêng, không có trong git)

- Nhạc nền: chép bộ nhạc được chia sẻ vào `affiliate-hub/library/music/`, hoặc tự thêm ở trang Nhạc. Không dùng bài Pixabay ghi "Content ID Registered", vì YouTube sẽ chặn Shorts dài hơn 1 phút.
- Giọng tự thu (tuỳ chọn): file `.wav` đặt vào `product-ad-studio/voices/`. Giọng có sẵn (Edge, VieNeu, Kokoro) dùng được ngay.

### 7. Google Drive / Sheet (tuỳ chọn)

Chủ app gửi riêng cho bạn `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET` (đừng đăng công khai), và thêm email Google của bạn vào **Test users** của OAuth app. Không có bước này thì Google báo "access blocked". Sau đó vào Cài đặt trong app để kết nối. Thư mục Drive chung phải được share cho tài khoản của bạn quyền Người chỉnh sửa.

### 8. Extension Chrome (tuỳ chọn)

Dùng để tìm nhạc Pixabay, lấy ảnh mô tả Shopee và quét voz. Mở `chrome://extensions`, bật Developer mode, bấm Load unpacked, chọn thư mục `affiliate-hub/extension`.

## Chạy

```bash
cd ~/tech-aff/affiliate-hub && npm start
```

Mở http://127.0.0.1:4100. Tắt bằng Ctrl+C. Khi phát triển dùng `npm run dev` (giao diện ở cổng 4101).

### Cập nhật bản mới

```bash
cd ~/tech-aff/product-ad-studio && git pull && npm install && .venv/bin/pip install -r requirements.txt
```

```bash
cd ~/tech-aff/affiliate-hub && git pull && npm install && npm start
```

Dữ liệu (`data/`, `products/`) không bị đụng khi cập nhật.

### Giấy phép

Remotion (dựng video) miễn phí cho cá nhân và công ty tối đa 3 người. Nhóm lớn hơn dùng thương mại thì cần mua Company License ở remotion.pro.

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

App tìm bài và bình luận đang có nhu cầu từ các từ khoá bạn nhập, soạn sẵn trả lời. Bạn tự đọc, sửa và tự đăng; app không bao giờ tự comment.

1. Ở tab Radar, thêm từ khoá bắt đầu bằng loại sản phẩm và viết như người đang hỏi ("pin dự phòng nào tốt", "củ sạc nào sạc được laptop"). Từ khoá trần như "quạt mini" trên Facebook gần như chỉ ra bài bán hàng.
2. Ở khung Nguồn quét, bật các nguồn muốn dùng. Nguồn chưa sẵn sàng thì công tắc mờ, dòng trạng thái ghi rõ còn thiếu gì.
3. Ở trang sản phẩm, thêm nơi đăng "Comment trả lời" và dán link có Sub_id. Radar dùng link này khi copy trả lời.
4. Bấm Quét. Trong hàng đợi: sửa bản nháp, bấm Copy và mở bài, dán và đăng, rồi bấm Đã trả lời.

Nguồn nào lỗi thì chỉ dòng đó báo lỗi, các nguồn khác vẫn chạy.

| Nguồn | Cần gì | Giới hạn |
|---|---|---|
| Tinhte | Không cần gì | Đọc RSS 3 box (Smartphone, Điện tử tiêu dùng, Máy tính), tối đa 8 thread có bình luận mới mỗi lần, 3 giây mỗi request |
| YouTube | `YOUTUBE_API_KEY` (Google Cloud, miễn phí) | 100 lượt tìm mỗi ngày, hồi lúc 14–15 giờ chiều |
| Web qua Tavily | `TAVILY_API_KEY` (tavily.com, miễn phí) | 1000 credit mỗi tháng, 1 credit mỗi từ khoá |
| Facebook | Đăng nhập trong app | 3 lần quét mỗi ngày, 5 từ khoá mỗi lần |
| Threads | Đăng nhập trong app (tài khoản Instagram) | 4 lần quét mỗi ngày, 5 từ khoá mỗi lần |

### Facebook và Threads

Bấm Đăng nhập: app mở một cửa sổ Chrome ở trang đăng nhập thật. Bạn đăng nhập trong đó, kể cả mã 2FA; app thấy đăng nhập xong thì tự đóng cửa sổ. Mật khẩu không đi qua app. App chỉ giữ phiên đăng nhập trong `data/browser/<nền tảng>` (chỉ user của bạn đọc được), Đăng xuất xoá hẳn thư mục này. Hai nguồn này mặc định tắt.

App dùng ô tìm kiếm của chính nền tảng (bài viết mới nhất), không cần bạn chỉ group hay link. Bài trong group kín bạn chưa tham gia thì không thấy; app không tự xin vào group. Khi quét, cửa sổ Chrome tự mở, tìm, cuộn rồi đóng.

Rủi ro: tự động đọc bằng tài khoản là trái điều khoản của Meta, và Meta nhận ra được trình duyệt tự động. Để giảm rủi ro, app chỉ đọc, giới hạn số lần quét, nghỉ 15–30 giây giữa hai lần tìm, và dừng ngay khi:

- bị yêu cầu xác minh: dòng nguồn báo "Bị yêu cầu xác minh". Xác minh trên điện thoại, nghỉ 2–3 ngày rồi mới đăng nhập lại.
- bị báo tạm chặn hoặc thao tác quá nhanh: app tự nghỉ nguồn đó 3 ngày (Facebook) hoặc 2 ngày (Threads). Đừng thử sớm hơn, mỗi lần bị chặn tiếp thời gian khoá dài hơn.
- phiên hết hạn: đăng nhập lại.

Quét trên mạng quen, không bật VPN. Comment cùng một link ở nhiều nơi là lý do bị khoá phổ biến nhất, nên giữ giới hạn trả lời mỗi ngày ở hàng đợi.

Không cào được: voz.vn (Cloudflare chặn crawler, Tavily vẫn tìm được qua chỉ mục của họ) và TikTok (phải vượt chống bot).

## Quota

App gọi `claude -p` bằng gói đang đăng nhập và luôn bỏ `ANTHROPIC_API_KEY`, nên không phát sinh tiền API. Quota dùng chung với Claude Code và claude.ai. Chỉ bước phân tích và yêu cầu sửa tốn quota. Hết quota giữa chừng thì bấm Chạy lại, app tiếp tục phiên cũ.
