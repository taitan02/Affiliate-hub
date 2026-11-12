import { query, type CanUseTool, type PermissionUpdate } from "@anthropic-ai/claude-agent-sdk";
import { execFileSync } from "node:child_process";
import type { AskAnswer, JobAsk } from "../shared/contract.ts";
import { config } from "./config.ts";
import { getPreference, setPreference } from "./db/index.ts";

type Ask = {
  prompt: string;
  tools: string[];
  model?: string;
  jsonSchema?: Record<string, unknown>;
  allowed?: string[];
  addDirs?: string[];
  resume?: string;
  onSession?: (id: string) => void;
  signal?: AbortSignal;
  onLine?: (line: string) => void;
  /** Asks the user about a tool call the allow rules do not cover. Without it such calls are denied. */
  ask?: (ask: Omit<JobAsk, "since">) => Promise<AskAnswer>;
};

const QUOTA = /usage limit|rate.?limit|limit reached|hit your .*limit/i;
const AUTH = /not logged in|please run \/login|invalid api key|oauth|authentication/i;
const RULES = "claude:allow";

// The installed CLI rather than the SDK's bundled one, so background runs match what the user runs in Terminal.
const executable = execFileSync("which", ["claude"], { encoding: "utf-8" }).trim();

export const allowRules = () => getPreference<string[]>(RULES, []);
export const setAllowRules = (rules: string[]) => setPreference(RULES, [...new Set(rules)]);

function explain(message: string) {
  if (QUOTA.test(message)) return `Hết quota gói Pro. Chờ quota hồi rồi bấm Chạy lại. (${message})`;
  if (AUTH.test(message)) return `Claude chưa đăng nhập. Chạy \`claude login\` trong Terminal rồi bấm Chạy lại. (${message})`;
  return message;
}

const ruleText = (u: PermissionUpdate) => (u.type === "addRules" && u.behavior === "allow" ? u.rules.map((r) => (r.ruleContent ? `${r.toolName}(${r.ruleContent})` : r.toolName)) : []);

function describe(input: Record<string, unknown>) {
  for (const key of ["command", "file_path", "path", "pattern", "url"]) {
    if (typeof input[key] === "string") return input[key];
  }
  return JSON.stringify(input, null, 2);
}

export async function askClaude({ prompt, tools, model, jsonSchema, allowed, addDirs, resume, onSession, signal, onLine, ask }: Ask) {
  // Without these the CLI would bill an API key instead of the Pro plan, or think it runs nested.
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  delete env.CLAUDECODE;

  // Parallel tool calls each ask at once; the UI shows one ask per job, so they take turns.
  let turn = Promise.resolve();
  const canUseTool: CanUseTool = (tool, input, options) => {
    const answered = turn.then(async () => {
      if (!ask) return { behavior: "deny" as const, message: "Không có người duyệt quyền cho lần chạy này" };
      const rules = options.suppressAlwaysAllowRule ? [] : (options.suggestions ?? []).flatMap(ruleText);
      const reply = await ask({
        id: options.toolUseID,
        tool,
        title: options.title ?? `Claude muốn dùng ${tool}`,
        detail: describe(input),
        reason: options.decisionReason ?? null,
        rules,
      });
      if (reply.decision === "deny") return { behavior: "deny" as const, message: reply.message?.trim() || "Người dùng không cho phép" };
      if (reply.decision === "always" && rules.length) setAllowRules([...allowRules(), ...rules]);
      return {
        behavior: "allow" as const,
        updatedInput: input,
        // Saved rules reach later runs through allowedTools; this covers the rest of the current one.
        updatedPermissions: reply.decision === "always" ? [{ type: "addRules" as const, rules: (options.suggestions ?? []).flatMap((u) => (u.type === "addRules" ? u.rules : [])), behavior: "allow" as const, destination: "session" as const }] : undefined,
      };
    });
    turn = answered.then(() => undefined);
    return answered;
  };

  const abortController = new AbortController();
  const abort = () => abortController.abort();
  signal?.addEventListener("abort", abort, { once: true });

  let result: { subtype: string; is_error: boolean; result?: string; session_id: string; structured_output?: unknown; errors?: string[] } | undefined;
  try {
    const stream = query({
      prompt,
      options: {
        cwd: config.studioDir,
        env,
        pathToClaudeCodeExecutable: executable,
        abortController,
        tools,
        allowedTools: tools.length ? [...(allowed ?? tools), ...allowRules()] : [],
        permissionMode: "default",
        canUseTool,
        strictMcpConfig: true,
        effort: "medium",
        model,
        outputFormat: jsonSchema ? { type: "json_schema", schema: jsonSchema } : undefined,
        additionalDirectories: addDirs,
        resume,
      },
    });
    for await (const message of stream) {
      // Saved at the start so a retry after a failure or empty quota continues instead of starting over.
      if (message.type === "system" && message.subtype === "init") onSession?.(message.session_id);
      if (message.type === "assistant") {
        for (const block of message.message.content) {
          if (block.type === "tool_use") {
            const input = block.input as Record<string, unknown>;
            const target = typeof input.file_path === "string" ? input.file_path : typeof input.command === "string" ? input.command : "";
            onLine?.(`${block.name} ${target}`.trim());
          }
        }
      }
      if (message.type === "result") result = message;
    }
  } catch (err) {
    if (signal?.aborted) throw new Error("Đã huỷ");
    const reason = result ? (result.result ?? `Claude dừng giữa chừng (${result.subtype})`) : err instanceof Error ? err.message : String(err);
    throw new Error(explain(reason));
  } finally {
    signal?.removeEventListener("abort", abort);
  }
  if (!result) throw new Error("Claude không trả về kết quả");
  if (result.is_error) throw new Error(explain(result.result ?? result.errors?.join("\n") ?? `Claude báo lỗi (${result.subtype})`));
  return { sessionId: result.session_id, text: result.result ?? "", structured: result.structured_output };
}
