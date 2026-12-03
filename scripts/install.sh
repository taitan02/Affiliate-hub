#!/bin/bash
# Cài hoặc cập nhật TECH AFF trên Mac: `curl -fsSL <url> | bash`, chạy file riêng, hoặc từ trong repo.
# Chạy lại bất cứ lúc nào để cập nhật: chỉ git pull + cài lại gói, không đụng .env, data/, products/.
# Khi chạy qua pipe, stdin là chính script: mọi chỗ hỏi người dùng phải đọc /dev/tty, và toàn bộ nằm trong
# main() để bash đọc hết script trước khi lệnh con (brew, npm) kịp ăn mất phần còn lại của stdin.
set -euo pipefail

HUB_REPO=taitan02/Affiliate-hub
STUDIO_REPO=taitan02/short-footage-ads

step() { printf '\n\033[1m==> %s\033[0m\n' "$1"; }
pause() { read -r -p "$1 Xong thì bấm Enter… " _ </dev/tty; }

fetch() {
  if [ -d "$2/.git" ]; then git -C "$2" pull --ff-only; else gh repo clone "$1" "$2"; fi
}

setup() {
  step "Cài $(basename "$1")"
  cd "$1"
  npm install
  [ -d .venv ] || python3 -m venv .venv
  .venv/bin/pip install -r requirements.txt
  [ -f .env ] || cp .env.example .env
}

main() {
  [ "$(uname)" = Darwin ] || { echo "App chỉ chạy trên macOS."; exit 1; }

  # Chạy từ trong repo hub thì dùng luôn thư mục đó; chạy riêng hoặc qua pipe thì cài vào ~/tech-aff.
  local here="" src=${BASH_SOURCE[0]:-}
  [ -f "$src" ] && here=$(cd "$(dirname "$src")/.." && pwd)
  if [ -n "$here" ] && [ -f "$here/package.json" ] && grep -q '"name": "affiliate-hub"' "$here/package.json"; then
    HUB=$here
    ROOT=$(dirname "$here")
  else
    ROOT=${TECH_AFF_DIR:-$HOME/tech-aff}
    HUB=$ROOT/affiliate-hub
  fi
  STUDIO=$ROOT/product-ad-studio

  step "Homebrew"
  if ! command -v brew >/dev/null; then
    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)" </dev/tty
  fi
  local brew_bin=""
  for b in /opt/homebrew/bin/brew /usr/local/bin/brew; do
    [ -x "$b" ] && { eval "$("$b" shellenv)"; brew_bin=$b; break; }
  done
  # Ứng dụng .app mở Terminal mới, cần brew trong PATH của shell đăng nhập.
  grep -qs 'brew shellenv' "$HOME/.zprofile" || echo "eval \"\$($brew_bin shellenv)\"" >>"$HOME/.zprofile"

  step "Xcode Command Line Tools"
  if ! xcode-select -p >/dev/null 2>&1; then
    xcode-select --install || true
    pause "Cửa sổ cài Command Line Tools vừa mở, bấm Install và chờ cài xong."
  fi

  step "node, ffmpeg, python, gh, Claude Code"
  brew install node ffmpeg python gh
  command -v claude >/dev/null || brew install --cask claude-code
  if ! claude auth status 2>/dev/null | grep -q '"loggedIn": true'; then
    step "Đăng nhập Claude bằng gói Pro/Max của bạn (trình duyệt sẽ mở)"
    claude auth login --claudeai </dev/tty
  fi

  step "GitHub"
  if ! gh auth status >/dev/null 2>&1; then
    echo "Đăng nhập GitHub bằng tài khoản đã được cấp quyền đọc hai repo."
    gh auth login --hostname github.com --git-protocol https --web </dev/tty
  fi
  gh auth setup-git

  mkdir -p "$ROOT"
  fetch "$STUDIO_REPO" "$STUDIO"
  [ "$HUB" = "$here" ] || fetch "$HUB_REPO" "$HUB"

  setup "$STUDIO"
  setup "$HUB"

  step "Ứng dụng Affiliate Hub"
  local app="$HOME/Applications/Affiliate Hub.app"
  mkdir -p "$HOME/Applications"
  rm -rf "$app"
  # App đang chạy thì chỉ mở trình duyệt; chưa thì mở Terminal để thấy log và tắt bằng Ctrl+C.
  osacompile -o "$app" \
    -e "set launcher to quoted form of \"$HUB/scripts/start.sh\"" \
    -e 'try' \
    -e '  do shell script launcher & " --if-running"' \
    -e 'on error' \
    -e '  tell application "Terminal"' \
    -e '    activate' \
    -e '    do script launcher' \
    -e '  end tell' \
    -e 'end try'
  echo "Đã tạo $app (kéo vào Dock để mở nhanh)."

  step "Kiểm tra máy"
  cd "$HUB"
  npm run doctor || true

  cat <<EOF

Xong, đang mở app. Tuỳ chọn:
  • Key Google/YouTube/Tavily: sửa $HUB/.env
  • Extension Chrome: chrome://extensions → Load unpacked → $HUB/extension
  • Lần sau mở app: Affiliate Hub trong ~/Applications. Cập nhật bản mới: chạy lại lệnh cài.
EOF
  open "$app"
}

main "$@"
