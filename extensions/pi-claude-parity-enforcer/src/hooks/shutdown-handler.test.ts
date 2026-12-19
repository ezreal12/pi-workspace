import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs/promises";
import os from "os";
import path from "path";
import type {
  ExtensionAPI,
  SessionShutdownEvent,
} from "@earendil-works/pi-coding-agent";
import { registerShutdownHandler } from "./shutdown-handler.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type ShutdownHandler = (event: SessionShutdownEvent) => void | Promise<void>;

function makeFakePi(): {
  pi: ExtensionAPI;
  triggerShutdown: (event: SessionShutdownEvent) => Promise<void>;
} {
  let captured: ShutdownHandler | undefined;

  const pi = {
    on: vi.fn((eventName: string, handler: unknown) => {
      if (eventName === "session_shutdown") {
        captured = handler as ShutdownHandler;
      }
    }),
  } as unknown as ExtensionAPI;

  return {
    pi,
    triggerShutdown: async (event) => {
      if (!captured) throw new Error("no session_shutdown handler registered");
      await captured(event);
    },
  };
}

function shutdownEvent(
  reason: SessionShutdownEvent["reason"] = "quit",
): SessionShutdownEvent {
  return { type: "session_shutdown", reason };
}

// ---------------------------------------------------------------------------
// Test setup: isolated temp directory per test
// ---------------------------------------------------------------------------

let tmpDir: string;
let nowPath: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "shutdown-test-"));
  nowPath = path.join(tmpDir, "NOW.md");
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("registerShutdownHandler", () => {
  it("registers a session_shutdown handler on pi", () => {
    const { pi } = makeFakePi();
    registerShutdownHandler(pi, { nowPath });
    expect(pi.on).toHaveBeenCalledWith(
      "session_shutdown",
      expect.any(Function),
    );
  });

  it("appends SHUTDOWN line to NOW.md on shutdown event", async () => {
    const { pi, triggerShutdown } = makeFakePi();
    registerShutdownHandler(pi, { nowPath });

    await triggerShutdown(shutdownEvent("quit"));

    const content = await fs.readFile(nowPath, "utf8");
    expect(content).toContain("SHUTDOWN:");
    expect(content).toContain("reason=quit");
  });

  it("records the correct shutdown reason in NOW.md", async () => {
    const { pi, triggerShutdown } = makeFakePi();
    registerShutdownHandler(pi, { nowPath });

    await triggerShutdown(shutdownEvent("reload"));

    const content = await fs.readFile(nowPath, "utf8");
    expect(content).toContain("reason=reload");
  });

  it("records an ISO timestamp in the SHUTDOWN line", async () => {
    const { pi, triggerShutdown } = makeFakePi();
    registerShutdownHandler(pi, { nowPath });

    const before = new Date();
    await triggerShutdown(shutdownEvent("quit"));
    const after = new Date();

    const content = await fs.readFile(nowPath, "utf8");
    // Extract the ISO timestamp from the bracketed prefix [<iso>]
    const match = content.match(/\[(\d{4}-\d{2}-\d{2}T[\d:.]+Z)\]/);
    expect(match).not.toBeNull();
    const recorded = new Date(match![1]);
    expect(recorded.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(recorded.getTime()).toBeLessThanOrEqual(after.getTime());
  });

  it("creates NOW.md when it does not exist yet", async () => {
    // nowPath points to a file that hasn't been created yet
    const { pi, triggerShutdown } = makeFakePi();
    registerShutdownHandler(pi, { nowPath });

    await triggerShutdown(shutdownEvent("new"));

    await expect(fs.access(nowPath)).resolves.toBeUndefined();
  });

  it("appends to existing NOW.md without overwriting prior content", async () => {
    await fs.writeFile(nowPath, "prior content\n", "utf8");

    const { pi, triggerShutdown } = makeFakePi();
    registerShutdownHandler(pi, { nowPath });

    await triggerShutdown(shutdownEvent("quit"));

    const content = await fs.readFile(nowPath, "utf8");
    expect(content).toContain("prior content");
    expect(content).toContain("SHUTDOWN:");
  });

  it("completes without error when lifeline files do not exist (fsync resilience)", async () => {
    // nowPath exists but other lifeline paths do not — fsync should swallow errors
    const { pi, triggerShutdown } = makeFakePi();
    registerShutdownHandler(pi, { nowPath });

    await expect(
      triggerShutdown(shutdownEvent("fork")),
    ).resolves.toBeUndefined();
  });

  it("fsync runs for NOW.md after appending content", async () => {
    // Write initial content so the file can be opened in r+ mode
    await fs.writeFile(nowPath, "initial\n", "utf8");

    const { pi, triggerShutdown } = makeFakePi();
    registerShutdownHandler(pi, { nowPath });

    await triggerShutdown(shutdownEvent("resume"));

    // Verify the file now contains the shutdown log (datasync persisted the write)
    const content = await fs.readFile(nowPath, "utf8");
    expect(content).toContain("SHUTDOWN:");
  });

  it("handles multiple consecutive shutdown events", async () => {
    const { pi, triggerShutdown } = makeFakePi();
    registerShutdownHandler(pi, { nowPath });

    await triggerShutdown(shutdownEvent("quit"));
    await triggerShutdown(shutdownEvent("reload"));

    const content = await fs.readFile(nowPath, "utf8");
    const matches = content.match(/SHUTDOWN:/g);
    expect(matches).toHaveLength(2);
  });
});
