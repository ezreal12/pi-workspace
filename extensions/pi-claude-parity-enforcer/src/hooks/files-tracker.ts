import fs from "fs/promises";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { safeRead, withLock } from "../lifeline/io.js";
import { ACTIVE_FILES_MD } from "../lifeline/paths.js";

const TTL = 30 * 60_000; // 30 minutes in milliseconds

const FILE_TOOLS = new Set(["read", "edit", "write"]);

async function loadActiveFilesFrom(
  filePath: string,
): Promise<Map<string, number>> {
  const content = await safeRead(filePath);
  const map = new Map<string, number>();
  if (!content) return map;
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const tab = trimmed.indexOf("\t");
    if (tab === -1) continue;
    const ts = Number(trimmed.slice(0, tab));
    const fp = trimmed.slice(tab + 1);
    if (!isNaN(ts) && fp) {
      map.set(fp, ts);
    }
  }
  return map;
}

async function writeActiveFilesTo(
  filePath: string,
  map: Map<string, number>,
): Promise<void> {
  const lines = Array.from(map.entries())
    .map(([fp, ts]) => `${ts}\t${fp}`)
    .join("\n");
  await fs.writeFile(filePath, lines ? lines + "\n" : "", "utf8");
}

export function registerFilesTracker(
  pi: ExtensionAPI,
  activeFilesPath = ACTIVE_FILES_MD,
): void {
  pi.on("tool_result", async (event) => {
    if (!FILE_TOOLS.has(event.toolName)) return;
    if (event.isError) return;

    const filePath = (event.input.path ?? event.input.file_path) as
      | string
      | undefined;
    if (!filePath) return;

    await withLock(activeFilesPath, async () => {
      const map = await loadActiveFilesFrom(activeFilesPath);
      const now = Date.now();
      map.set(filePath, now);

      for (const [p, ts] of map) {
        if (now - ts > TTL) map.delete(p);
      }

      await writeActiveFilesTo(activeFilesPath, map);
    });
  });
}
