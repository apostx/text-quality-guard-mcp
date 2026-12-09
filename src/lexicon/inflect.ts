/**
 * Regular English inflections: enough to find "facilitates" or "utilized" in a list of base words,
 * and to offer the plain word in the matching form ("helps", "used").
 */
export type Inflection = "s" | "ed" | "ing";

const IRREGULAR_PAST: Readonly<Record<string, string>> = { make: "made", find: "found", get: "got", give: "gave", keep: "kept", take: "took" };

/** Short words that double their last consonant: "stop" -> "stopped", "stopping". */
function doublesLastConsonant(word: string): boolean {
  return /^[^aeiou]*[aeiou][^aeiouwxy]$/.test(word);
}

export function inflect(word: string, inflection: Inflection): string {
  switch (inflection) {
    case "s":
      if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`;
      if (/(?:s|x|z|ch|sh)$/.test(word)) return `${word}es`;
      return `${word}s`;
    case "ed":
      if (Object.hasOwn(IRREGULAR_PAST, word)) return IRREGULAR_PAST[word]!;
      if (word.endsWith("e")) return `${word}d`;
      if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ied`;
      if (doublesLastConsonant(word)) return `${word}${word.at(-1)}ed`;
      return `${word}ed`;
    case "ing":
      if (word.endsWith("ie")) return `${word.slice(0, -2)}ying`;
      if (word.endsWith("e") && !word.endsWith("ee")) return `${word.slice(0, -1)}ing`;
      if (doublesLastConsonant(word)) return `${word}${word.at(-1)}ing`;
      return `${word}ing`;
  }
}

function baseCandidates(word: string): Array<{ base: string; inflection: Inflection }> {
  const out: Array<{ base: string; inflection: Inflection }> = [];
  const add = (base: string, inflection: Inflection) => {
    if (base.length >= 2) out.push({ base, inflection });
  };
  if (word.endsWith("s")) {
    add(word.slice(0, -1), "s");
    add(word.slice(0, -2), "s");
    add(`${word.slice(0, -3)}y`, "s");
  }
  if (word.endsWith("ed")) {
    add(word.slice(0, -1), "ed");
    add(word.slice(0, -2), "ed");
    add(word.slice(0, -3), "ed");
    add(`${word.slice(0, -3)}y`, "ed");
  }
  if (word.endsWith("ing")) {
    add(word.slice(0, -3), "ing");
    add(`${word.slice(0, -3)}e`, "ing");
    add(word.slice(0, -4), "ing");
    add(`${word.slice(0, -4)}ie`, "ing");
  }
  return out;
}

/**
 * The entry of a word list that `word` is, or is a regular inflection of.
 * `lookup` returns the list's value for a base word, or undefined.
 */
export function findInflected<T>(
  word: string,
  lookup: (base: string) => T | undefined,
): { base: string; value: T; inflection: Inflection | null } | undefined {
  const exact = lookup(word);
  if (exact !== undefined) return { base: word, value: exact, inflection: null };
  for (const { base, inflection } of baseCandidates(word)) {
    const value = lookup(base);
    if (value !== undefined && inflect(base, inflection) === word) return { base, value, inflection };
  }
  return undefined;
}

/** Puts the first word of each " / "-separated option in the given form: "help / make easier" -> "helps / makes easier". */
export function inflectOptions(options: string, inflection: Inflection | null): string {
  if (inflection === null) return options;
  return options
    .split(" / ")
    .map((option) => {
      const [head = "", ...rest] = option.split(" ");
      return [inflect(head, inflection), ...rest].join(" ");
    })
    .join(" / ");
}
