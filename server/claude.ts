import { config } from "./config.ts";
import { run } from "./exec.ts";

type Ask = {
  prompt: string;
  tools: string[];
  model?: string;
  jsonSchema?: unknown;
  allowed?: string[];
  addDirs?: string[];
  resume?: string;
  onSession?: (id: string) => void;
  signal?: AbortSignal;
  onLine?: (line: string) => void;
};

type ResultEvent = {
  type: "result";
  is_error: boolean;
  result?: string;
  session_id: string;
  subtype?: string;
  structured_output?: unknown;
};

const QUOTA = /usage limit|rate.?limit|limit reached|hit your .*limit/i;
const AUTH = /not logged in|please run \/login|invalid api key|oauth|authentication/i;

function explain(message: string) {
  if (QUOTA.test(message)) return `Hết quota gói Pro. Chờ quota hồi rồi bấm Chạy lại. (${message})`;
  if (AUTH.test(message)) return `Claude chưa đăng nhập. Chạy \`claude login\` trong Terminal rồi bấm Chạy lại. (${message})`;
  return message;
}

export async function askClaude({ prompt, tools, model, jsonSchema, allowed, addDirs, resume, onSession, signal, onLine }: Ask) {
  // Without these the CLI would bill an API key instead of the Pro plan, or think it runs nested.
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  delete env.CLAUDECODE;

  // --strict-mcp-config keeps connected accounts such as Google Drive away from background runs.
  const args = ["-p", "--output-format", "stream-json", "--verbose", "--strict-mcp-config", "--effort", "medium", "--tools", tools.join(",")];
  if (tools.length > 0) args.push("--allowedTools", (allowed ?? tools).join(","));
  if (model) args.push("--model", model);
  if (jsonSchema) args.push("--json-schema", JSON.stringify(jsonSchema));
  for (const dir of addDirs ?? []) args.push("--add-dir", dir);
  if (resume) args.push("--resume", resume);

  let result: ResultEvent | undefined;
  const onOutput = (line: string) => {
    if (!line.startsWith("{")) return onLine?.(line);
    const event = JSON.parse(line) as { type: string; subtype?: string; session_id?: string; message?: { content: { type: string; name?: string; input?: { file_path?: string } }[] } };
    if (event.type === "result") result = event as ResultEvent;
    // Saved at the start so a retry after a failure or empty quota continues instead of starting over.
    if (event.type === "system" && event.subtype === "init" && event.session_id) onSession?.(event.session_id);
    for (const block of event.type === "assistant" ? (event.message?.content ?? []) : []) {
      if (block.type === "tool_use") onLine?.(`${block.name} ${block.input?.file_path ?? ""}`.trim());
    }
  };

  try {
    await run("claude", args, { cwd: config.studioDir, env, input: prompt, signal, onLine: onOutput });
  } catch (err) {
    const reason = result ? (result.result ?? `Claude dừng giữa chừng (${result.subtype})`) : err instanceof Error ? err.message : String(err);
    throw new Error(explain(reason));
  }
  if (!result) throw new Error("Claude không trả về kết quả");
  if (result.is_error) throw new Error(explain(result.result ?? "Claude báo lỗi"));
  return { sessionId: result.session_id, text: result.result ?? "", structured: result.structured_output };
}
