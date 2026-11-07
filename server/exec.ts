import { spawn } from "node:child_process";

const active = new Set<number>();
const killGroup = (pid: number) => {
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    // Already gone.
  }
};
// Detached children outlive the server, so a crash would leave Claude spending quota with nobody listening.
process.on("exit", () => active.forEach(killGroup));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => process.exit(0));

export type ExecOptions = {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  input?: string;
  signal?: AbortSignal;
  onLine?: (line: string) => void;
};

// Detached so an abort reaches the whole group: `npm run x` wraps tsx, which wraps ffmpeg.
export function run(cmd: string, args: string[], { cwd, env, input, signal, onLine }: ExecOptions = {}) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, env: env ?? process.env, detached: true, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let tail = "";
    if (child.pid) active.add(child.pid);
    const kill = () => child.pid && killGroup(child.pid);
    signal?.addEventListener("abort", kill, { once: true });

    const pending = { stdout: "", stderr: "" };
    const feed = (stream: keyof typeof pending, chunk: Buffer) => {
      const text = chunk.toString();
      if (stream === "stdout") stdout += text;
      tail = (tail + text).slice(-4000);
      // Chunks cut lines anywhere; ffmpeg and Remotion redraw progress with \r.
      const lines = (pending[stream] + text).split(/[\r\n]+/);
      pending[stream] = lines.pop() ?? "";
      for (const line of lines) if (line.trim()) onLine?.(line.trim());
    };
    child.stdout.on("data", (c: Buffer) => feed("stdout", c));
    child.stderr.on("data", (c: Buffer) => feed("stderr", c));
    child.on("error", reject);
    child.on("close", (code) => {
      for (const line of Object.values(pending)) if (line.trim()) onLine?.(line.trim());
      if (child.pid) active.delete(child.pid);
      signal?.removeEventListener("abort", kill);
      if (signal?.aborted) reject(new Error("Đã huỷ"));
      else if (code === 0) resolve(stdout);
      else reject(new Error(tail.trim() || `${cmd} exited with ${code}`));
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}
