import type {
  ExtensionAPI,
  BeforeAgentStartEventResult,
} from "@earendil-works/pi-coding-agent";
import { appendLine } from "../lifeline/io.js";
import { DECISIONS_LOG } from "../lifeline/paths.js";

const PREFIXES = ["serena_", "claude_context_", "codegraph_"];

export function registerMcpHealth(
  pi: ExtensionAPI,
  options: { decisionsPath?: string; failThreshold?: number } = {},
): void {
  const fails = new Map<string, number>();
  const decisionsPath = options.decisionsPath ?? DECISIONS_LOG;
  const FAIL_THRESHOLD = options.failThreshold ?? 3;

  pi.on("tool_result", async (event) => {
    const name = event.toolName;
    if (!PREFIXES.some((p) => name.startsWith(p))) return;

    if (event.isError) {
      const n = (fails.get(name) ?? 0) + 1;
      fails.set(name, n);
      if (n >= FAIL_THRESHOLD) {
        await appendLine(
          decisionsPath,
          `${new Date().toISOString()} | mcp-degraded | ${name} failed ${n}x`,
        );
      }
    } else {
      fails.set(name, 0);
    }
  });

  pi.on("before_agent_start", (event): BeforeAgentStartEventResult | void => {
    const degraded = [...fails]
      .filter(([, n]) => n >= FAIL_THRESHOLD)
      .map(([k]) => k);

    if (!degraded.length) return;

    const hint = `\n## MCP Health\nUnstable: ${degraded.join(", ")}. Prefer alternates.`;

    return { systemPrompt: event.systemPrompt + hint };
  });
}
