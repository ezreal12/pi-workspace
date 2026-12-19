import fs from "fs/promises";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { appendLine } from "../lifeline/io.js";
import {
  NOW_MD,
  DECISIONS_LOG,
  RULES_MD,
  ACTIVE_FILES_MD,
} from "../lifeline/paths.js";

async function fsyncLifeline(
  files: string[] = [NOW_MD, DECISIONS_LOG, RULES_MD, ACTIVE_FILES_MD],
): Promise<void> {
  await Promise.allSettled(
    files.map(async (f) => {
      try {
        const handle = await fs.open(f, "r+");
        await handle.datasync();
        await handle.close();
      } catch {
        // 파일이 없으면 무시
      }
    }),
  );
}

export function registerShutdownHandler(
  pi: ExtensionAPI,
  options: { nowPath?: string } = {},
): void {
  const nowPath = options.nowPath ?? NOW_MD;

  pi.on("session_shutdown", async (event) => {
    await appendLine(
      nowPath,
      `\n[${new Date().toISOString()}] SHUTDOWN: reason=${event.reason}\n`,
    );
    await fsyncLifeline(
      nowPath === NOW_MD
        ? undefined
        : [nowPath, DECISIONS_LOG, RULES_MD, ACTIVE_FILES_MD],
    );
  });
}
