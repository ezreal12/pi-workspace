import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "fs/promises";
import os from "os";
import path from "path";
import type {
  ExtensionAPI,
  ToolResultEvent,
} from "@earendil-works/pi-coding-agent";
import { registerDecisionLogger } from "./decision-logger.js";

// ---------------------------------------------------------------------------
// Minimal fake ExtensionAPI: captures the "tool_result" handler
// ---------------------------------------------------------------------------
function makeApi() {
  let handler: ((event: ToolResultEvent) => Promise<void>) | undefined;

  const pi = {
    on(event: string, h: (e: ToolResultEvent) => Promise<void>) {
      if (event === "tool_result") handler = h;
    },
  } as unknown as ExtensionAPI;

  const fire = async (event: ToolResultEvent) => {
    if (!handler) throw new Error("handler not registered");
    await handler(event);
  };

  return { pi, fire };
}

// ---------------------------------------------------------------------------
// Helpers to build minimal ToolResultEvent objects
// ---------------------------------------------------------------------------
function makeWriteEvent(filePath: string, isError = false): ToolResultEvent {
  return {
    type: "tool_result",
    toolName: "write",
    toolCallId: "tc-write-1",
    input: { path: filePath, content: "hello" },
    content: [{ type: "text", text: "ok" }],
    isError,
    details: undefined,
  } as unknown as ToolResultEvent;
}

function makeEditEvent(filePath: string, isError = false): ToolResultEvent {
  return {
    type: "tool_result",
    toolName: "edit",
    toolCallId: "tc-edit-1",
    input: { path: filePath, edits: [] },
    content: [{ type: "text", text: "ok" }],
    isError,
    details: undefined,
  } as unknown as ToolResultEvent;
}

function makeReadEvent(filePath: string): ToolResultEvent {
  return {
    type: "tool_result",
    toolName: "read",
    toolCallId: "tc-read-1",
    input: { path: filePath },
    content: [{ type: "text", text: "content" }],
    isError: false,
    details: undefined,
  } as unknown as ToolResultEvent;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
let tmpDir: string;
let logPath: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "decision-logger-test-"));
  logPath = path.join(tmpDir, "decisions.log");
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe("registerDecisionLogger", () => {
  it("write 이벤트 → decisions.log에 줄 추가", async () => {
    const { pi, fire } = makeApi();
    registerDecisionLogger(pi, logPath);

    await fire(makeWriteEvent("src/foo.ts"));

    const content = await fs.readFile(logPath, "utf8");
    expect(content.trim()).not.toBe("");
    const lines = content.trim().split("\n");
    expect(lines).toHaveLength(1);
  });

  it("edit 이벤트 → decisions.log에 줄 추가", async () => {
    const { pi, fire } = makeApi();
    registerDecisionLogger(pi, logPath);

    await fire(makeEditEvent("src/bar.ts"));

    const content = await fs.readFile(logPath, "utf8");
    expect(content.trim()).not.toBe("");
    const lines = content.trim().split("\n");
    expect(lines).toHaveLength(1);
  });

  it("로그 줄 형식: ISO8601 | intent | filepath", async () => {
    const { pi, fire } = makeApi();
    registerDecisionLogger(pi, logPath);

    const before = Date.now();
    await fire(makeWriteEvent("src/target.ts"));
    const after = Date.now();

    const content = await fs.readFile(logPath, "utf8");
    const line = content.trim();

    // 형식 검증: "<ISO8601> | edit | src/target.ts"
    const parts = line.split(" | ");
    expect(parts).toHaveLength(3);

    const [ts, intent, filePath] = parts;
    // ISO8601 파싱 가능 여부
    const parsed = Date.parse(ts);
    expect(isNaN(parsed)).toBe(false);
    expect(parsed).toBeGreaterThanOrEqual(before);
    expect(parsed).toBeLessThanOrEqual(after);

    expect(intent).toBe("edit");
    expect(filePath).toBe("src/target.ts");
  });

  it("isError=true 이벤트 → 기록하지 않음", async () => {
    const { pi, fire } = makeApi();
    registerDecisionLogger(pi, logPath);

    await fire(makeWriteEvent("src/failed.ts", true));
    await fire(makeEditEvent("src/failed2.ts", true));

    // 파일이 생성되지 않거나 비어 있어야 함
    const content = await fs.readFile(logPath, "utf8").catch(() => "");
    expect(content.trim()).toBe("");
  });

  it("다른 도구 (read) → 기록하지 않음", async () => {
    const { pi, fire } = makeApi();
    registerDecisionLogger(pi, logPath);

    await fire(makeReadEvent("src/read-only.ts"));

    const content = await fs.readFile(logPath, "utf8").catch(() => "");
    expect(content.trim()).toBe("");
  });

  it("여러 이벤트 → 각각 한 줄씩 추가", async () => {
    const { pi, fire } = makeApi();
    registerDecisionLogger(pi, logPath);

    await fire(makeWriteEvent("a.ts"));
    await fire(makeEditEvent("b.ts"));
    await fire(makeReadEvent("c.ts")); // 무시됨
    await fire(makeWriteEvent("d.ts", true)); // 에러 → 무시됨
    await fire(makeEditEvent("e.ts"));

    const content = await fs.readFile(logPath, "utf8");
    const lines = content.trim().split("\n");
    expect(lines).toHaveLength(3); // a.ts, b.ts, e.ts

    expect(lines[0]).toContain("a.ts");
    expect(lines[1]).toContain("b.ts");
    expect(lines[2]).toContain("e.ts");
  });

  it("200줄 초과 시 최근 200줄만 유지", async () => {
    const { pi, fire } = makeApi();
    registerDecisionLogger(pi, logPath);

    // 201개 write 이벤트 발생
    for (let i = 0; i < 201; i++) {
      await fire(makeWriteEvent(`file-${i}.ts`));
    }

    const content = await fs.readFile(logPath, "utf8");
    const lines = content.trim().split("\n").filter(Boolean);
    expect(lines.length).toBeLessThanOrEqual(200);

    // 마지막 줄은 file-200.ts를 포함해야 함
    expect(lines[lines.length - 1]).toContain("file-200.ts");
  });
});
