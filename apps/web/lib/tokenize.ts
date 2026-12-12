import type { Token } from "@buildspeak/types";

/** Lower-case a surface form into a dictionary key.
 *  - Strips surrounding non-word punctuation (keeps internal apostrophes)
 *  - Lowercases
 *  - Returns "" if not a word.
 */
export function wordKey(surface: string): string {
  let s = surface.trim();
  s = s.replace(/^[^A-Za-z']+|[^A-Za-z']+$/g, "");
  if (!s) return "";
  return s.toLowerCase();
}

/** Tokenize a sentence into ordered Token[] preserving spaces. */
export function tokenizeSentence(sentence: string): Token[] {
  const tokens: Token[] = [];
  const len = sentence.length;
  let i = 0;
  while (i < len) {
    const ch = sentence[i] ?? "";
    if (/\s/.test(ch)) {
      let j = i;
      while (j < len && /\s/.test(sentence[j] ?? "")) j++;
      tokens.push({ kind: "space", text: sentence.slice(i, j) });
      i = j;
      continue;
    }
    if (/[A-Za-z]/.test(ch)) {
      let j = i;
      while (j < len && /[A-Za-z0-9'\-]/.test(sentence[j] ?? "")) j++;
      const text = sentence.slice(i, j);
      const key = wordKey(text);
      if (key) {
        tokens.push({ kind: "word", text, key });
      } else {
        tokens.push({ kind: "punct", text });
      }
      i = j;
      continue;
    }
    let j = i + 1;
    while (j < len && /[^\sA-Za-z]/.test(sentence[j] ?? "")) j++;
    tokens.push({ kind: "punct", text: sentence.slice(i, j) });
    i = j;
  }
  return tokens;
}
