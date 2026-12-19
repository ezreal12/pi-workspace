import fs from "fs/promises";
import {
  LIFELINE_DIR,
  NOW_MD,
  DECISIONS_LOG,
  RULES_MD,
  ACTIVE_FILES_MD,
} from "./paths.js";

// in-memory locks: prevents concurrent writes to the same file path
const locks = new Map<string, Promise<unknown>>();

export async function safeRead(filePath: string): Promise<string> {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch {
    return "";
  }
}

export async function appendLine(
  filePath: string,
  line: string,
): Promise<void> {
  await fs.appendFile(
    filePath,
    line.endsWith("\n") ? line : line + "\n",
    "utf8",
  );
}

export async function tail(filePath: string, n: number): Promise<string> {
  const content = await safeRead(filePath);
  if (!content) return "";
  const lines = content.split("\n").filter(Boolean);
  return lines.slice(-n).join("\n");
}

export async function ensureLifelineDir(): Promise<void> {
  await fs.mkdir(LIFELINE_DIR, { recursive: true });
}

// Keeps only the last n non-empty lines in the file.
export async function trimToN(filePath: string, n: number): Promise<void> {
  const content = await safeRead(filePath);
  if (!content) return;
  const lines = content.split("\n").filter(Boolean);
  if (lines.length <= n) return;
  const trimmed = lines.slice(-n).join("\n") + "\n";
  await fs.writeFile(filePath, trimmed, "utf8");
}

// Serialises concurrent callers for the same filePath via a promise chain.
// Unrelated file paths proceed in parallel.
export async function withLock<T>(
  filePath: string,
  fn: () => Promise<T>,
): Promise<T> {
  const prev = locks.get(filePath) ?? Promise.resolve();
  let resolveNext!: () => void;
  const gate = new Promise<void>((r) => {
    resolveNext = r;
  });
  locks.set(filePath, gate);

  try {
    await prev;
    return await fn();
  } finally {
    resolveNext();
    // Remove the entry once this is the latest lock holder to avoid memory growth.
    if (locks.get(filePath) === gate) {
      locks.delete(filePath);
    }
  }
}

// Returns filename (without path) → content for every .md file in LIFELINE_DIR.
export async function readAllLifeline(): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  let entries: string[];
  try {
    entries = await fs.readdir(LIFELINE_DIR);
  } catch {
    return result;
  }
  await Promise.all(
    entries
      .filter((e) => e.endsWith(".md"))
      .map(async (e) => {
        const content = await safeRead(`${LIFELINE_DIR}/${e}`);
        result[e] = content;
      }),
  );
  return result;
}

// Parses active-files.md lines of the form "timestamp\tfilepath"
export async function loadActiveFiles(): Promise<Map<string, number>> {
  const content = await safeRead(ACTIVE_FILES_MD);
  const map = new Map<string, number>();
  if (!content) return map;
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const tab = trimmed.indexOf("\t");
    if (tab === -1) continue;
    const ts = Number(trimmed.slice(0, tab));
    const filePath = trimmed.slice(tab + 1);
    if (!isNaN(ts) && filePath) {
      map.set(filePath, ts);
    }
  }
  return map;
}

// Serialises the map back to "timestamp\tfilepath" lines.
export async function writeActiveFiles(
  map: Map<string, number>,
): Promise<void> {
  const lines = Array.from(map.entries())
    .map(([filePath, ts]) => `${ts}\t${filePath}`)
    .join("\n");
  await fs.writeFile(ACTIVE_FILES_MD, lines ? lines + "\n" : "", "utf8");
}

// Returns true only when all four core lifeline files are present.
export async function verifyLifelineFiles(): Promise<boolean> {
  const required = [NOW_MD, DECISIONS_LOG, RULES_MD, ACTIVE_FILES_MD];
  const results = await Promise.all(
    required.map((f) =>
      fs
        .access(f)
        .then(() => true)
        .catch(() => false),
    ),
  );
  return results.every(Boolean);
}

// Builds the human-readable resume block injected at the start of every session.
export function formatResumeSnapshot(
  now: string,
  decisions: string,
  rules: string,
  activeFiles: string,
): string {
  const section = (title: string, body: string): string =>
    `### ${title}\n${body.trim() || "(empty)"}\n`;

  return [
    "## PI Lifeline Snapshot",
    section("Current context (NOW.md)", now),
    section("Recent decisions", decisions),
    section("Active rules", rules),
    section("Active files", activeFiles),
  ].join("\n");
}
