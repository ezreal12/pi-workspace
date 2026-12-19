import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs/promises";
import os from "os";
import path from "path";
import type {
  ExtensionAPI,
  SessionStartEvent,
} from "@earendil-works/pi-coding-agent";
import { registerResumeHandler } from "./resume-handler.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type SessionStartHandler = (event: SessionStartEvent) => Promise<void> | void;

function makeFakePi(): {
  pi: ExtensionAPI;
  triggerSessionStart: (event: SessionStartEvent) => Promise<void>;
} {
  let captured: SessionStartHandler | undefined;

  const pi = {
    on: vi.fn((eventName: string, handler: unknown) => {
      if (eventName === "session_start") {
        captured = handler as SessionStartHandler;
      }
    }),
  } as unknown as ExtensionAPI;

  return {
    pi,
    triggerSessionStart: async (event) => {
      if (!captured) throw new Error("no session_start handler registered");
      await captured(event);
    },
  };
}

function resumeEvent(previousSessionFile?: string): SessionStartEvent {
  return {
    type: "session_start",
    reason: "resume",
    previousSessionFile,
  } as SessionStartEvent;
}

function startupEvent(): SessionStartEvent {
  return {
    type: "session_start",
    reason: "startup",
  } as SessionStartEvent;
}

// ---------------------------------------------------------------------------
// Test setup: isolated temp dirs for each test
// ---------------------------------------------------------------------------

let tmpDir: string;
let nowPath: string;
let decisionsPath: string;

// Create all 4 required lifeline files so verifyLifelineFiles() returns true
async function createLifelineFiles(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "NOW.md"), "", "utf8");
  await fs.writeFile(path.join(dir, "decisions.log"), "", "utf8");
  await fs.writeFile(path.join(dir, "rules.md"), "", "utf8");
  await fs.writeFile(path.join(dir, "active-files.md"), "", "utf8");
}

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "resume-handler-test-"));
  nowPath = path.join(tmpDir, "NOW.md");
  decisionsPath = path.join(tmpDir, "decisions.log");
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("registerResumeHandler — registration", () => {
  it("registers a session_start handler", () => {
    const { pi } = makeFakePi();
    registerResumeHandler(pi, { nowPath, decisionsPath });
    expect(pi.on).toHaveBeenCalledWith("session_start", expect.any(Function));
  });
});

describe("registerResumeHandler — startup event ignored", () => {
  it("does not write to NOW.md for startup events", async () => {
    const { pi, triggerSessionStart } = makeFakePi();
    registerResumeHandler(pi, { nowPath, decisionsPath });

    await triggerSessionStart(startupEvent());

    // nowPath should not have been created
    await expect(fs.access(nowPath)).rejects.toThrow();
  });

  it("does not write to NOW.md for 'new' events", async () => {
    const { pi, triggerSessionStart } = makeFakePi();
    registerResumeHandler(pi, { nowPath, decisionsPath });

    await triggerSessionStart({
      type: "session_start",
      reason: "new",
    } as SessionStartEvent);

    await expect(fs.access(nowPath)).rejects.toThrow();
  });
});

describe("registerResumeHandler — resume with healthy lifeline", () => {
  it("writes RESUME: session restored to NOW.md", async () => {
    // All 4 lifeline files must exist for verifyLifelineFiles() to return true.
    // We mock it to avoid dependency on the module-level LIFELINE_DIR constant.
    const io = await import("../lifeline/io.js");
    vi.spyOn(io, "verifyLifelineFiles").mockResolvedValue(true);

    const { pi, triggerSessionStart } = makeFakePi();
    registerResumeHandler(pi, { nowPath, decisionsPath });

    await triggerSessionStart(resumeEvent("session-2026-05-09.json"));

    const content = await fs.readFile(nowPath, "utf8");
    expect(content).toContain(
      "RESUME: session restored from session-2026-05-09.json",
    );
  });

  it("uses 'previous session' fallback when previousSessionFile is absent", async () => {
    const io = await import("../lifeline/io.js");
    vi.spyOn(io, "verifyLifelineFiles").mockResolvedValue(true);

    const { pi, triggerSessionStart } = makeFakePi();
    registerResumeHandler(pi, { nowPath, decisionsPath });

    await triggerSessionStart(resumeEvent());

    const content = await fs.readFile(nowPath, "utf8");
    expect(content).toContain("session restored from previous session");
  });

  it("also writes ACTION: refresh MCP indexers hint to NOW.md", async () => {
    const io = await import("../lifeline/io.js");
    vi.spyOn(io, "verifyLifelineFiles").mockResolvedValue(true);

    const { pi, triggerSessionStart } = makeFakePi();
    registerResumeHandler(pi, { nowPath, decisionsPath });

    await triggerSessionStart(resumeEvent("prev.json"));

    const content = await fs.readFile(nowPath, "utf8");
    expect(content).toContain(
      "ACTION: refresh MCP indexers (serena, claude_context, codegraph)",
    );
  });

  it("does NOT write to decisions log when lifeline is healthy", async () => {
    const io = await import("../lifeline/io.js");
    vi.spyOn(io, "verifyLifelineFiles").mockResolvedValue(true);

    const { pi, triggerSessionStart } = makeFakePi();
    registerResumeHandler(pi, { nowPath, decisionsPath });

    await triggerSessionStart(resumeEvent("prev.json"));

    // decisionsPath should not be touched during a healthy resume
    await expect(fs.access(decisionsPath)).rejects.toThrow();
  });
});

describe("registerResumeHandler — resume with missing lifeline files", () => {
  it("writes RESUME: lifeline files missing, reinitializing to NOW.md", async () => {
    const io = await import("../lifeline/io.js");
    vi.spyOn(io, "verifyLifelineFiles").mockResolvedValue(false);
    // ensureLifelineDir creates the dir; we create it so appendLine can write
    vi.spyOn(io, "ensureLifelineDir").mockResolvedValue(undefined);
    await fs.mkdir(tmpDir, { recursive: true });

    const { pi, triggerSessionStart } = makeFakePi();
    registerResumeHandler(pi, { nowPath, decisionsPath });

    await triggerSessionStart(resumeEvent());

    const content = await fs.readFile(nowPath, "utf8");
    expect(content).toContain("RESUME: lifeline files missing, reinitializing");
  });

  it("writes resume-reinit entry to decisions log", async () => {
    const io = await import("../lifeline/io.js");
    vi.spyOn(io, "verifyLifelineFiles").mockResolvedValue(false);
    vi.spyOn(io, "ensureLifelineDir").mockResolvedValue(undefined);
    await fs.mkdir(tmpDir, { recursive: true });

    const { pi, triggerSessionStart } = makeFakePi();
    registerResumeHandler(pi, { nowPath, decisionsPath });

    await triggerSessionStart(resumeEvent());

    const decisions = await fs.readFile(decisionsPath, "utf8");
    expect(decisions).toContain("resume-reinit");
  });

  it("also writes ACTION: refresh MCP indexers hint to NOW.md on reinit", async () => {
    const io = await import("../lifeline/io.js");
    vi.spyOn(io, "verifyLifelineFiles").mockResolvedValue(false);
    vi.spyOn(io, "ensureLifelineDir").mockResolvedValue(undefined);
    await fs.mkdir(tmpDir, { recursive: true });

    const { pi, triggerSessionStart } = makeFakePi();
    registerResumeHandler(pi, { nowPath, decisionsPath });

    await triggerSessionStart(resumeEvent());

    const content = await fs.readFile(nowPath, "utf8");
    expect(content).toContain(
      "ACTION: refresh MCP indexers (serena, claude_context, codegraph)",
    );
  });

  it("calls ensureLifelineDir when lifeline is missing", async () => {
    const io = await import("../lifeline/io.js");
    vi.spyOn(io, "verifyLifelineFiles").mockResolvedValue(false);
    const ensureSpy = vi
      .spyOn(io, "ensureLifelineDir")
      .mockResolvedValue(undefined);
    await fs.mkdir(tmpDir, { recursive: true });

    const { pi, triggerSessionStart } = makeFakePi();
    registerResumeHandler(pi, { nowPath, decisionsPath });

    await triggerSessionStart(resumeEvent());

    expect(ensureSpy).toHaveBeenCalledOnce();
  });
});

describe("registerResumeHandler — timestamp format", () => {
  it("records an ISO 8601 timestamp in NOW.md", async () => {
    const io = await import("../lifeline/io.js");
    vi.spyOn(io, "verifyLifelineFiles").mockResolvedValue(true);

    const { pi, triggerSessionStart } = makeFakePi();
    registerResumeHandler(pi, { nowPath, decisionsPath });

    await triggerSessionStart(resumeEvent());

    const content = await fs.readFile(nowPath, "utf8");
    // ISO 8601: e.g. 2026-05-09T12:34:56.789Z
    expect(content).toMatch(/\[\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d+Z\]/);
  });
});
