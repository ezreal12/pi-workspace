import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs/promises";
import os from "os";
import path from "path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerFilesTracker } from "./files-tracker.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type ToolResultHandler = (event: ToolResultEvent) => Promise<void> | void;

interface ToolResultEvent {
  type: "tool_result";
  toolCallId: string;
  toolName: string;
  input: Record<string, unknown>;
  isError: boolean;
}

function makeFakePi(): {
  pi: ExtensionAPI;
  triggerToolResult: (event: ToolResultEvent) => Promise<void>;
} {
  let captured: ToolResultHandler | undefined;

  const pi = {
    on: vi.fn((eventName: string, handler: unknown) => {
      if (eventName === "tool_result") {
        captured = handler as ToolResultHandler;
      }
    }),
  } as unknown as ExtensionAPI;

  return {
    pi,
    triggerToolResult: async (event) => {
      if (!captured) throw new Error("no tool_result handler registered");
      await captured(event);
    },
  };
}

function makeEvent(
  toolName: string,
  inputKey: "path" | "file_path",
  filePath: string,
  isError = false,
): ToolResultEvent {
  return {
    type: "tool_result",
    toolCallId: "test-id",
    toolName,
    input: { [inputKey]: filePath },
    isError,
  };
}

async function parseActiveFiles(
  filePath: string,
): Promise<Map<string, number>> {
  let content: string;
  try {
    content = await fs.readFile(filePath, "utf8");
  } catch {
    return new Map();
  }
  const map = new Map<string, number>();
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const tab = trimmed.indexOf("\t");
    if (tab === -1) continue;
    const ts = Number(trimmed.slice(0, tab));
    const fp = trimmed.slice(tab + 1);
    if (!isNaN(ts) && fp) map.set(fp, ts);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Test setup
// ---------------------------------------------------------------------------

let tmpDir: string;
let activeFilesPath: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "files-tracker-test-"));
  activeFilesPath = path.join(tmpDir, "active-files.md");
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("registerFilesTracker — registration", () => {
  it("registers a tool_result handler on pi", () => {
    const { pi } = makeFakePi();
    registerFilesTracker(pi, activeFilesPath);
    expect(pi.on).toHaveBeenCalledWith("tool_result", expect.any(Function));
  });
});

describe("registerFilesTracker — read/edit/write events", () => {
  it("tracks a 'read' event with 'path' key", async () => {
    const { pi, triggerToolResult } = makeFakePi();
    registerFilesTracker(pi, activeFilesPath);

    await triggerToolResult(makeEvent("read", "path", "src/index.ts"));

    const map = await parseActiveFiles(activeFilesPath);
    expect(map.has("src/index.ts")).toBe(true);
  });

  it("tracks an 'edit' event with 'file_path' key", async () => {
    const { pi, triggerToolResult } = makeFakePi();
    registerFilesTracker(pi, activeFilesPath);

    await triggerToolResult(makeEvent("edit", "file_path", "src/util/foo.ts"));

    const map = await parseActiveFiles(activeFilesPath);
    expect(map.has("src/util/foo.ts")).toBe(true);
  });

  it("tracks a 'write' event", async () => {
    const { pi, triggerToolResult } = makeFakePi();
    registerFilesTracker(pi, activeFilesPath);

    await triggerToolResult(makeEvent("write", "file_path", "src/new.ts"));

    const map = await parseActiveFiles(activeFilesPath);
    expect(map.has("src/new.ts")).toBe(true);
  });
});

describe("registerFilesTracker — isError guard", () => {
  it("does NOT update active-files.md when isError=true", async () => {
    const { pi, triggerToolResult } = makeFakePi();
    registerFilesTracker(pi, activeFilesPath);

    await triggerToolResult(
      makeEvent("read", "path", "src/index.ts", /* isError= */ true),
    );

    const map = await parseActiveFiles(activeFilesPath);
    expect(map.has("src/index.ts")).toBe(false);
  });
});

describe("registerFilesTracker — non-file tools", () => {
  it("does NOT update active-files.md for a 'bash' event", async () => {
    const { pi, triggerToolResult } = makeFakePi();
    registerFilesTracker(pi, activeFilesPath);

    await triggerToolResult({
      type: "tool_result",
      toolCallId: "bash-id",
      toolName: "bash",
      input: { command: "ls -la" },
      isError: false,
    });

    const map = await parseActiveFiles(activeFilesPath);
    expect(map.size).toBe(0);
  });

  it("does NOT update active-files.md for a 'mcp_tool' event", async () => {
    const { pi, triggerToolResult } = makeFakePi();
    registerFilesTracker(pi, activeFilesPath);

    await triggerToolResult({
      type: "tool_result",
      toolCallId: "mcp-id",
      toolName: "mcp_tool",
      input: { something: "value" },
      isError: false,
    });

    const map = await parseActiveFiles(activeFilesPath);
    expect(map.size).toBe(0);
  });
});

describe("registerFilesTracker — duplicate file updates", () => {
  it("keeps only the latest timestamp when the same file is tracked multiple times", async () => {
    const { pi, triggerToolResult } = makeFakePi();
    registerFilesTracker(pi, activeFilesPath);

    const NOW = 1_700_000_000_000;
    const dateSpy = vi.spyOn(Date, "now").mockReturnValueOnce(NOW);

    await triggerToolResult(makeEvent("read", "path", "src/index.ts"));

    dateSpy.mockReturnValueOnce(NOW + 5_000);
    await triggerToolResult(makeEvent("edit", "path", "src/index.ts"));

    const map = await parseActiveFiles(activeFilesPath);
    expect(map.size).toBe(1);
    expect(map.get("src/index.ts")).toBe(NOW + 5_000);
  });
});

describe("registerFilesTracker — TTL expiry", () => {
  it("removes entries older than 30 minutes when a new event arrives", async () => {
    const { pi, triggerToolResult } = makeFakePi();
    registerFilesTracker(pi, activeFilesPath);

    const OLD_TS = 1_700_000_000_000;
    const NEW_TS = OLD_TS + 31 * 60_000; // 31 minutes later

    // First event — old timestamp
    vi.spyOn(Date, "now").mockReturnValueOnce(OLD_TS);
    await triggerToolResult(makeEvent("read", "path", "src/old.ts"));

    // Second event — 31 minutes later, should evict src/old.ts
    vi.spyOn(Date, "now").mockReturnValueOnce(NEW_TS);
    await triggerToolResult(makeEvent("read", "path", "src/new.ts"));

    const map = await parseActiveFiles(activeFilesPath);
    expect(map.has("src/old.ts")).toBe(false);
    expect(map.has("src/new.ts")).toBe(true);
  });

  it("keeps entries within the 30-minute window", async () => {
    const { pi, triggerToolResult } = makeFakePi();
    registerFilesTracker(pi, activeFilesPath);

    const BASE_TS = 1_700_000_000_000;
    const RECENT_TS = BASE_TS + 29 * 60_000; // 29 minutes — still within TTL

    vi.spyOn(Date, "now").mockReturnValueOnce(BASE_TS);
    await triggerToolResult(makeEvent("read", "path", "src/recent.ts"));

    vi.spyOn(Date, "now").mockReturnValueOnce(RECENT_TS);
    await triggerToolResult(makeEvent("read", "path", "src/another.ts"));

    const map = await parseActiveFiles(activeFilesPath);
    expect(map.has("src/recent.ts")).toBe(true);
    expect(map.has("src/another.ts")).toBe(true);
  });
});
