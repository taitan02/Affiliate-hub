#!/bin/bash
# Chạy app và mở trình duyệt khi cổng đã lên. --if-running: chỉ mở trình duyệt nếu app đang chạy, không thì thoát 1.
set -euo pipefail
cd "$(dirname "$0")/.."

port=$(grep -E '^PORT=' .env 2>/dev/null | cut -d= -f2 || true)
url=http://127.0.0.1:${port:-4100}
# Không dùng -f: chế độ dev cổng này trả 404 ở "/", vẫn tính là đang chạy.
running() { curl -s -o /dev/null --max-time 2 "$url"; }

if running; then open "$url"; exit 0; fi
[ "${1:-}" = --if-running ] && exit 1

(until running; do kill -0 $$ 2>/dev/null || exit 0; sleep 1; done; open "$url") &
exec npm start
