import {
  isToolCallEventType,
  type ExtensionAPI,
  type ToolCallEventResult,
} from "@earendil-works/pi-coding-agent";
import { detectForbiddenSearch } from "../util/bash-parse.js";

export function registerSearchPolicy(pi: ExtensionAPI): void {
  pi.on("tool_call", (event): ToolCallEventResult | void => {
    if (!isToolCallEventType("bash", event)) return;

    const cmd = event.input.command ?? "";
    const verdict = detectForbiddenSearch(cmd);

    if (verdict.kind === "ok" || verdict.kind === "rg-literal") return;

    return {
      block: true,
      reason:
        `Direct text search via '${verdict.tool}' is disabled by parity policy.\n` +
        `Use semantic tools instead:\n` +
        `  • symbol/definition → serena_find_symbol\n` +
        `  • semantic code search → claude_context_search\n` +
        `  • call graph / impact → codegraph_query\n` +
        `Exception: ripgrep with --literal for fixed strings (e.g. 'EXX-1234').`,
    };
  });
}
