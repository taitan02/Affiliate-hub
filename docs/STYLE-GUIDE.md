# Affiliate Hub — Design System & UI Style Guide

## 1. Design Direction

### 1.1. Visual Identity

**Style: Modern Vibrant SaaS × Premium Dashboard × Motion-rich UX.**

Affiliate Hub cần mang cảm giác của một sản phẩm SaaS hiện đại, cao cấp, có màu sắc và cá tính riêng.

Tham khảo tinh thần thiết kế:
- Linear: bố cục, typography, tính nhất quán và khả năng làm việc lâu dài.
- Stripe Dashboard: phân cấp thông tin, dashboard data visualization và độ hoàn thiện.
- Vercel: typography, spacing, interaction và sự tinh gọn.
- Raycast: màu sắc, trạng thái, micro-interaction và cảm giác nhanh nhạy.

Không sao chép nguyên mẫu của bất kỳ sản phẩm nào.

### 1.2. Nguyên tắc thiết kế

1. **Vibrant, not noisy:** sử dụng nhiều màu sắc có hệ thống. Màu sắc tạo cá tính nhưng không gây nhiễu.
2. **Premium, not plain:** không sử dụng giao diện trắng/xám đơn điệu với các card viền mờ.
3. **Motion with purpose:** animation phải cung cấp phản hồi, hướng dẫn sự chú ý hoặc thể hiện trạng thái.
4. **Clear hierarchy:** tiêu đề, nội dung, metadata và số liệu phải có cấp bậc rõ ràng.
5. **Dense but comfortable:** tối ưu diện tích hiển thị cho công cụ làm việc hàng ngày.
6. **Consistent:** cùng một hành động, trạng thái hoặc component phải có cách thể hiện nhất quán trên toàn ứng dụng.

### 1.3. Color strategy

Sử dụng hệ thống màu đa sắc có kiểm soát:

| Màu | Vai trò |
|---|---|
| Indigo / Violet | Primary brand, CTA, active navigation |
| Blue / Cyan | Information, processing, data |
| Emerald / Green | Success, completed, revenue |
| Amber / Orange | Warning, pending, attention |
| Rose / Red | Error, destructive action |
| Pink / Fuchsia | Creative, AI, video-related highlights |
| Neutral / Slate | Background, text, borders |

Không sử dụng tất cả màu trên cùng một component. Mỗi khu vực chỉ nên có một màu chủ đạo và tối đa 1–2 màu hỗ trợ.

### 1.4. Application layout

Desktop-first application.

```text
┌──────────────────────────────────────────────────────────────┐
│ LOGO    Affiliate Hub           Activity       Theme   Status│
├──────────────┬───────────────────────────────────────────────┤
│              │                                               │
│  OVERVIEW    │  Page title                    Primary action │
│              │  Description                                  │
│  ◈ Video     │                                               │
│  ◎ Radar     │  Dashboard content                            │
│  ⇄ Link      │                                               │
│  ♫ Nhạc      │                                               │
│              │                                               │
│              │                                               │
│              │                                               │
│              │                                               │
│  ──────────  │                                               │
│  System      │                                               │
│  Preferences │                                               │
└──────────────┴───────────────────────────────────────────────┘
```

- Sidebar: 224px.
- Sidebar collapsed: 68px (nếu triển khai).
- Header: 64px.
- Main content: flexible, maximum width 1440px.
- Main padding: 32px.
- Minimum supported viewport: 1024px.
- Sidebar luôn hiển thị trên desktop.
- Không sử dụng top navigation làm điều hướng chính.

---

## 2. Design Tokens

### 2.1. Tailwind CSS v4

Sử dụng CSS-first configuration. Không sử dụng `tailwind.config.js` để định nghĩa lại design tokens.

Font: Be Vietnam Pro.

```css
@import url('https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&family=DM+Mono:wght@400;500&display=swap');

@import "tailwindcss";

@theme {
  /* Typography */
  --font-sans: "Be Vietnam Pro", sans-serif;
  --font-mono: "DM Mono", monospace;

  /* Primary */
  --color-brand-50: #EEF2FF;
  --color-brand-100: #E0E7FF;
  --color-brand-200: #C7D2FE;
  --color-brand-300: #A5B4FC;
  --color-brand-400: #818CF8;
  --color-brand-500: #6366F1;
  --color-brand-600: #4F46E5;
  --color-brand-700: #4338CA;
  --color-brand-800: #3730A3;
  --color-brand-900: #312E81;

  /* Violet */
  --color-violet-50: #F5F3FF;
  --color-violet-100: #EDE9FE;
  --color-violet-500: #8B5CF6;
  --color-violet-600: #7C3AED;

  /* Cyan */
  --color-cyan-50: #ECFEFF;
  --color-cyan-100: #CFFAFE;
  --color-cyan-500: #06B6D4;
  --color-cyan-600: #0891B2;

  /* Success */
  --color-success-50: #ECFDF5;
  --color-success-100: #D1FAE5;
  --color-success-500: #10B981;
  --color-success-700: #047857;

  /* Warning */
  --color-warning-50: #FFFBEB;
  --color-warning-100: #FEF3C7;
  --color-warning-500: #F59E0B;
  --color-warning-700: #B45309;

  /* Danger */
  --color-danger-50: #FFF1F2;
  --color-danger-100: #FFE4E6;
  --color-danger-500: #F43F5E;
  --color-danger-700: #BE123C;

  /* Info */
  --color-info-50: #EFF6FF;
  --color-info-100: #DBEAFE;
  --color-info-500: #3B82F6;
  --color-info-700: #1D4ED8;

  /* Pink */
  --color-pink-50: #FDF2F8;
  --color-pink-100: #FCE7F3;
  --color-pink-500: #EC4899;

  /* Neutral */
  --color-surface: #FFFFFF;
  --color-surface-secondary: #F8FAFC;
  --color-surface-tertiary: #F1F5F9;
  --color-background: #F5F7FC;
  --color-border: #E2E8F0;
  --color-border-strong: #CBD5E1;

  --color-text-primary: #172033;
  --color-text-secondary: #475569;
  --color-text-muted: #64748B;
  --color-text-inverse: #FFFFFF;

  /* Radius */
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 14px;
  --radius-xl: 18px;
  --radius-2xl: 24px;
  --radius-full: 9999px;

  /* Shadows */
  --shadow-card: 0 2px 8px rgb(15 23 42 / 0.04);
  --shadow-card-hover: 0 8px 24px rgb(15 23 42 / 0.08);
  --shadow-dropdown: 0 12px 32px rgb(15 23 42 / 0.14);
  --shadow-modal: 0 24px 64px rgb(15 23 42 / 0.2);

  /* Motion */
  --animate-fade-in: fade-in 200ms ease-out;
  --animate-slide-up: slide-up 250ms ease-out;
  --animate-pulse-soft: pulse-soft 2s ease-in-out infinite;
}

:root {
  color-scheme: light;

  --app-background: #F5F7FC;
  --sidebar-background: #FFFFFF;
  --surface-primary: #FFFFFF;
  --surface-secondary: #F8FAFC;
  --surface-elevated: #FFFFFF;

  --text-primary: #172033;
  --text-secondary: #475569;
  --text-muted: #64748B;

  --border-default: #E2E8F0;
  --border-subtle: #F1F5F9;

  --sidebar-active: #EEF2FF;
  --sidebar-active-text: #4338CA;

  --overlay: rgb(15 23 42 / 0.45);
}

.dark {
  color-scheme: dark;

  --app-background: #0B1020;
  --sidebar-background: #101729;
  --surface-primary: #151E32;
  --surface-secondary: #1A263C;
  --surface-elevated: #202D45;

  --text-primary: #F1F5F9;
  --text-secondary: #CBD5E1;
  --text-muted: #94A3B8;

  --border-default: #2A3850;
  --border-subtle: #202D43;

  --sidebar-active: #25254B;
  --sidebar-active-text: #A5B4FC;

  --overlay: rgb(0 0 0 / 0.65);
}
```

Lưu ý:
- `prefers-color-scheme` phải được sử dụng để tự động chọn theme theo hệ điều hành.
- Có thể cho phép người dùng chuyển theme thủ công.
- Các semantic CSS variables phải được sử dụng thay vì hardcode màu trong component.
- Kiểm tra WCAG AA cho text và interactive controls ở cả hai theme.
- Với dark mode, không sử dụng màu nền đen tuyệt đối. Ưu tiên navy/deep slate để tạo chiều sâu.

### 2.2. Typography scale

| Token | Size | Line height | Weight | Sử dụng |
|---|---:|---:|---:|---|
| Display | 32px | 40px | 800 | Dashboard highlight |
| H1 | 26px | 34px | 700 | Page title |
| H2 | 20px | 28px | 700 | Section title |
| H3 | 16px | 24px | 600 | Card title |
| Body | 14px | 22px | 400 | Nội dung |
| Body medium | 14px | 22px | 500 | Nội dung nhấn |
| Small | 12px | 18px | 400 | Metadata |
| Caption | 11px | 16px | 500 | Label phụ |
| Metric | 28px | 36px | 700 | Số liệu dashboard |

Không sử dụng 14px cho tất cả các loại chữ.

### 2.3. Spacing scale

Sử dụng hệ thống 4px.

| Token | Size |
|---|---:|
| 1 | 4px |
| 2 | 8px |
| 3 | 12px |
| 4 | 16px |
| 5 | 20px |
| 6 | 24px |
| 8 | 32px |
| 10 | 40px |
| 12 | 48px |
| 16 | 64px |

Quy tắc:
- Khoảng cách giữa label và input: 6px.
- Giữa các field: 16px.
- Giữa các section: 24–32px.
- Card padding: 20–24px.
- Page padding: 32px.

---

## 3. Font & Icon

### Font

**Be Vietnam Pro**
- Font chính.
- Hỗ trợ tiếng Việt.
- Sử dụng weight 400, 500, 600, 700, 800.

**DM Mono**
- Log.
- Sub_id.
- ID sản phẩm.
- Technical metadata.

### Icon

Sử dụng `lucide-react`.

Kích thước:
- Sidebar: 19px.
- Button: 16px.
- Input: 16px.
- Section: 18px.
- Empty state: 36–44px.

Icon cần có stroke-width 1.8–2.

Mapping:

| Khu vực | Icon |
|---|---|
| Video | Clapperboard |
| Radar | Radar |
| Link | ChartNoAxesCombined |
| Nhạc | Music2 |
| Tạo video | Plus |
| Sản phẩm | Package |
| Settings | Settings2 |
| Processing | LoaderCircle |
| Success | CircleCheck |
| Warning | TriangleAlert |
| Error | CircleX |
| Copy | Copy |
| Render | Play |
| Upload | Upload |
| Search | Search |

Platform icons:
- TikTok: icon thương hiệu nếu có.
- Shopee: icon thương hiệu nếu có.
- Facebook: Facebook.
- YouTube: Youtube.
- Threads: icon thương hiệu hoặc icon phù hợp.

Không dùng emoji thay thế icon trong giao diện chính.

---

## 4. Motion & Animation System

Đây là một phần quan trọng của nhận diện sản phẩm.

Animation phải tạo cảm giác ứng dụng sống động, phản hồi nhanh và được đầu tư. Không animation chỉ để trang trí.

### 4.1. Motion tokens

| Token | Duration | Easing | Sử dụng |
|---|---:|---|---|
| Instant | 100ms | ease-out | Hover, color |
| Fast | 150ms | ease-out | Button, icon |
| Normal | 220ms | ease-in-out | Card, dropdown |
| Medium | 300ms | cubic-bezier(.2,.8,.2,1) | Modal, panel |
| Slow | 450ms | cubic-bezier(.16,1,.3,1) | Page entrance |

### 4.2. Required animations

**Page entrance**
- Nội dung xuất hiện với fade-in + translateY 8px.
- Duration: 250ms.
- Không tạo hiệu ứng chờ lâu khi chuyển trang.

**Sidebar**
- Active navigation có background chuyển màu mượt.
- Icon active có scale nhẹ 1.05.
- Hover có background nhẹ.

**Cards**
- Hover: translateY(-2px).
- Shadow tăng nhẹ.
- Border chuyển sang màu brand.
- Duration: 180ms.

**Buttons**
- Hover: brightness hoặc background transition.
- Active: scale(0.98).
- Loading: spinner quay.
- Không thay đổi kích thước button khi loading.

**Modal**
- Backdrop fade-in.
- Modal scale từ 0.97 lên 1.
- Không sử dụng bounce quá mạnh.

**Toast**
- Slide-in từ góc trên bên phải.
- Icon và màu theo trạng thái.
- Tự biến mất sau khoảng 3 giây, trừ thông báo quan trọng.

**Progress**
- Progress bar chuyển động liên tục khi có phần trăm.
- Indeterminate progress khi chưa xác định được phần trăm.
- Không nhảy giật giữa các giá trị.

**Processing**
- Loader xoay.
- Dot pulse nhẹ.
- Trạng thái hiện tại được highlight.

**Radio cards**
- Border và background chuyển màu khi chọn.
- Check icon xuất hiện với scale + fade.

**Metrics**
- Số liệu mới có thể count-up khi load lần đầu.
- Không count-up liên tục mỗi lần SSE cập nhật.

### 4.3. CSS keyframes

```css
@keyframes fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes slide-up {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes pulse-soft {
  0%, 100% {
    opacity: 1;
  }
  50% {
    opacity: 0.65;
  }
}
```

### 4.4. Animation constraints

- Không animation mọi component cùng lúc.
- Không sử dụng infinite animation trên card tĩnh.
- Không sử dụng hiệu ứng parallax.
- Không sử dụng bounce liên tục.
- Không làm chậm thao tác thực tế.
- Hỗ trợ `prefers-reduced-motion: reduce`.
- Không animate layout gây CLS hoặc làm các phần tử nhảy vị trí.

---

## 5. Component Specifications

### 5.1. Sidebar

Width: 224px.

- Background riêng biệt với main content.
- Logo có biểu tượng brand gradient Indigo → Violet.
- Navigation item cao 42px.
- Padding ngang 12px.
- Radius 10px.
- Icon 19px.
- Text 13px, weight 500.
- Active: background brand-50, text brand-700.
- Dark active: background sidebar-active, text sidebar-active-text.
- Hover: background nhẹ.
- Active indicator: vạch brand 3px bên trái hoặc background nổi bật.
- Badge số lượng có background theo trạng thái.

### 5.2. Page Header

```text
Video
Quản lý sản phẩm và tiến trình sản xuất video

                              [+ Tạo video]
```

- Title: 26px, weight 700.
- Description: 13px, secondary.
- Primary action bên phải.
- Margin-bottom: 24px.
- Có thể có breadcrumb cho trang con.

### 5.3. Button

Height:
- Small: 32px.
- Medium: 38px.
- Large: 44px.

Radius: 9px.

Variants:

**Primary**
- Gradient Indigo → Violet nhẹ.
- White text.
- Shadow brand rất nhẹ.
- Hover sáng hơn.
- Active scale 0.98.

**Secondary**
- Surface background.
- Border.
- Text primary.

**Ghost**
- Transparent.
- Hover surface-secondary.

**Danger**
- Rose background hoặc danger-600.
- White text.

**Soft**
- Background màu nhạt theo semantic color.
- Text màu đậm tương ứng.

Disabled:
- Opacity 0.5.
- Cursor not-allowed.
- Không có hover animation.

Loading:
- Spinner 14–16px.
- Giữ nguyên chiều rộng.

### 5.4. Input / Textarea / Select

- Height input: 40px.
- Radius: 9px.
- Border: 1px.
- Padding: 12px.
- Font-size: 13px.
- Label: 12px, weight 600.
- Description: 12px.

States:
- Default: border-default.
- Hover: border-strong.
- Focus: border-brand-500 + ring 3px với opacity thấp.
- Error: danger border + message.
- Disabled: surface-secondary.

Textarea:
- Minimum height 96px.
- Resize vertical.
- Không tự động mất focus khi SSE cập nhật.

### 5.5. Cards

Card tiêu chuẩn:
- Background surface-primary.
- Border 1px.
- Radius 14px.
- Padding 20px.
- Shadow-card.
- Hover shadow chỉ khi card thực sự clickable.

Card variants:
- Default.
- Interactive.
- Selected.
- Highlighted.
- Warning.
- Danger.

Có thể dùng accent border hoặc top border theo màu section.

Không lạm dụng border gradient.

### 5.6. Status Badge

Sử dụng semantic colors.

| Status | Background | Text |
|---|---|---|
| Chờ chọn | Violet 50 | Violet 700 |
| Đang chạy | Blue 50 | Blue 700 |
| Chờ duyệt | Amber 50 | Amber 700 |
| Đã render | Emerald 50 | Emerald 700 |
| Lỗi | Rose 50 | Rose 700 |
| Chưa đăng | Slate 100 | Slate 700 |

Dark mode phải có màu nền và text tương ứng đủ tương phản.

Badge:
- Height 24px.
- Padding 8px.
- Radius full.
- Font 11–12px.
- Có thể có status dot 6px.

### 5.7. Stat Tile

Dùng cho Link dashboard và các số liệu tổng quan.

- Padding 20px.
- Radius 14px.
- Icon trong ô màu nhạt 40x40px.
- Label 12px.
- Metric 28px.
- Subtitle 12px.

Mỗi metric có accent riêng:
- Đơn đã khớp: Blue.
- Hoa hồng chờ: Amber.
- Hoa hồng hoàn thành: Emerald.
- Đơn huỷ: Rose.

Không dùng cùng một màu cho tất cả các tile.

### 5.8. Radio Card

Đây là component quan trọng của màn chọn option.

- Padding 16px.
- Radius 12px.
- Border 1px.
- Hover border brand.
- Selected background brand-50.
- Selected border brand-500.
- Check indicator ở góc trên phải.
- Transition 180ms.

Card chứa:
- Title.
- Description.
- Recommendation badge.
- Optional audio player.

Radio card phải dễ quét nhanh, không quá cao.

### 5.9. Chip

Height: 28px.

Variants:
- Neutral.
- Brand.
- Success.
- Warning.
- Danger.
- Selected.
- Disabled.

Chip toggle:
- Selected có icon check.
- Unselected dùng neutral surface.
- Disabled hoặc tắt có opacity phù hợp.

### 5.10. Steps

Mỗi bước gồm:
- Status icon.
- Step name.
- Description.
- Duration.
- Action button.
- Progress bar nếu có.

States:
- Waiting: muted circle.
- Running: animated loader, brand highlight.
- Completed: emerald check.
- Failed: rose x.
- Interrupted: amber icon.
- Cancelled: muted minus.

Running step:
- Background brand tint nhẹ.
- Có thể dùng subtle pulse ở status indicator.

Log:
- Background dark slate.
- Font DM Mono 12px.
- Max-height 240px.
- Scroll riêng.
- Có nút Copy log.
- Error line màu rose.
- Không làm log chiếm toàn bộ trang.

### 5.11. Audio Player

- Chiều cao 32–36px.
- Background surface-secondary.
- Không chiếm nhiều chiều ngang.
- Có play/pause, progress và duration.
- Chỉ một audio preview được phát cùng lúc nếu có thể.

### 5.12. Video Thumbnail

- Aspect ratio 9:16.
- Radius 12px.
- Background neutral dark.
- Poster cover.
- Play overlay.
- Hover có scale rất nhẹ.
- Placeholder có icon Video và text "Chưa render".

### 5.13. Table

- Header background surface-secondary.
- Row height tối thiểu 52px.
- Hover background nhẹ.
- Border-bottom subtle.
- Text 13px.
- Numeric columns căn phải.
- ID và Sub_id dùng mono.
- Status dùng badge.
- Actions chỉ xuất hiện rõ khi hover hoặc luôn hiển thị nếu quan trọng.

### 5.14. Callout

Variants:
- Info: blue.
- Warning: amber.
- Error: rose.
- Success: emerald.

Layout:
- Icon bên trái.
- Nội dung bên phải.
- Background tinted.
- Border nhẹ.
- Radius 10px.
- Không dùng màu quá đậm cho toàn bộ background.

### 5.15. Empty State

Không hiển thị một dòng chữ xám đơn độc.

Empty state cần có:
- Icon hoặc illustration đơn giản.
- Title rõ ràng.
- Description hướng dẫn bước tiếp theo.
- CTA nếu có hành động phù hợp.

Ví dụ:

```text
        [Illustration: Video]

        Chưa có video nào

        Thêm sản phẩm đầu tiên để bắt đầu
        quy trình sản xuất video.

             [+ Tạo video]
```

### 5.16. Loading State

Không bao giờ `return null` khi đang tải dữ liệu.

Sử dụng:
- Skeleton card.
- Skeleton table.
- Skeleton page header.
- Spinner cho thao tác nhỏ.
- Progress indicator cho pipeline.

Skeleton:
- Background neutral.
- Border radius tương ứng component.
- Shimmer animation nhẹ.
- Không sử dụng shimmer quá sáng.

### 5.17. Toast

Position: top-right.

Variants:
- Success.
- Error.
- Warning.
- Info.

Mỗi toast có icon, message và nút đóng.

Animation: slide + fade.

Không hiển thị toast cho mọi SSE update.

---

## 6. Screen Layout

### 6.1. Video — Product List

Sử dụng table/list view thay cho Kanban 4 cột.

```text
Video
Quản lý và theo dõi sản xuất video              [+ Tạo video]

┌────────────┬────────────┬────────────┬────────────┐
│ Tổng       │ Đang chạy  │ Chờ duyệt  │ Đã render  │
│    21      │     2      │     3      │     16     │
└────────────┴────────────┴────────────┴────────────┘

[ Tất cả ] [ Chờ chọn ] [ Đang chạy ] [ Chờ duyệt ] [ Đã render ]

[ Tìm sản phẩm...                         ] [Sắp xếp]

┌──────────────────────────────────────────────────────────┐
│ Sản phẩm          Biến thể   Trạng thái      Cập nhật    │
├──────────────────────────────────────────────────────────┤
│ Anker 25K         3          [Đã render]     10 phút     │
│ Baseus Qpow3      2          [Đang chạy]     2 phút      │
│ UGREEN 30W        1          [Chờ duyệt]     1 giờ       │
└──────────────────────────────────────────────────────────┘
```

- Stat tile phía trên.
- Filter tabs có count.
- Search và sort.
- Table là layout chính.
- Có thể bổ sung thumbnail nhỏ.
- Lỗi hiển thị bằng callout hoặc dòng note rose.
- Pagination hoặc virtualized list khi dữ liệu tăng.

### 6.2. Tạo video

Layout 2 cột:

```text
Tạo video
Thêm footage và thông tin sản phẩm

┌─────────────────────────┐ ┌─────────────────────────┐
│ 01. Thông tin sản phẩm  │ │ 02. Cấu hình video      │
│                         │ │                         │
│ Thư mục input           │ │ Lưu ý cho video này     │
│ [Chọn thư mục]          │ │ [Textarea]              │
│                         │ │                         │
│ ID                      │ │ Quy tắc mặc định        │
│ [Input]                 │ │ [Chip] [Chip]           │
│                         │ │ [Chip] [Chip]           │
│ Tên sản phẩm            │ │ [Chip] [Chip]           │
│ [Input]                 │ │ [Chip]                 │
│                         │ │                         │
│ Link Shopee             │ │                         │
│ [Input]                 │ │                         │
│                         │ │                         │
│ Giá                     │ │                         │
│ [Input]                 │ │                         │
└─────────────────────────┘ └─────────────────────────┘

                         [Phân tích →]
```

- Hai cột tỷ lệ 1:1.
- Mỗi section có icon và số thứ tự.
- Các nhóm form có spacing rõ.
- Chip có màu brand khi bật.
- CTA nổi bật phía cuối.

### 6.3. Run — Processing

Dùng layout tập trung vào pipeline.

- Product title phía trên.
- Progress summary.
- Steps card.
- Log panel.
- Running state được highlight.
- Không để màn hình trắng khi đang chờ SSE.

### 6.4. Run — Choose Options

Đây là màn hình có độ ưu tiên UX cao nhất.

Sử dụng vertical workflow với section rõ ràng.

```text
Chọn cấu hình video
Sản phẩm: Anker Power Bank

[Callout: 2 thông tin cần bổ sung]

01. Hook và kịch bản
┌──────────────┐ ┌──────────────┐
│ Hook 01      │ │ Hook 02      │
│ Khuyên dùng  │ │              │
│              │ │              │
└──────────────┘ └──────────────┘

02. Âm thanh
┌───────────────────────┬───────────────────────┐
│ Giọng đọc             │ Nhạc nền              │
│                       │                       │
│ [Radio cards]         │ [Audio list]          │
└───────────────────────┴───────────────────────┘

03. Kịch bản — 6 cảnh
┌───────────────────────────────────────────────┐
│ Cảnh 01                                       │
│ [Lời đọc]               [Phụ đề]              │
│                                               │
│ Cảnh 02                                       │
│ [Lời đọc]               [Phụ đề]              │
└───────────────────────────────────────────────┘

04. Phong cách hiển thị
[Chips]

                         [Submit →]
```

Nguyên tắc:
- Numbered sections.
- Có thể dùng sticky action footer.
- Radio cards có selected state rõ.
- Audio player nhỏ.
- Các cảnh có thể collapse.
- Không đưa quá nhiều màu vào từng textarea.
- Cảnh báo thông tin thiếu dùng amber.
- Primary action luôn dễ tìm.

### 6.5. Product Detail

Mỗi video variant là một card lớn.

- Video preview bên trái.
- Thông tin và script bên phải.
- Review actions rõ ràng.
- Render là primary CTA.
- Request changes là secondary workflow.
- Các nền tảng đăng bài có icon và màu thương hiệu.
- Sub_id hiển thị bằng monospace.
- Commission có màu emerald.

Phần đăng và link:
- Sử dụng table.
- Có platform badge.
- Có trạng thái đăng.
- Copy Sub_id có feedback ngay.
- Không xếp quá nhiều button ngang hàng.

### 6.6. Link Dashboard

4 stat tiles đầu trang.

```text
Hiệu quả Affiliate
Theo dõi đơn hàng và hoa hồng

[Đơn khớp] [Chờ xử lý] [Hoàn thành] [Đơn huỷ]

┌──────────────────────────────────────────────────────┐
│ Nhập dữ liệu Shopee                                  │
│                                                      │
│ [Chọn CSV]                     [Nhập dữ liệu]        │
└──────────────────────────────────────────────────────┘

Hiệu quả theo nơi đăng

┌──────────────────────────────────────────────────────┐
│ Video | Platform | Sub_id | Đơn | Giá trị | Hoa hồng│
└──────────────────────────────────────────────────────┘
```

- Số liệu dùng typography lớn.
- Màu sắc riêng cho từng loại tiền.
- Currency căn phải.
- Import flow có progress và kết quả.
- Unmatched orders dùng warning callout.

### 6.7. Radar

Radar là khu vực cần xử lý dữ liệu nhiều, do đó ưu tiên khả năng scan.

Thứ tự:

1. Header + trạng thái quét.
2. Keyword management.
3. Sources.
4. Latest scan steps.
5. Trends và recurring questions.
6. Queue summary.
7. Lead cards.

Source cards:
- Icon.
- Source name.
- Status dot.
- Usage quota.
- Toggle.
- Disclosure cho phần cấu hình nâng cao.

Lead cards:
- Score badge.
- Source metadata.
- Original post.
- AI response textarea.
- Affiliate warning.
- Actions.

Score colors:
- 80–100: emerald.
- 60–79: blue.
- 40–59: amber.
- 0–39: slate.

Không dùng màu sắc để ngụ ý rằng app tự động đăng bài. Hành động copy và mở bài phải rõ ràng.

Cảnh báo rủi ro tài khoản:
- Dùng callout amber hoặc rose tùy mức độ.
- Đặt gần khu vực cấu hình nguồn.
- Không giấu cảnh báo trong disclosure.

### 6.8. Music

- Page header.
- Form thêm nhạc.
- Music list.
- Audio player nhỏ.
- Empty state có CTA.
- Nhãn nguồn Pixabay và sản phẩm cũ.

---

## 7. UX Rules

### 7.1. Feedback

Mọi thao tác quan trọng phải có phản hồi:

- Copy → toast thành công.
- Save → trạng thái đã lưu.
- Submit → loading.
- Render → progress.
- Delete → confirmation.
- Error → hiển thị ngay tại nơi xảy ra lỗi.

### 7.2. SSE Updates

SSE không được làm gián đoạn tương tác.

- Update trạng thái tại chỗ.
- Không remount toàn bộ page.
- Không reset form đang chỉnh sửa.
- Không mất focus textarea.
- Không count-up lại số liệu liên tục.
- Không toast mỗi khi trạng thái thay đổi.
- Dùng subtle highlight khi một dữ liệu thực sự quan trọng được cập nhật.

### 7.3. Responsive

Desktop-first.

- 1440px+: đầy đủ layout.
- 1280px: sidebar 224px.
- 1024px: giảm page padding xuống 20px.
- Form 2 cột có thể chuyển sang 1 cột khi thiếu chiều rộng.
- Không xuất hiện horizontal overflow ngoài các vùng được phép scroll.

### 7.4. Accessibility

- Keyboard navigation.
- Visible focus ring.
- Semantic HTML.
- ARIA cho các interactive controls cần thiết.
- WCAG AA contrast.
- Không chỉ dùng màu để biểu thị trạng thái.
- Tôn trọng reduced motion.
- Audio controls có label phù hợp.

### 7.5. Vietnamese UX Writing

- Dùng tiếng Việt tự nhiên.
- Câu ngắn, trực tiếp.
- Không viết hoa toàn bộ.
- Tránh thuật ngữ kỹ thuật không cần thiết.
- Không dùng placeholder thay cho label.
- Error message phải nói rõ vấn đề và cách khắc phục.

Ví dụ:

Tốt:
- "Chưa chọn thư mục input."
- "Không thể kết nối tới nguồn dữ liệu."
- "Đã lưu thay đổi."
- "Video đang được phân tích."

Không tốt:
- "ERROR!!!"
- "Something went wrong."
- "Oops!!!"

---

## 8. Visual Quality Rules

### 8.1. Những điều nên làm

- Sử dụng brand color có chủ đích.
- Dùng màu sắc riêng cho từng nhóm nghiệp vụ.
- Có thể dùng gradient Indigo → Violet cho logo, CTA và một số điểm nhấn.
- Dùng subtle tinted background cho status và highlight.
- Sử dụng typography có cấp bậc rõ.
- Dùng icon đồng bộ.
- Animation có chủ đích.
- Có chiều sâu thông qua surface, border và shadow.
- Tạo visual distinction giữa các khu vực Video, Radar, Link và Nhạc.
- Cả light và dark mode phải được thiết kế độc lập và hoàn chỉnh.

### 8.2. Những điều tuyệt đối không làm

- Không tạo giao diện chỉ có trắng, xám và một màu xanh.
- Không dùng rainbow gradient.
- Không phủ gradient lên tất cả card.
- Không dùng quá nhiều màu đậm trên cùng một viewport.
- Không dùng emoji làm icon chính.
- Không dùng border quá đậm.
- Không dùng shadow nặng cho tất cả component.
- Không animation vô nghĩa.
- Không dùng skeleton toàn màn hình trong thời gian dài.
- Không để loading state là màn hình trắng.
- Không sử dụng font-size đồng nhất cho toàn bộ UI.
- Không tạo quá nhiều card lồng card.
- Không hy sinh khả năng đọc để đổi lấy tính thẩm mỹ.

---

## 9. Implementation Guidelines

### 9.1. Architecture

- React 19.
- Tailwind CSS v4.
- Custom components.
- lucide-react.
- CSS variables cho semantic tokens.
- Không sử dụng shadcn/ui, MUI hoặc component library khác.
- Không tạo design system quá phức tạp.

### 9.2. Component reuse

Xây dựng các primitive dùng chung:

```text
components/
  ui/
    Button
    Input
    Textarea
    Select
    Checkbox
    Switch
    Badge
    Chip
    Card
    Section
    Modal
    Toast
    Skeleton
    EmptyState
    Callout
    StatTile
    DataTable
    RadioCard
    AudioPlayer
    VideoThumbnail
    Steps
    PageHeader
```

Không duplicate component chỉ vì mỗi page có một màu sắc khác nhau.

### 9.3. Theme

- Tất cả màu phải đi qua semantic tokens.
- Không hardcode hex trong page components.
- Light/Dark sử dụng cùng một component.
- Theme tự nhận diện OS.
- Theme preference có thể được ghi nhớ nếu người dùng chủ động thay đổi.

### 9.4. Performance

- Tránh animation gây reflow.
- Ưu tiên transform và opacity.
- Không render lại toàn bộ danh sách khi một item thay đổi.
- Sử dụng memoization khi thực sự cần thiết.
- Lazy load video preview.
- Virtualize danh sách lớn nếu cần.
- Không cài animation library nặng nếu CSS transition/keyframes đáp ứng đủ.

### 9.5. Definition of Done

Một màn hình chỉ được xem là hoàn thành khi:

- [ ] Đúng visual identity.
- [ ] Typography hierarchy rõ.
- [ ] Spacing nhất quán.
- [ ] Màu sắc đúng semantic.
- [ ] Hover, focus, active, disabled đầy đủ.
- [ ] Animation mượt và không gây khó chịu.
- [ ] Loading, empty, error states đầy đủ.
- [ ] Light mode hoàn chỉnh.
- [ ] Dark mode hoàn chỉnh.
- [ ] Responsive ở 1024px.
- [ ] Không phá vỡ logic nghiệp vụ.
- [ ] Không phá vỡ SSE updates.
- [ ] Không làm mất dữ liệu form đang chỉnh sửa.
- [ ] Không có console error.

---

## 10. Final Design Principle

Affiliate Hub không nên trông giống một trang admin template được ghép từ những card có sẵn.

Đây phải là một sản phẩm SaaS có nhận diện riêng:

- Colorful nhưng tinh tế.
- Professional nhưng không lạnh lẽo.
- Animated nhưng không gây mất tập trung.
- Data-dense nhưng dễ đọc.
- Hiện đại nhưng ưu tiên tốc độ làm việc.

**Ưu tiên cuối cùng: Professional UX + Vibrant Visual Identity + Delightful Micro-interactions.**