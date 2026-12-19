import { describe, it, expect } from "vitest";
import { detectForbiddenSearch } from "./bash-parse.js";

describe("detectForbiddenSearch", () => {
  // -------------------------------------------------------------------------
  // { kind: "ok" } — safe commands
  // -------------------------------------------------------------------------
  describe("ok cases", () => {
    it("plain file read", () => {
      expect(detectForbiddenSearch("cat src/index.ts")).toEqual({ kind: "ok" });
    });

    it("npm run build", () => {
      expect(detectForbiddenSearch("npm run build")).toEqual({ kind: "ok" });
    });

    it("ls command", () => {
      expect(detectForbiddenSearch("ls -la")).toEqual({ kind: "ok" });
    });

    it("word 'grep' inside a string argument is not a command", () => {
      // grep is not at a command boundary here
      expect(detectForbiddenSearch('echo "no grep here"')).toEqual({
        kind: "ok",
      });
    });
  });

  // -------------------------------------------------------------------------
  // { kind: "rg-literal" } — rg -F / --literal allowed
  // -------------------------------------------------------------------------
  describe("rg-literal cases", () => {
    it("rg -F", () => {
      expect(detectForbiddenSearch("rg -F 'some string' src/")).toEqual({
        kind: "rg-literal",
      });
    });

    it("rg --literal", () => {
      expect(detectForbiddenSearch("rg --literal 'exact match' .")).toEqual({
        kind: "rg-literal",
      });
    });

    it("ripgrep -F", () => {
      expect(detectForbiddenSearch("ripgrep -F pattern file")).toEqual({
        kind: "rg-literal",
      });
    });

    it("rg with other flags before -F", () => {
      expect(detectForbiddenSearch("rg -i -F 'text' src/")).toEqual({
        kind: "rg-literal",
      });
    });
  });

  // -------------------------------------------------------------------------
  // { kind: "forbidden" } — standalone tools
  // -------------------------------------------------------------------------
  describe("standalone search tools", () => {
    it("bare grep", () => {
      const result = detectForbiddenSearch("grep 'pattern' file.ts");
      expect(result.kind).toBe("forbidden");
      expect((result as { kind: "forbidden"; tool: string }).tool).toBe("grep");
    });

    it("grep at start of pipeline", () => {
      const result = detectForbiddenSearch("grep TODO src/ -r");
      expect(result.kind).toBe("forbidden");
    });

    it("bare rg (without -F)", () => {
      const result = detectForbiddenSearch("rg 'import' src/");
      expect(result.kind).toBe("forbidden");
      expect((result as { kind: "forbidden"; tool: string }).tool).toBe("rg");
    });

    it("ripgrep without literal flag", () => {
      const result = detectForbiddenSearch("ripgrep pattern .");
      expect(result.kind).toBe("forbidden");
    });

    it("ack", () => {
      const result = detectForbiddenSearch("ack 'function' src/");
      expect(result.kind).toBe("forbidden");
      expect((result as { kind: "forbidden"; tool: string }).tool).toBe("ack");
    });

    it("ag (the silver searcher)", () => {
      const result = detectForbiddenSearch("ag 'TODO' .");
      expect(result.kind).toBe("forbidden");
      expect((result as { kind: "forbidden"; tool: string }).tool).toBe("ag");
    });

    it("grep after semicolon", () => {
      const result = detectForbiddenSearch("cd src; grep 'foo' .");
      expect(result.kind).toBe("forbidden");
    });

    it("grep after &&", () => {
      const result = detectForbiddenSearch("ls && grep pattern file");
      expect(result.kind).toBe("forbidden");
    });
  });

  // -------------------------------------------------------------------------
  // { kind: "forbidden" } — pipe patterns
  // -------------------------------------------------------------------------
  describe("pipe patterns", () => {
    it("cat | grep", () => {
      const result = detectForbiddenSearch("cat file.ts | grep import");
      expect(result.kind).toBe("forbidden");
      expect((result as { kind: "forbidden"; tool: string }).tool).toBe("grep");
    });

    it("curl | rg", () => {
      const result = detectForbiddenSearch(
        "curl https://example.com | rg 'pattern'",
      );
      expect(result.kind).toBe("forbidden");
      expect((result as { kind: "forbidden"; tool: string }).tool).toBe("rg");
    });

    it("multi-pipe ending in grep", () => {
      const result = detectForbiddenSearch("cat log | sort | grep ERROR");
      expect(result.kind).toBe("forbidden");
    });
  });

  // -------------------------------------------------------------------------
  // { kind: "forbidden" } — awk / sed regex patterns
  // -------------------------------------------------------------------------
  describe("awk and sed regex patterns", () => {
    it("awk with regex literal", () => {
      const result = detectForbiddenSearch("awk '/pattern/ {print}' file");
      expect(result.kind).toBe("forbidden");
      expect((result as { kind: "forbidden"; tool: string }).tool).toBe("awk");
    });

    it("sed -n with print flag", () => {
      const result = detectForbiddenSearch("sed -n '/ERROR/p' log.txt");
      expect(result.kind).toBe("forbidden");
      expect((result as { kind: "forbidden"; tool: string }).tool).toBe("sed");
    });

    it("sed with other flags before -n", () => {
      const result = detectForbiddenSearch("sed -e 's/foo/bar/g' -n '/x/p'");
      expect(result.kind).toBe("forbidden");
    });

    it("awk without regex is ok", () => {
      // awk '{print $1}' does not start with /pattern/
      expect(detectForbiddenSearch("awk '{print $1}' file")).toEqual({
        kind: "ok",
      });
    });

    it("sed substitution without -n is ok", () => {
      expect(detectForbiddenSearch("sed 's/old/new/g' file.txt")).toEqual({
        kind: "ok",
      });
    });
  });
});
