import type {
  ExtensionAPI,
  SessionBeforeCompactEvent,
} from "@earendil-works/pi-coding-agent";
import { readAllLifeline } from "../lifeline/io.js";

/**
 * Builds the critical context block that must be preserved across compaction.
 * Includes the previous summary (if any) and a snapshot of all lifeline files.
 */
export async function buildPreservedContext(
  previousSummary: string | undefined,
  lifeline: Record<string, string>,
): Promise<string> {
  const lifelineEntries = Object.entries(lifeline);

  const lifelineText =
    lifelineEntries.length > 0
      ? lifelineEntries
          .map(
            ([filename, content]) =>
              `#### ${filename}\n${content.trim() || "(empty)"}`,
          )
          .join("\n\n")
      : "(no lifeline files found)";

  const parts: string[] = [
    "## Critical Context (MUST preserve across compaction)",
  ];

  if (previousSummary) {
    parts.push(`### Previous Summary\n${previousSummary}`);
  }

  parts.push(`### Lifeline Snapshot\n${lifelineText}`);

  return parts.join("\n\n");
}

/**
 * Mutates the event's customInstructions in-place so that pi's own LLM
 * summarisation includes the lifeline snapshot and previous summary.
 *
 * Exported for testing.
 */
export async function applyCompactionGuardian(
  event: SessionBeforeCompactEvent,
): Promise<void> {
  const lifeline = await readAllLifeline();
  const preserved = await buildPreservedContext(
    event.preparation.previousSummary,
    lifeline,
  );

  // Prepend our critical context so pi's LLM summariser sees it first.
  const existing = event.customInstructions ?? "";
  (event as { customInstructions?: string }).customInstructions = existing
    ? `${preserved}\n\n${existing}`
    : preserved;
}

export function registerCompactionGuardian(pi: ExtensionAPI): void {
  pi.on("session_before_compact", async (event) => {
    await applyCompactionGuardian(event);
    // Return void → pi performs its own LLM-based summary with our customInstructions.
  });
}
