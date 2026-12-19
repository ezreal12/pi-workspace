import { describe, it, expect, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// readAllLifeline is mocked so tests are fully isolated from the filesystem.
// vi.hoisted ensures the variable is initialised before vi.mock hoisting.
// ---------------------------------------------------------------------------
const { mockReadAllLifeline } = vi.hoisted(() => ({
  mockReadAllLifeline: vi.fn<[], Promise<Record<string, string>>>(),
}));

vi.mock("../lifeline/io.js", () => ({
  readAllLifeline: mockReadAllLifeline,
}));

import {
  applyCompactionGuardian,
  buildPreservedContext,
  registerCompactionGuardian,
} from "./compaction-guardian.js";
import type {
  SessionBeforeCompactEvent,
  ExtensionAPI,
} from "@earendil-works/pi-coding-agent";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeEvent(
  overrides: Partial<SessionBeforeCompactEvent> = {},
): SessionBeforeCompactEvent {
  return {
    type: "session_before_compact",
    preparation: {
      firstKeptEntryId: "entry-1",
      messagesToSummarize: [],
      tokensBefore: 1000,
      previousSummary: undefined,
      ...((overrides.preparation ?? {}) as object),
    } as unknown as SessionBeforeCompactEvent["preparation"],
    branchEntries: [],
    customInstructions: undefined,
    signal: new AbortController().signal,
    ...overrides,
  } as SessionBeforeCompactEvent;
}

// ---------------------------------------------------------------------------
// buildPreservedContext (pure unit tests — no mocking needed)
// ---------------------------------------------------------------------------

describe("buildPreservedContext", () => {
  it("includes 'Critical Context' heading", async () => {
    const result = await buildPreservedContext(undefined, {});
    expect(result).toContain("Critical Context");
  });

  it("includes previous summary when provided", async () => {
    const result = await buildPreservedContext("old summary text", {});
    expect(result).toContain("Previous Summary");
    expect(result).toContain("old summary text");
  });

  it("omits Previous Summary section when previousSummary is undefined", async () => {
    const result = await buildPreservedContext(undefined, {});
    expect(result).not.toContain("Previous Summary");
  });

  it("omits Previous Summary section when previousSummary is empty string", async () => {
    const result = await buildPreservedContext("", {});
    expect(result).not.toContain("Previous Summary");
  });

  it("includes lifeline file names and contents", async () => {
    const lifeline = {
      "NOW.md": "working on auth feature",
      "decisions.log": "decided to use JWT",
    };
    const result = await buildPreservedContext(undefined, lifeline);
    expect(result).toContain("NOW.md");
    expect(result).toContain("working on auth feature");
    expect(result).toContain("decisions.log");
    expect(result).toContain("decided to use JWT");
  });

  it("shows '(no lifeline files found)' when lifeline is empty", async () => {
    const result = await buildPreservedContext(undefined, {});
    expect(result).toContain("(no lifeline files found)");
  });

  it("shows '(empty)' for a lifeline file with blank content", async () => {
    const result = await buildPreservedContext(undefined, { "NOW.md": "" });
    expect(result).toContain("(empty)");
  });

  it("includes both previousSummary and lifeline together", async () => {
    const lifeline = { "NOW.md": "current task" };
    const result = await buildPreservedContext("old summary", lifeline);
    expect(result).toContain("Critical Context");
    expect(result).toContain("Previous Summary");
    expect(result).toContain("old summary");
    expect(result).toContain("Lifeline Snapshot");
    expect(result).toContain("current task");
  });
});

// ---------------------------------------------------------------------------
// applyCompactionGuardian
// ---------------------------------------------------------------------------

describe("applyCompactionGuardian", () => {
  beforeEach(() => {
    mockReadAllLifeline.mockReset();
  });

  it("sets customInstructions containing 'Critical Context'", async () => {
    mockReadAllLifeline.mockResolvedValue({ "NOW.md": "some content" });
    const event = makeEvent();
    await applyCompactionGuardian(event);
    expect(event.customInstructions).toContain("Critical Context");
  });

  it("includes previousSummary from preparation", async () => {
    mockReadAllLifeline.mockResolvedValue({});
    const event = makeEvent({
      preparation: {
        firstKeptEntryId: "x",
        messagesToSummarize: [],
        tokensBefore: 500,
        previousSummary: "old summary",
      } as unknown as SessionBeforeCompactEvent["preparation"],
    });
    await applyCompactionGuardian(event);
    expect(event.customInstructions).toContain("Critical Context");
    expect(event.customInstructions).toContain("old summary");
  });

  it("includes lifeline file contents in customInstructions", async () => {
    mockReadAllLifeline.mockResolvedValue({
      "NOW.md": "working on feature X",
      "decisions.log": "use postgres",
    });
    const event = makeEvent();
    await applyCompactionGuardian(event);
    expect(event.customInstructions).toContain("NOW.md");
    expect(event.customInstructions).toContain("working on feature X");
    expect(event.customInstructions).toContain("decisions.log");
    expect(event.customInstructions).toContain("use postgres");
  });

  it("prepends to existing customInstructions without discarding them", async () => {
    mockReadAllLifeline.mockResolvedValue({});
    const event = makeEvent({ customInstructions: "original instructions" });
    await applyCompactionGuardian(event);
    expect(event.customInstructions).toContain("Critical Context");
    expect(event.customInstructions).toContain("original instructions");
    // Critical Context should appear before original instructions
    const ciIdx = event.customInstructions!.indexOf("Critical Context");
    const origIdx = event.customInstructions!.indexOf("original instructions");
    expect(ciIdx).toBeLessThan(origIdx);
  });

  it("works safely when lifeline returns empty object", async () => {
    mockReadAllLifeline.mockResolvedValue({});
    const event = makeEvent();
    await expect(applyCompactionGuardian(event)).resolves.toBeUndefined();
    expect(event.customInstructions).toContain("Critical Context");
    expect(event.customInstructions).toContain("(no lifeline files found)");
  });

  it("works safely when preparation has no previousSummary", async () => {
    mockReadAllLifeline.mockResolvedValue({});
    const event = makeEvent();
    await expect(applyCompactionGuardian(event)).resolves.toBeUndefined();
    expect(event.customInstructions).not.toContain("Previous Summary");
  });

  it("sets customInstructions when it was initially undefined", async () => {
    mockReadAllLifeline.mockResolvedValue({ "rules.md": "no grep" });
    const event = makeEvent({ customInstructions: undefined });
    await applyCompactionGuardian(event);
    expect(typeof event.customInstructions).toBe("string");
    expect(event.customInstructions!.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// registerCompactionGuardian — integration: verifies the handler is wired up
// ---------------------------------------------------------------------------

describe("registerCompactionGuardian", () => {
  beforeEach(() => {
    mockReadAllLifeline.mockReset();
  });

  it("registers a session_before_compact handler that mutates customInstructions", async () => {
    mockReadAllLifeline.mockResolvedValue({
      "NOW.md": "register test content",
    });

    let capturedHandler:
      | ((event: SessionBeforeCompactEvent) => Promise<void>)
      | null = null;

    const fakePi = {
      on: (
        eventName: string,
        handler: (event: SessionBeforeCompactEvent) => Promise<void>,
      ) => {
        if (eventName === "session_before_compact") {
          capturedHandler = handler;
        }
      },
    } as unknown as ExtensionAPI;

    registerCompactionGuardian(fakePi);

    expect(capturedHandler).not.toBeNull();

    const event = makeEvent({
      preparation: {
        firstKeptEntryId: "x",
        messagesToSummarize: [],
        tokensBefore: 1000,
        previousSummary: "old summary",
      } as unknown as SessionBeforeCompactEvent["preparation"],
    });

    await capturedHandler!(event);

    expect(event.customInstructions).toContain("Critical Context");
    expect(event.customInstructions).toContain("old summary");
    expect(event.customInstructions).toContain("register test content");
  });
});
