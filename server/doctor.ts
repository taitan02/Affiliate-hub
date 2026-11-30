// `npm run doctor`: checks a fresh machine has everything the video pipeline calls, before the first run
// fails five steps in. Reads .env directly rather than config.ts, which throws when STUDIO_DIR is missing.
import "dotenv/config";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
let failed = 0;

const ok = (msg: string) => console.log(`  ✓ ${msg}`);
const warn = (msg: string, fix: string) => console.log(`  ! ${msg}\n      ${fix}`);
const fail = (msg: string, fix: string) => {
  failed++;
  console.log(`  ✗ ${msg}\n      ${fix}`);
};
const has = (cmd: string, args: string[] = ["--version"]) => {
  try {
    return execFileSync(cmd, args, { encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch {
    return null;
  }
};

console.log("\nMáy");
if (process.platform === "darwin") ok(`macOS (${process.arch})`);
else fail(`Hệ điều hành ${process.platform}`, "App chỉ chạy trên macOS.");
if (process.arch !== "arm64") warn("Không phải chip Apple (M1…)", "mlx-whisper không chạy, bước chép lời footage sẽ bị bỏ qua.");

const major = Number(process.versions.node.split(".")[0]);
if (major >= 20) ok(`Node ${process.versions.node}`);
else fail(`Node ${process.versions.node}`, "Cần Node 20+: brew install node");

for (const bin of ["ffmpeg", "ffprobe"]) {
  if (has(bin, ["-version"])) ok(bin);
  else fail(`Thiếu ${bin}`, "brew install ffmpeg");
}
if (has("swiftc")) ok("swiftc (Xcode Command Line Tools)");
else fail("Thiếu swiftc", "xcode-select --install (bước tách nền chữ và ảnh biến thể cần)");

if (has("claude")) ok("Claude Code CLI");
else fail("Thiếu lệnh claude", "Cài Claude Code (https://claude.com/claude-code), chạy `claude` một lần để đăng nhập gói Pro/Max của bạn.");

console.log("\nApp (affiliate-hub)");
if (fs.existsSync(path.join(root, "node_modules"))) ok("node_modules");
else fail("Chưa cài gói", "npm install");
if (fs.existsSync(path.join(root, ".env"))) ok(".env");
else fail("Thiếu .env", "cp .env.example .env");
if (fs.existsSync(path.join(root, ".venv", "bin", "mlx_whisper"))) ok("mlx-whisper");
else warn("Chưa cài mlx-whisper", "python3 -m venv .venv && .venv/bin/pip install -r requirements.txt (thiếu thì bỏ qua bước chép lời)");
const tracks = fs.readdirSync(path.join(root, "library", "music")).filter((f) => !f.startsWith("."));
if (tracks.length > 0) ok(`Thư viện nhạc: ${tracks.length} file`);
else warn("Thư viện nhạc trống", "Thêm nhạc ở trang Nhạc, hoặc chép bộ nhạc được chia sẻ vào library/music/.");

console.log("\nStudio (product-ad-studio)");
const studioEnv = process.env.STUDIO_DIR;
const studio = studioEnv ? path.resolve(root, studioEnv) : null;
if (!studio) fail("Chưa đặt STUDIO_DIR trong .env", "STUDIO_DIR=../product-ad-studio");
else if (!fs.existsSync(path.join(studio, "remotion.config.ts")))
  fail(`Không thấy product-ad-studio ở ${studio}`, "Clone repo studio cạnh thư mục này, hoặc sửa STUDIO_DIR.");
else {
  ok(studio);
  if (fs.existsSync(path.join(studio, "node_modules"))) ok("node_modules");
  else fail("Studio chưa cài gói", `cd ${studio} && npm install`);

  const python = path.join(studio, ".venv", "bin", "python");
  if (!fs.existsSync(python))
    fail("Studio chưa có venv Python", `cd ${studio} && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt`);
  else {
    const modules = ["edge_tts", "vieneu", "kokoro_vietnamese", "librosa", "soundfile"];
    const missing = modules.filter((m) => has(python, ["-c", `import ${m}`]) === null);
    if (missing.length === 0) ok(`Python: ${modules.join(", ")}`);
    else fail(`Python thiếu ${missing.join(", ")}`, `cd ${studio} && .venv/bin/pip install -r requirements.txt`);
  }

  if (fs.existsSync(path.join(studio, "tools", "realesrgan", "realesrgan-ncnn-vulkan"))) ok("Real-ESRGAN");
  else warn("Chưa có Real-ESRGAN", "Chỉ cần khi bật upscale. Cài theo mục --upscale trong README của studio.");
}

console.log("\nTuỳ chọn");
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) ok("Google Drive / Sheet");
else warn("Chưa có GOOGLE_CLIENT_ID/SECRET", "Chỉ cần nếu đưa video lên Drive hoặc làm từ Google Sheet.");
if (process.env.YOUTUBE_API_KEY) ok("YouTube (Radar)");
else warn("Chưa có YOUTUBE_API_KEY", "Chỉ cần cho nguồn YouTube của Radar.");
if (process.env.TAVILY_API_KEY) ok("Tavily (Radar)");
else warn("Chưa có TAVILY_API_KEY", "Chỉ cần cho nguồn Web của Radar.");

console.log(failed === 0 ? "\nĐủ để làm video. Chạy: npm start\n" : `\nCòn ${failed} mục ✗ cần sửa trước khi làm video.\n`);
process.exit(failed === 0 ? 0 : 1);
