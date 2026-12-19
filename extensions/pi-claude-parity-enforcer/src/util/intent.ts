// Verbs that signal a meaningful user intent
const VERB_PATTERN =
  /\b(fix|add|refactor|remove|wire|migrate|implement|create|delete|update|rename)\b/i;

// Simple English noun-like tokens following the verb (letters, digits, hyphens)
const NOUN_PATTERN = /\b([a-zA-Z][a-zA-Z0-9-]{1,30})\b/g;

// Words to skip when collecting the noun phrase after the verb
const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "in",
  "on",
  "at",
  "to",
  "for",
  "of",
  "and",
  "or",
  "with",
  "from",
  "that",
  "this",
  "it",
  "is",
  "are",
  "was",
  "be",
]);

function extractFromText(text: string): string | null {
  const verbMatch = VERB_PATTERN.exec(text);
  if (!verbMatch) return null;

  const verb = verbMatch[1].toLowerCase();
  const afterVerb = text.slice(verbMatch.index + verbMatch[0].length);

  // Collect up to 2 meaningful nouns after the verb — keeps phrase concise
  const nouns: string[] = [];
  NOUN_PATTERN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = NOUN_PATTERN.exec(afterVerb)) !== null && nouns.length < 2) {
    const word = m[1].toLowerCase();
    if (!STOP_WORDS.has(word) && word !== verb) {
      nouns.push(word);
    }
  }

  const phrase = nouns.length > 0 ? `${verb} ${nouns.join(" ")}` : verb;
  return phrase.slice(0, 50);
}

/** Extracts a short lowercase intent string from user message or thinking. */
export function extractIntent(userMessage?: string, thinking?: string): string {
  if (userMessage) {
    const result = extractFromText(userMessage);
    if (result) return result;
  }

  if (thinking) {
    const result = extractFromText(thinking);
    if (result) return result;
  }

  return "edit";
}
