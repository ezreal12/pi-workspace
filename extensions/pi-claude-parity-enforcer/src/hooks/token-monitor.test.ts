import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "fs/promises";
import os from "os";
import path from "path";

// ---------------------------------------------------------------------------
// We mock io.js so appendLine writes to our tmp nowPath,
// and paths.js so NOW_MD points there too.
// ---------------------------------------------------------------------------

let tmpDir: string;
let nowPath: string;

vi.mock("../lifeline/io.js", async () => {
  const actual =
    await vi.importActual<typeof import("../lifeline/io.js")>(
      "../lifeline/io.js",
    );
  return { ...actual };
});

vi.mock("../lifeline/paths.js", () => {
  return {
    get NOW_MD() {
      return nowPath;
    },
    get LIFELINE_DIR() {
      return path.dirname(nowPath);
    },
    get DECISIONS_LOG() {
      return path.join(path.dirname(nowPath), "decisions.log");
    },
    get RULES_MD() {
      return path.join(path.dirname(nowPath), "rules.md");
    },
    get ACTIVE_FILES_MD() {
      return path.join(path.dirname(nowPath), "active-files.md");
    },
  };
});

// Import AFTER mocks are registered
const { registerTokenMonitor } = await import("./token-monitor.js");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type ContextUsage = {
  tokens: number | null;
  contextWindow: number;
  percent: number | null;
};

function makeFakeCtx(usage: ContextUsage | undefined) {
  return {
    getContextUsage: () => usage,
  };
}

type TurnEndHandler = (event: unknown, ctx: unknown) => Promise<void>;

function makeFakePi(): {
  fakePi: { on: ReturnType<typeof vi.fn> };
  getHandler: () => TurnEndHandler | undefined;
} {
  let capturedHandler: TurnEndHandler | undefined;

  const fakePi = {
    on: vi.fn((_event: string, handler: unknown) => {
      capturedHandler = handler as TurnEndHandler;
    }),
  };

  return {
    fakePi: fakePi as unknown as { on: ReturnType<typeof vi.fn> },
    getHandler: () => capturedHandler,
  };
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "token-monitor-test-"));
  nowPath = path.join(tmpDir, "NOW.md");
  // Create an empty NOW.md so appendLine can write to it
  await fs.writeFile(nowPath, "", "utf8");
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("registerTokenMonitor", () => {
  it("registers a turn_end handler", () => {
    const { fakePi } = makeFakePi();
    registerTokenMonitor(fakePi as any);
    expect(fakePi.on).toHaveBeenCalledWith("turn_end", expect.any(Function));
  });

  it("does NOT write to NOW.md when usage is below 70%", async () => {
    const { fakePi, getHandler } = makeFakePi();
    registerTokenMonitor(fakePi as any, { nowPath });

    const fakeCtx = makeFakeCtx({
      tokens: 60_000,
      contextWindow: 200_000,
      percent: 30,
    });

    await getHandler()!({}, fakeCtx);

    const content = await fs.readFile(nowPath, "utf8");
    expect(content).toBe("");
  });

  it("writes HINT to NOW.md when usage is at 70% or above", async () => {
    const { fakePi, getHandler } = makeFakePi();
    registerTokenMonitor(fakePi as any, { nowPath });

    const fakeCtx = makeFakeCtx({
      tokens: 150_000,
      contextWindow: 200_000,
      percent: 75,
    });

    await getHandler()!({}, fakeCtx);

    const content = await fs.readFile(nowPath, "utf8");
    expect(content).toContain("HINT");
    expect(content).toContain("75%");
    expect(content).toContain("150000/200000");
    expect(content).toContain("consider /compact next turn");
  });

  it("writes HINT exactly at threshold boundary (70%)", async () => {
    const { fakePi, getHandler } = makeFakePi();
    registerTokenMonitor(fakePi as any, { nowPath });

    const fakeCtx = makeFakeCtx({
      tokens: 140_000,
      contextWindow: 200_000,
      percent: 70,
    });

    await getHandler()!({}, fakeCtx);

    const content = await fs.readFile(nowPath, "utf8");
    expect(content).toContain("HINT");
    expect(content).toContain("70%");
  });

  it("does NOT write a second time when triggered again (1회 한정)", async () => {
    const { fakePi, getHandler } = makeFakePi();
    registerTokenMonitor(fakePi as any, { nowPath });

    const fakeCtx = makeFakeCtx({
      tokens: 160_000,
      contextWindow: 200_000,
      percent: 80,
    });

    // First trigger — should write
    await getHandler()!({}, fakeCtx);
    const contentAfterFirst = await fs.readFile(nowPath, "utf8");
    expect(contentAfterFirst).toContain("HINT");

    // Second trigger — should NOT write again
    const fakeCtx2 = makeFakeCtx({
      tokens: 180_000,
      contextWindow: 200_000,
      percent: 90,
    });
    await getHandler()!({}, fakeCtx2);

    const contentAfterSecond = await fs.readFile(nowPath, "utf8");
    // The content should be the same as after the first trigger
    expect(contentAfterSecond).toBe(contentAfterFirst);
  });

  it("handles usage = undefined safely (no write, no throw)", async () => {
    const { fakePi, getHandler } = makeFakePi();
    registerTokenMonitor(fakePi as any, { nowPath });

    const fakeCtx = makeFakeCtx(undefined);

    await expect(getHandler()!({}, fakeCtx)).resolves.toBeUndefined();

    const content = await fs.readFile(nowPath, "utf8");
    expect(content).toBe("");
  });

  it("handles tokens = null safely (no write, no throw)", async () => {
    const { fakePi, getHandler } = makeFakePi();
    registerTokenMonitor(fakePi as any, { nowPath });

    const fakeCtx = makeFakeCtx({
      tokens: null,
      contextWindow: 200_000,
      percent: null,
    });

    await expect(getHandler()!({}, fakeCtx)).resolves.toBeUndefined();

    const content = await fs.readFile(nowPath, "utf8");
    expect(content).toBe("");
  });

  it("handles windowSize = 0 safely (no write, no throw)", async () => {
    const { fakePi, getHandler } = makeFakePi();
    registerTokenMonitor(fakePi as any, { nowPath });

    const fakeCtx = makeFakeCtx({
      tokens: 100_000,
      contextWindow: 0,
      percent: null,
    });

    await expect(getHandler()!({}, fakeCtx)).resolves.toBeUndefined();

    const content = await fs.readFile(nowPath, "utf8");
    expect(content).toBe("");
  });

  it("handles ctx = undefined safely (no write, no throw)", async () => {
    const { fakePi, getHandler } = makeFakePi();
    registerTokenMonitor(fakePi as any, { nowPath });

    await expect(getHandler()!({}, undefined)).resolves.toBeUndefined();

    const content = await fs.readFile(nowPath, "utf8");
    expect(content).toBe("");
  });

  it("respects custom threshold option", async () => {
    const { fakePi, getHandler } = makeFakePi();
    // Set threshold to 90%
    registerTokenMonitor(fakePi as any, { nowPath, threshold: 0.9 });

    // 80% — below custom threshold, should NOT write
    const fakeCtx = makeFakeCtx({
      tokens: 160_000,
      contextWindow: 200_000,
      percent: 80,
    });

    await getHandler()!({}, fakeCtx);
    const content = await fs.readFile(nowPath, "utf8");
    expect(content).toBe("");

    // 95% — above custom threshold, should write
    const { fakePi: fakePi2, getHandler: getHandler2 } = makeFakePi();
    registerTokenMonitor(fakePi2 as any, { nowPath, threshold: 0.9 });

    const fakeCtx2 = makeFakeCtx({
      tokens: 190_000,
      contextWindow: 200_000,
      percent: 95,
    });

    await getHandler2()!({}, fakeCtx2);
    const content2 = await fs.readFile(nowPath, "utf8");
    expect(content2).toContain("HINT");
    expect(content2).toContain("95%");
  });
});
