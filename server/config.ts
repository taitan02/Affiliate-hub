import "dotenv/config";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const required = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name} in .env`);
  return value;
};

export const config = {
  root,
  port: Number(process.env.PORT ?? 4100),
  studioDir: required("STUDIO_DIR"),
  memeDir: process.env.MEME_DIR ?? "",
  youtubeKey: process.env.YOUTUBE_API_KEY ?? "",
  youtubeApi: process.env.YOUTUBE_API_URL ?? "https://www.googleapis.com/youtube/v3",
  tavilyKey: process.env.TAVILY_API_KEY ?? "",
  googleClientId: process.env.GOOGLE_CLIENT_ID ?? "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
  tavilyApi: process.env.TAVILY_API_URL ?? "https://api.tavily.com",
  productsDir: path.join(required("STUDIO_DIR"), "products"),
  dataDir: path.join(root, "data"),
  musicDir: path.join(root, "library", "music"),
  whisper: path.join(root, ".venv", "bin", "mlx_whisper"),
};

export const runDir = (runId: number) => path.join(config.dataDir, "runs", String(runId));
