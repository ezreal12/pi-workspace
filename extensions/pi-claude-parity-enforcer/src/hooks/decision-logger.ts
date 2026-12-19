import {
  isWriteToolResult,
  isEditToolResult,
} from "@earendil-works/pi-coding-agent";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { appendLine, trimToN } from "../lifeline/io.js";
import { DECISIONS_LOG } from "../lifeline/paths.js";

const MAX_LINES = 200;

export function registerDecisionLogger(
  pi: ExtensionAPI,
  logPath = DECISIONS_LOG,
): void {
  pi.on("tool_result", async (event) => {
    if (!isWriteToolResult(event) && !isEditToolResult(event)) return;
    if (event.isError) return;

    const filePath = (event.input.path ?? "?") as string;
    const intent = "edit";
    const line = `${new Date().toISOString()} | ${intent} | ${filePath}`;

    await appendLine(logPath, line);
    await trimToN(logPath, MAX_LINES);
  });
}
