import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs/promises";
import os from "os";
import path from "path";
import type {
  ExtensionAPI,
  ToolResultEvent,
  BeforeAgentStartEvent,
} from "@earendil-works/pi-coding-agent";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type ToolResultHandler = (event: ToolResultEvent) => Promise<void> | void;
type BeforeAgentStartHandler = (
  event: BeforeAgentStartEvent,
) => { systemPrompt?: string } | void;

function makeFakePi(): {
  pi: ExtensionAPI;
  triggerToolResult: (event: ToolResultEvent) => Promise<void>;
  triggerBeforeAgentStart: (
    event: BeforeAgentStartEvent,
  ) => { systemPrompt?: string } | void;
} {
  const handlers: Record<string, unknown[]> = {};

  const pi = {
    on: vi.fn((eventName: string, handler: unknown) => {
      if (!handlers[eventName]) handlers[eventName] = [];
      handlers[eventName].push(handler);
    }),
  } as unknown as ExtensionAPI;

  return {
    pi,
    triggerToolResult: async (event: ToolResultEvent) => {
      const list = (handlers["tool_result"] ?? []) as ToolResultHandler[];
      for (const h of list) await h(event);
    },
    triggerBeforeAgentStart: (event: BeforeAgentStartEvent) => {
      const list = (handlers["before_agent_start"] ??
        []) as BeforeAgentStartHandler[];
      for (const h of list) {
        const result = h(event);
        if (result) return result;
      }
    },
  };
}

function toolResultEvent(toolName: string, isError: boolean): ToolResultEvent {
  return {
    type: "tool_result",
    toolCallId: "test-id",
    toolName,
    input: {},
    content: [],
    isError,
    details: undefined,
  } as unknown as ToolResultEvent;
}

function beforeAgentStartEvent(systemPrompt: string): BeforeAgentStartEvent {
  return {
    type: "before_agent_start",
    prompt: "test prompt",
    systemPrompt,
    systemPromptOptions: {} as BeforeAgentStartEvent["systemPromptOptions"],
  };
}

// ---------------------------------------------------------------------------
// Setup / teardown for file-based tests
// ---------------------------------------------------------------------------

let tmpDir: string;
let decisionsPath: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-health-test-"));
  decisionsPath = path.join(tmpDir, "decisions.log");
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Import after helpers (top-level await safe in ESM vitest)
// ---------------------------------------------------------------------------

const { registerMcpHealth } = await import("./mcp-health.js");

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("registerMcpHealth — tool_result tracking", () => {
  it("serena_ 도구 isError=true 3회 → decisions.log에 기록", async () => {
    const { pi, triggerToolResult } = makeFakePi();
    registerMcpHealth(pi, { decisionsPath, failThreshold: 3 });

    await triggerToolResult(toolResultEvent("serena_find_symbol", true));
    await triggerToolResult(toolResultEvent("serena_find_symbol", true));
    await triggerToolResult(toolResultEvent("serena_find_symbol", true));

    const content = await fs.readFile(decisionsPath, "utf8");
    expect(content).toContain("mcp-degraded");
    expect(content).toContain("serena_find_symbol");
    expect(content).toContain("failed 3x");
  });

  it("3회 미만 실패 → decisions.log 기록 안 함", async () => {
    const { pi, triggerToolResult } = makeFakePi();
    registerMcpHealth(pi, { decisionsPath, failThreshold: 3 });

    await triggerToolResult(toolResultEvent("serena_find_symbol", true));
    await triggerToolResult(toolResultEvent("serena_find_symbol", true));

    let exists = true;
    try {
      await fs.access(decisionsPath);
    } catch {
      exists = false;
    }
    expect(exists).toBe(false);
  });

  it("성공 후 실패 카운트 리셋 — 리셋 후 2회 실패는 기록 안 함", async () => {
    const { pi, triggerToolResult } = makeFakePi();
    registerMcpHealth(pi, { decisionsPath, failThreshold: 3 });

    await triggerToolResult(toolResultEvent("serena_find_symbol", true));
    await triggerToolResult(toolResultEvent("serena_find_symbol", true));
    // 성공 → 카운트 0으로 리셋
    await triggerToolResult(toolResultEvent("serena_find_symbol", false));
    await triggerToolResult(toolResultEvent("serena_find_symbol", true));
    await triggerToolResult(toolResultEvent("serena_find_symbol", true));

    let exists = true;
    try {
      await fs.access(decisionsPath);
    } catch {
      exists = false;
    }
    expect(exists).toBe(false);
  });

  it("claude_context_ 도구도 추적됨", async () => {
    const { pi, triggerToolResult } = makeFakePi();
    registerMcpHealth(pi, { decisionsPath, failThreshold: 3 });

    await triggerToolResult(toolResultEvent("claude_context_search", true));
    await triggerToolResult(toolResultEvent("claude_context_search", true));
    await triggerToolResult(toolResultEvent("claude_context_search", true));

    const content = await fs.readFile(decisionsPath, "utf8");
    expect(content).toContain("claude_context_search");
  });

  it("codegraph_ 도구도 추적됨", async () => {
    const { pi, triggerToolResult } = makeFakePi();
    registerMcpHealth(pi, { decisionsPath, failThreshold: 3 });

    await triggerToolResult(toolResultEvent("codegraph_query", true));
    await triggerToolResult(toolResultEvent("codegraph_query", true));
    await triggerToolResult(toolResultEvent("codegraph_query", true));

    const content = await fs.readFile(decisionsPath, "utf8");
    expect(content).toContain("codegraph_query");
  });

  it("무관한 도구 (bash) → 무시, 기록 안 함", async () => {
    const { pi, triggerToolResult } = makeFakePi();
    registerMcpHealth(pi, { decisionsPath, failThreshold: 3 });

    await triggerToolResult(toolResultEvent("bash", true));
    await triggerToolResult(toolResultEvent("bash", true));
    await triggerToolResult(toolResultEvent("bash", true));

    let exists = true;
    try {
      await fs.access(decisionsPath);
    } catch {
      exists = false;
    }
    expect(exists).toBe(false);
  });

  it("무관한 도구 (read) → 무시", async () => {
    const { pi, triggerToolResult } = makeFakePi();
    registerMcpHealth(pi, { decisionsPath, failThreshold: 3 });

    await triggerToolResult(toolResultEvent("read", true));
    await triggerToolResult(toolResultEvent("read", true));
    await triggerToolResult(toolResultEvent("read", true));

    let exists = true;
    try {
      await fs.access(decisionsPath);
    } catch {
      exists = false;
    }
    expect(exists).toBe(false);
  });
});

describe("registerMcpHealth — before_agent_start", () => {
  it("degraded 서버 있을 때 → systemPrompt에 'MCP Health' 포함", async () => {
    const { pi, triggerToolResult, triggerBeforeAgentStart } = makeFakePi();
    registerMcpHealth(pi, { decisionsPath, failThreshold: 3 });

    await triggerToolResult(toolResultEvent("serena_find_symbol", true));
    await triggerToolResult(toolResultEvent("serena_find_symbol", true));
    await triggerToolResult(toolResultEvent("serena_find_symbol", true));

    const result = triggerBeforeAgentStart(
      beforeAgentStartEvent("original prompt"),
    );

    expect(result?.systemPrompt).toContain("MCP Health");
    expect(result?.systemPrompt).toContain("serena_find_symbol");
    expect(result?.systemPrompt).toContain("original prompt");
  });

  it("degraded 서버 없을 때 → systemPrompt 그대로 (undefined 반환)", async () => {
    const { pi, triggerBeforeAgentStart } = makeFakePi();
    registerMcpHealth(pi, { decisionsPath, failThreshold: 3 });

    const result = triggerBeforeAgentStart(
      beforeAgentStartEvent("original prompt"),
    );

    expect(result).toBeUndefined();
  });

  it("2회 실패만 있을 때 → degraded 아니므로 systemPrompt 변경 없음", async () => {
    const { pi, triggerToolResult, triggerBeforeAgentStart } = makeFakePi();
    registerMcpHealth(pi, { decisionsPath, failThreshold: 3 });

    await triggerToolResult(toolResultEvent("serena_find_symbol", true));
    await triggerToolResult(toolResultEvent("serena_find_symbol", true));

    const result = triggerBeforeAgentStart(
      beforeAgentStartEvent("original prompt"),
    );

    expect(result).toBeUndefined();
  });

  it("degraded 서버가 원래 systemPrompt 뒤에 추가됨", async () => {
    const { pi, triggerToolResult, triggerBeforeAgentStart } = makeFakePi();
    registerMcpHealth(pi, { decisionsPath, failThreshold: 3 });

    await triggerToolResult(toolResultEvent("serena_find_symbol", true));
    await triggerToolResult(toolResultEvent("serena_find_symbol", true));
    await triggerToolResult(toolResultEvent("serena_find_symbol", true));

    const result = triggerBeforeAgentStart(beforeAgentStartEvent("ORIGINAL"));

    expect(result?.systemPrompt).toBeDefined();
    const sp = result!.systemPrompt!;
    expect(sp.indexOf("ORIGINAL")).toBeLessThan(sp.indexOf("MCP Health"));
  });

  it("여러 degraded 서버가 모두 나열됨", async () => {
    const { pi, triggerToolResult, triggerBeforeAgentStart } = makeFakePi();
    registerMcpHealth(pi, { decisionsPath, failThreshold: 3 });

    for (let i = 0; i < 3; i++) {
      await triggerToolResult(toolResultEvent("serena_find_symbol", true));
      await triggerToolResult(toolResultEvent("codegraph_query", true));
    }

    const result = triggerBeforeAgentStart(beforeAgentStartEvent("base"));

    expect(result?.systemPrompt).toContain("serena_find_symbol");
    expect(result?.systemPrompt).toContain("codegraph_query");
  });
});

describe("registerMcpHealth — 핸들러 등록 확인", () => {
  it("tool_result 핸들러를 등록함", () => {
    const { pi } = makeFakePi();
    registerMcpHealth(pi, { decisionsPath });
    expect(pi.on).toHaveBeenCalledWith("tool_result", expect.any(Function));
  });

  it("before_agent_start 핸들러를 등록함", () => {
    const { pi } = makeFakePi();
    registerMcpHealth(pi, { decisionsPath });
    expect(pi.on).toHaveBeenCalledWith(
      "before_agent_start",
      expect.any(Function),
    );
  });

  it("각 인스턴스가 독립적인 fails Map을 가짐 (상태 격리)", async () => {
    const {
      pi: pi1,
      triggerToolResult: trigger1,
      triggerBeforeAgentStart: bas1,
    } = makeFakePi();
    const { pi: pi2, triggerBeforeAgentStart: bas2 } = makeFakePi();

    registerMcpHealth(pi1, { decisionsPath, failThreshold: 3 });
    registerMcpHealth(pi2, { decisionsPath, failThreshold: 3 });

    // pi1에서만 3회 실패
    await trigger1(toolResultEvent("serena_find_symbol", true));
    await trigger1(toolResultEvent("serena_find_symbol", true));
    await trigger1(toolResultEvent("serena_find_symbol", true));

    // pi1은 degraded
    const result1 = bas1(beforeAgentStartEvent("base"));
    expect(result1?.systemPrompt).toContain("MCP Health");

    // pi2는 영향 없음
    const result2 = bas2(beforeAgentStartEvent("base"));
    expect(result2).toBeUndefined();
  });
});
