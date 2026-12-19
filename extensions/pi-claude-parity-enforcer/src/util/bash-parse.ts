export type SearchVerdict =
  | { kind: "ok" }
  | { kind: "rg-literal" }
  | { kind: "forbidden"; tool: string };

// Regex patterns for each detection category.
// Ordered so that the rg-literal exception is checked before the generic rg/ripgrep block.

// rg with --literal / --fixed-strings / -F flag: allowed (exact string match, no regex)
const RG_LITERAL =
  /(?:^|\s)(?:rg|ripgrep)\s+(?:[^\n]*?\s)?(?:--literal|--fixed-strings|-F)\b/;

// standalone invocations at command start or after ; | && ||
const STANDALONE_SEARCH = /(?:^|[;|&]\s*)(?:grep|rg|ripgrep|ack|ag)\b/;

// pipe into grep or rg (directly, or via xargs)
const PIPE_SEARCH = /\|\s*(?:grep|rg\b|xargs\s+(?:grep|rg))/;

// awk with regex literal: awk '/pattern/'
const AWK_REGEX = /\bawk\s+['"]?\//;

// sed -n with print flag: sed -n '/pattern/p'
const SED_REGEX = /\bsed\s+(?:[^\n]*?\s)?-n\s+['"]?\//;

/** Classify a shell command string for forbidden regex-search usage. */
export function detectForbiddenSearch(cmd: string): SearchVerdict {
  // rg --literal / rg -F is explicitly allowed — check before the generic rg block
  if (RG_LITERAL.test(cmd)) {
    return { kind: "rg-literal" };
  }

  if (STANDALONE_SEARCH.test(cmd)) {
    // Extract the actual tool name for the report
    const match = STANDALONE_SEARCH.exec(cmd);
    const tool = match ? match[0].replace(/^[;|&\s]+/, "").trim() : "grep";
    return { kind: "forbidden", tool };
  }

  if (PIPE_SEARCH.test(cmd)) {
    const match = PIPE_SEARCH.exec(cmd);
    const tool = match ? match[0].replace(/^\|\s*/, "").trim() : "grep";
    return { kind: "forbidden", tool };
  }

  if (AWK_REGEX.test(cmd)) {
    return { kind: "forbidden", tool: "awk" };
  }

  if (SED_REGEX.test(cmd)) {
    return { kind: "forbidden", tool: "sed" };
  }

  return { kind: "ok" };
}
