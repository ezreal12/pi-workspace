import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { appendLine } from "../lifeline/io.js";
import { NOW_MD } from "../lifeline/paths.js";

const DEFAULT_THRESHOLD = 0.7;

export function registerTokenMonitor(
  pi: ExtensionAPI,
  options: { nowPath?: string; threshold?: number } = {},
): void {
  let preemptiveTriggered = false;
  const threshold = options.threshold ?? DEFAULT_THRESHOLD;
  const nowPath = options.nowPath ?? NOW_MD;

  pi.on("turn_end", async (_event: unknown, ctx: unknown) => {
    const typedCtx = ctx as
      | {
          getContextUsage: () =>
            | {
                tokens: number | null;
                contextWindow: number;
                percent: number | null;
              }
            | undefined;
        }
      | undefined;

    if (!typedCtx) return;

    const usage = typedCtx.getContextUsage();
    if (!usage) return;

    const tokens = usage.tokens;
    const windowSize = usage.contextWindow;

    if (tokens === null || windowSize === 0) return;
    if (preemptiveTriggered) return;

    const ratio = tokens / windowSize;
    if (ratio < threshold) return;

    preemptiveTriggered = true;

    await appendLine(
      nowPath,
      `\n[${new Date().toISOString()}] HINT: context ${Math.round(ratio * 100)}% (${tokens}/${windowSize}); consider /compact next turn\n`,
    );
  });
}
