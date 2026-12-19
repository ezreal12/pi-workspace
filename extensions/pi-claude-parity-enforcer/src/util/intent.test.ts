import { describe, it, expect } from "vitest";
import { extractIntent } from "./intent.js";

describe("extractIntent", () => {
  // -------------------------------------------------------------------------
  // Fallback
  // -------------------------------------------------------------------------
  describe("fallback", () => {
    it('returns "edit" when both inputs are undefined', () => {
      expect(extractIntent()).toBe("edit");
    });

    it('returns "edit" when no verb is found', () => {
      expect(extractIntent("the quick brown fox", "no verbs here either")).toBe(
        "edit",
      );
    });

    it('returns "edit" for empty strings', () => {
      expect(extractIntent("", "")).toBe("edit");
    });
  });

  // -------------------------------------------------------------------------
  // Verb extraction from userMessage
  // -------------------------------------------------------------------------
  describe("userMessage verbs", () => {
    it("extracts fix + noun", () => {
      expect(extractIntent("fix auth bug")).toBe("fix auth bug");
    });

    it("extracts add + noun", () => {
      expect(extractIntent("add retry logic to the client")).toBe(
        "add retry logic",
      );
    });

    it("extracts refactor + noun", () => {
      expect(extractIntent("refactor the database module")).toBe(
        "refactor database module",
      );
    });

    it("extracts remove + noun", () => {
      expect(extractIntent("remove unused imports")).toBe(
        "remove unused imports",
      );
    });

    it("extracts wire + noun", () => {
      expect(extractIntent("wire router to app")).toBe("wire router app");
    });

    it("extracts migrate + noun", () => {
      expect(extractIntent("migrate users table")).toBe("migrate users table");
    });

    it("extracts implement + noun", () => {
      expect(extractIntent("implement caching layer")).toBe(
        "implement caching layer",
      );
    });

    it("extracts create + noun", () => {
      expect(extractIntent("create config file")).toBe("create config file");
    });

    it("extracts delete + noun", () => {
      expect(extractIntent("delete the old handler")).toBe(
        "delete old handler",
      );
    });

    it("extracts update + noun", () => {
      expect(extractIntent("update dependencies")).toBe("update dependencies");
    });

    it("extracts rename + noun", () => {
      expect(extractIntent("rename UserController to AccountController")).toBe(
        "rename usercontroller accountcontroller",
      );
    });

    it("result is lowercase", () => {
      const result = extractIntent("Fix Auth Bug");
      expect(result).toBe(result.toLowerCase());
    });

    it("result is at most 50 characters", () => {
      const long =
        "fix the extremely verbose and unnecessarily long identifier name in the module";
      expect(extractIntent(long).length).toBeLessThanOrEqual(50);
    });

    it("returns just the verb when no nouns follow", () => {
      expect(extractIntent("please fix")).toBe("fix");
    });
  });

  // -------------------------------------------------------------------------
  // Fallback to thinking
  // -------------------------------------------------------------------------
  describe("thinking fallback", () => {
    it("uses thinking when userMessage has no verb", () => {
      expect(
        extractIntent("please do something", "I should refactor the parser"),
      ).toBe("refactor parser");
    });

    it("uses thinking when userMessage is undefined", () => {
      expect(extractIntent(undefined, "we need to add error handling")).toBe(
        "add error handling",
      );
    });

    it("prefers userMessage verb over thinking verb", () => {
      expect(extractIntent("fix login bug", "we should add tests too")).toBe(
        "fix login bug",
      );
    });
  });

  // -------------------------------------------------------------------------
  // Stop-word filtering
  // -------------------------------------------------------------------------
  describe("stop-word filtering", () => {
    it("skips stop words like 'the', 'a', 'in'", () => {
      const result = extractIntent("fix the bug in the auth module");
      expect(result).not.toContain(" the ");
      expect(result).not.toContain(" in ");
      expect(result).not.toContain(" a ");
    });
  });
});
