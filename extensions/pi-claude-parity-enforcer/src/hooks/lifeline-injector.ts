import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { safeRead, tail } from "../lifeline/io.js";
import {
  RULES_MD,
  NOW_MD,
  DECISIONS_LOG,
  ACTIVE_FILES_MD,
} from "../lifeline/paths.js";

export function registerLifelineInjector(pi: ExtensionAPI): void {
  pi.on("before_agent_start", async (event) => {
    const [rules, now, decisions, active] = await Promise.all([
      safeRead(RULES_MD),
      safeRead(NOW_MD),
      tail(DECISIONS_LOG, 50),
      safeRead(ACTIVE_FILES_MD),
    ]);

    const injection = [
      "## Search Policy (ENFORCED)",
      "Direct grep/rg/ack/ag is blocked. Use serena/claude_context/codegraph.",
      "## Lifeline: Rules",
      rules,
      "## Lifeline: NOW",
      now,
      "## Lifeline: Active Files",
      active,
      "## Recent Decisions (tail 50)",
      decisions,
    ].join("\n\n");

    return { systemPrompt: event.systemPrompt + "\n\n" + injection };
  });
}
