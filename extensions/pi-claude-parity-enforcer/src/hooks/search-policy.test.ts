import { describe, it, expect, vi } from "vitest";
import { detectForbiddenSearch } from "../util/bash-parse.js";
import { registerSearchPolicy } from "./search-policy.js";
import type {
  ExtensionAPI,
  ToolCallEvent,
  ToolCallEventResult,
} from "@earendil-works/pi-coding-agent";

// ---------------------------------------------------------------------------
// Unit tests via detectForbiddenSearch (no fake pi needed)
// ---------------------------------------------------------------------------

describe("detectForbiddenSearch — block cases", () => {
  it("grep -r foo .", () => {
    const v = detectForbiddenSearch("grep -r foo .");
    expect(v.kind).toBe("forbidden");
  });

  it("cat x | rg foo", () => {
    const v = detectForbiddenSearch("cat x | rg foo");
    expect(v.kind).toBe("forbidden");
    expect((v as { kind: "forbidden"; tool: string }).tool).toBe("rg");
  });

  it("awk '/foo/'", () => {
    const v = detectForbiddenSearch("awk '/foo/' file.txt");
    expect(v.kind).toBe("forbidden");
    expect((v as { kind: "forbidden"; tool: string }).tool).toBe("awk");
  });

  it("bare grep returns tool name in verdict", () => {
    const v = detectForbiddenSearch("grep pattern src/");
    expect(v.kind).toBe("forbidden");
    expect((v as { kind: "forbidden"; tool: string }).tool).toBe("grep");
  });
});

describe("detectForbiddenSearch — allow cases", () => {
  it('rg --literal "EXX-1234"', () => {
    expect(detectForbiddenSearch('rg --literal "EXX-1234" .')).toEqual({
      kind: "rg-literal",
    });
  });

  it("rg -F for fixed string", () => {
    expect(detectForbiddenSearch("rg -F 'EXX-1234' src/")).toEqual({
      kind: "rg-literal",
    });
  });

  it("ls -la", () => {
    expect(detectForbiddenSearch("ls -la")).toEqual({ kind: "ok" });
  });

  it("echo hello", () => {
    expect(detectForbiddenSearch("echo hello")).toEqual({ kind: "ok" });
  });
});

// ---------------------------------------------------------------------------
// Integration tests via fake pi.on — tests registerSearchPolicy wiring
// ---------------------------------------------------------------------------

type ToolCallHandler = (
  event: ToolCallEvent,
  ctx: never,
) => ToolCallEventResult | void;

function makeFakePi(): {
  pi: ExtensionAPI;
  triggerToolCall: (event: ToolCallEvent) => ToolCallEventResult | void;
} {
  let captured: ToolCallHandler | undefined;

  const pi = {
    on: vi.fn((eventName: string, handler: unknown) => {
      if (eventName === "tool_call") {
        captured = handler as ToolCallHandler;
      }
    }),
  } as unknown as ExtensionAPI;

  return {
    pi,
    triggerToolCall: (event) => {
      if (!captured) throw new Error("no tool_call handler registered");
      return captured(event, undefined as never);
    },
  };
}

function bashEvent(command: string): ToolCallEvent {
  return {
    type: "tool_call",
    toolName: "bash",
    toolCallId: "test-id",
    input: { command },
  } as ToolCallEvent;
}

describe("registerSearchPolicy — via fake pi", () => {
  it("registers a tool_call handler", () => {
    const { pi } = makeFakePi();
    registerSearchPolicy(pi);
    expect(pi.on).toHaveBeenCalledWith("tool_call", expect.any(Function));
  });

  it("blocks grep -r foo . and includes tool name in reason", () => {
    const { pi, triggerToolCall } = makeFakePi();
    registerSearchPolicy(pi);

    const result = triggerToolCall(bashEvent("grep -r foo ."));
    expect(result?.block).toBe(true);
    expect(result?.reason).toContain("grep");
  });

  it("blocks cat x | rg foo and includes tool name in reason", () => {
    const { pi, triggerToolCall } = makeFakePi();
    registerSearchPolicy(pi);

    const result = triggerToolCall(bashEvent("cat x | rg foo"));
    expect(result?.block).toBe(true);
    expect(result?.reason).toContain("rg");
  });

  it("blocks awk '/foo/'", () => {
    const { pi, triggerToolCall } = makeFakePi();
    registerSearchPolicy(pi);

    const result = triggerToolCall(bashEvent("awk '/foo/' file.txt"));
    expect(result?.block).toBe(true);
    expect(result?.reason).toContain("awk");
  });

  it('allows rg --literal "EXX-1234" (returns undefined)', () => {
    const { pi, triggerToolCall } = makeFakePi();
    registerSearchPolicy(pi);

    const result = triggerToolCall(bashEvent('rg --literal "EXX-1234" .'));
    expect(result).toBeUndefined();
  });

  it("allows ls -la (returns undefined)", () => {
    const { pi, triggerToolCall } = makeFakePi();
    registerSearchPolicy(pi);

    const result = triggerToolCall(bashEvent("ls -la"));
    expect(result).toBeUndefined();
  });

  it("allows echo hello (returns undefined)", () => {
    const { pi, triggerToolCall } = makeFakePi();
    registerSearchPolicy(pi);

    const result = triggerToolCall(bashEvent("echo hello"));
    expect(result).toBeUndefined();
  });

  it("ignores non-bash tool_call events (returns undefined)", () => {
    const { pi, triggerToolCall } = makeFakePi();
    registerSearchPolicy(pi);

    const readEvent: ToolCallEvent = {
      type: "tool_call",
      toolName: "read",
      toolCallId: "test-id-2",
      input: { file_path: "/foo/bar.ts" },
    } as unknown as ToolCallEvent;

    const result = triggerToolCall(readEvent);
    expect(result).toBeUndefined();
  });

  it("block reason mentions semantic tool alternatives", () => {
    const { pi, triggerToolCall } = makeFakePi();
    registerSearchPolicy(pi);

    const result = triggerToolCall(bashEvent("grep pattern src/"));
    expect(result?.reason).toContain("serena_find_symbol");
    expect(result?.reason).toContain("claude_context_search");
    expect(result?.reason).toContain("codegraph_query");
  });
});
