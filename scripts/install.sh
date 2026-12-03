#!/bin/bash
# Cài hoặc cập nhật TECH AFF trên Mac. Chạy được riêng một file (gửi cho người mới) hoặc từ trong repo.
# Chạy lại bất cứ lúc nào để cập nhật: chỉ git pull + cài lại gói, không đụng .env, data/, products/.
set -euo pipefail

HUB_REPO=taitan02/Affiliate-hub
STUDIO_REPO=taitan02/short-footage-ads

step() { printf '\n\033[1m==> %s\033[0m\n' "$1"; }
pause() { read -r -p "$1 Xong thì bấm Enter… " _ </dev/tty; }

[ "$(uname)" = Darwin ] || { echo "App chỉ chạy trên macOS."; exit 1; }

# Chạy từ trong repo hub thì dùng luôn thư mục đó; chạy riêng thì cài vào ~/tech-aff.
here=$(cd "$(dirname "$0")/.." && pwd)
if [ -f "$here/package.json" ] && grep -q '"name": "affiliate-hub"' "$here/package.json"; then
  HUB=$here
  ROOT=$(dirname "$here")
else
  ROOT=${TECH_AFF_DIR:-$HOME/tech-aff}
  HUB=$ROOT/affiliate-hub
fi
STUDIO=$ROOT/product-ad-studio

step "Homebrew"
if ! command -v brew >/dev/null; then
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
fi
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

step "node, ffmpeg, python, gh"
brew install node ffmpeg python gh
command -v claude >/dev/null || brew install --cask claude-code

step "GitHub"
if ! gh auth status >/dev/null 2>&1; then
  echo "Đăng nhập GitHub bằng tài khoản đã được cấp quyền đọc hai repo."
  gh auth login --hostname github.com --git-protocol https --web
fi
gh auth setup-git

fetch() {
  if [ -d "$2/.git" ]; then git -C "$2" pull --ff-only; else gh repo clone "$1" "$2"; fi
}
mkdir -p "$ROOT"
fetch "$STUDIO_REPO" "$STUDIO"
[ "$HUB" = "$here" ] || fetch "$HUB_REPO" "$HUB"

setup() {
  step "Cài $(basename "$1")"
  cd "$1"
  npm install
  [ -d .venv ] || python3 -m venv .venv
  .venv/bin/pip install -r requirements.txt
  [ -f .env ] || cp .env.example .env
}
setup "$STUDIO"
setup "$HUB"

step "Ứng dụng Affiliate Hub"
app="$HOME/Applications/Affiliate Hub.app"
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

Xong. Còn lại:
  • Chưa đăng nhập Claude thì mở Terminal, chạy: claude   (đăng nhập gói Pro/Max của bạn, rồi thoát)
  • Key Google/YouTube/Tavily (tuỳ chọn): sửa $HUB/.env
  • Extension Chrome (tuỳ chọn): chrome://extensions → Load unpacked → $HUB/extension
  • Mở app: Affiliate Hub trong ~/Applications. Cập nhật bản mới: chạy lại script này.
EOF
