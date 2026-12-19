import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "fs/promises";
import os from "os";
import path from "path";

// ---------------------------------------------------------------------------
// Mock io.js and paths.js so the injector reads from our tmp fixtures.
// We override the module-level constants by patching the mock return values.
// ---------------------------------------------------------------------------

let tmpDir: string;
let lifelineDir: string;

// Resolved file paths (set in beforeEach after tmpDir is known)
let rulesPath: string;
let nowPath: string;
let decisionsPath: string;
let activePath: string;

vi.mock("../lifeline/io.js", async () => {
  const actual =
    await vi.importActual<typeof import("../lifeline/io.js")>(
      "../lifeline/io.js",
    );
  return {
    ...actual,
    // safeRead and tail are left as-is; paths.js mock makes them read
    // from tmpDir instead of the default ".pi-lifeline" directory.
  };
});

vi.mock("../lifeline/paths.js", () => {
  // Return getters so each test can change tmpDir after beforeEach.
  // We use a plain object — TypeScript is fine because the importer uses
  // named imports which are live bindings in ESM, but with vi.mock the
  // module is replaced entirely, so we need factory functions.
  return {
    get LIFELINE_DIR() {
      return lifelineDir;
    },
    get RULES_MD() {
      return rulesPath;
    },
    get NOW_MD() {
      return nowPath;
    },
    get DECISIONS_LOG() {
      return decisionsPath;
    },
    get ACTIVE_FILES_MD() {
      return activePath;
    },
  };
});

// Import AFTER mocks are registered
const { registerLifelineInjector } = await import("./lifeline-injector.js");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeFakePi(): {
  fakePi: { on: ReturnType<typeof vi.fn> };
  getHandler: () =>
    | ((event: { systemPrompt: string }) => Promise<{ systemPrompt: string }>)
    | undefined;
} {
  let capturedHandler:
    | ((event: { systemPrompt: string }) => Promise<{ systemPrompt: string }>)
    | undefined;

  const fakePi = {
    on: vi.fn((_event: string, handler: typeof capturedHandler) => {
      capturedHandler = handler;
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
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "lifeline-injector-test-"));
  lifelineDir = path.join(tmpDir, ".pi-lifeline");
  rulesPath = path.join(lifelineDir, "rules.md");
  nowPath = path.join(lifelineDir, "NOW.md");
  decisionsPath = path.join(lifelineDir, "decisions.log");
  activePath = path.join(lifelineDir, "active-files.md");
  await fs.mkdir(lifelineDir, { recursive: true });
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("registerLifelineInjector", () => {
  it("registers a before_agent_start handler", () => {
    const { fakePi } = makeFakePi();
    registerLifelineInjector(fakePi as any);
    expect(fakePi.on).toHaveBeenCalledWith(
      "before_agent_start",
      expect.any(Function),
    );
  });

  it("prepends the base systemPrompt and includes all lifeline sections", async () => {
    await fs.writeFile(rulesPath, "no grep allowed", "utf8");
    await fs.writeFile(nowPath, "working on auth feature", "utf8");
    await fs.writeFile(
      decisionsPath,
      "2026-05-09 decided to use JWT\n2026-05-09 dropped Redis\n",
      "utf8",
    );
    await fs.writeFile(activePath, "1000000\tsrc/auth.ts\n", "utf8");

    const { fakePi, getHandler } = makeFakePi();
    registerLifelineInjector(fakePi as any);

    const result = await getHandler()!({ systemPrompt: "base prompt" });

    expect(result.systemPrompt).toContain("base prompt");
    expect(result.systemPrompt).toContain("Search Policy (ENFORCED)");
    expect(result.systemPrompt).toContain("Direct grep/rg/ack/ag is blocked.");
    expect(result.systemPrompt).toContain("Lifeline: Rules");
    expect(result.systemPrompt).toContain("no grep allowed");
    expect(result.systemPrompt).toContain("Lifeline: NOW");
    expect(result.systemPrompt).toContain("working on auth feature");
    expect(result.systemPrompt).toContain("Lifeline: Active Files");
    expect(result.systemPrompt).toContain("src/auth.ts");
    expect(result.systemPrompt).toContain("Recent Decisions (tail 50)");
    expect(result.systemPrompt).toContain("decided to use JWT");
  });

  it("base systemPrompt appears before injection", async () => {
    await fs.writeFile(rulesPath, "rule content", "utf8");

    const { fakePi, getHandler } = makeFakePi();
    registerLifelineInjector(fakePi as any);

    const result = await getHandler()!({ systemPrompt: "ORIGINAL" });
    const originalIdx = result.systemPrompt.indexOf("ORIGINAL");
    const injectionIdx = result.systemPrompt.indexOf("Search Policy");
    expect(originalIdx).toBeLessThan(injectionIdx);
  });

  it("handles missing lifeline files gracefully (empty sections)", async () => {
    // lifelineDir exists but contains no files
    const { fakePi, getHandler } = makeFakePi();
    registerLifelineInjector(fakePi as any);

    const result = await getHandler()!({ systemPrompt: "base" });

    // injection is still built; sections are just empty strings
    expect(result.systemPrompt).toContain("base");
    expect(result.systemPrompt).toContain("Search Policy (ENFORCED)");
    expect(result.systemPrompt).toContain("Lifeline: Rules");
    expect(result.systemPrompt).toContain("Lifeline: NOW");
    expect(result.systemPrompt).toContain("Lifeline: Active Files");
    expect(result.systemPrompt).toContain("Recent Decisions (tail 50)");
  });

  it("tail limits decisions.log to the last 50 lines", async () => {
    const lines = Array.from({ length: 100 }, (_, i) => `decision-${i + 1}`);
    await fs.writeFile(decisionsPath, lines.join("\n") + "\n", "utf8");

    const { fakePi, getHandler } = makeFakePi();
    registerLifelineInjector(fakePi as any);

    const result = await getHandler()!({ systemPrompt: "base" });

    // Lines 1-50 should NOT be present; line 51+ should appear
    expect(result.systemPrompt).not.toContain("decision-1\n");
    expect(result.systemPrompt).toContain("decision-51");
    expect(result.systemPrompt).toContain("decision-100");
  });
});
