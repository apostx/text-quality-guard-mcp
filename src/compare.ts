/**
 * Compares a revision with its source and reports facts that the rewrite may have lost or changed:
 * numbers (with units and limits such as "at least"), inline code, code blocks and links, negations,
 * obligation words (must, should, may), conditions (if, unless), scope words (all, some, only), and
 * source sentences with no counterpart. Rules only: a finding means "check this", and no finding
 * does not prove that the meaning is the same. Nothing is stored.
 */
import { quoteOf, stem } from "./analysis/draft.js";
import { rawZipf } from "./lexicon/frequency.js";
import { findInflected } from "./lexicon/inflect.js";
import { PLAIN_ALTERNATIVES, STOPWORDS } from "./lexicon/phrases.js";
import { buildDocument, type DocumentModel, type Sentence } from "./text/segment.js";
import type { Level3 } from "./types.js";
import { findingWeight } from "./validate.js";

export const COMPARISON_CATEGORIES = [
  "number",
  "code",
  "link",
  "negation",
  "modality",
  "condition",
  "scope",
  "missing_content",
] as const;
export type ComparisonCategory = (typeof COMPARISON_CATEGORIES)[number];

export const CHANGE_KINDS = ["lost", "added", "changed", "weakened", "strengthened"] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

export interface Passage {
  start: number;
  end: number;
  quote: string;
}

export interface ComparisonFinding {
  id: string;
  category: ComparisonCategory;
  change: ChangeKind;
  severity: Level3;
  confidence: Level3;
  /** The passage in the source text, if there is one. Offsets refer to the source. */
  source: Passage | null;
  /** The passage in the revision, if there is one. Offsets refer to the revision. */
  revision: Passage | null;
  message: string;
  suggestion: string;
}

export type ComparisonVerdict = "no_changes_found" | "check_changes";

export interface ComparisonResult {
  verdict: ComparisonVerdict;
  summary: string;
  findings: ComparisonFinding[];
  /** Number of findings omitted because of the findings limit. */
  omittedFindings: number;
  stats: {
    sourceSentences: number;
    revisionSentences: number;
    /** Source sentences with a counterpart in the revision. */
    matchedSourceSentences: number;
    /** Source sentences with enough content to compare and no counterpart. */
    unmatchedSourceSentences: number;
  };
  durationMs: number;
}

export interface CompareOptions {
  maxFindings?: number;
}

type Draft = Omit<ComparisonFinding, "id">;

const own = <T>(table: Readonly<Record<string, T>>, key: string): T | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined;

/** "a b c" groups -> lookup table: every word of a group maps to the group's first entry. */
function aliasTable(groups: string[]): Readonly<Record<string, string>> {
  const table: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const group of groups) {
    const [name, ...aliases] = group.split(" ");
    for (const alias of aliases) table[alias] = name!;
  }
  return table;
}

// ---------------------------------------------------------------- facts: numbers, code, links

type Qualifier = "at_least" | "at_most" | "more_than" | "less_than" | "about" | "exactly";

interface Fact {
  kind: "number" | "code" | "link";
  /** What is compared: "30|min", the code, the link target. */
  key: string;
  /** How the fact is named in messages. */
  label: string;
  start: number;
  end: number;
  /** The sentence that contains the fact, or -1 (code blocks). */
  sentence: number;
  qualifier: Qualifier | null;
}

/** Unit name, then its spellings (lower case). */
const UNITS = aliasTable([
  "% % percent",
  "ms ms millisecond milliseconds",
  "s s sec secs second seconds",
  "min min mins minute minutes",
  "h h hr hrs hour hours",
  "day day days",
  "week week weeks",
  "month month months",
  "year yr yrs year years",
  "B b byte bytes",
  "bit bit bits",
  "KB kb kilobyte kilobytes",
  "MB mb megabyte megabytes",
  "GB gb gigabyte gigabytes",
  "TB tb terabyte terabytes",
  "KiB kib",
  "MiB mib",
  "GiB gib",
  "TiB tib",
  "kbps kbps",
  "Mbps mbps",
  "Gbps gbps",
  "px px",
  "em em",
  "rem rem",
  "pt pt",
  "dpi dpi",
  "fps fps",
  "rpm rpm",
  "Hz hz",
  "kHz khz",
  "MHz mhz",
  "GHz ghz",
  "W w",
  "kW kw",
  "mm mm",
  "cm cm",
  "km km",
  "mg mg",
  "g g",
  "kg kg",
  "lb lb lbs",
  "oz oz",
  "ml ml",
  "l l",
  "x x times",
  "USD usd dollar dollars",
  "EUR eur euro euros",
  "GBP gbp",
]);
const CURRENCY_SIGNS: Readonly<Record<string, string>> = { $: "USD", "€": "EUR", "£": "GBP" };
const MULTIPLIERS: Readonly<Record<string, number>> = { hundred: 100, thousand: 1_000, million: 1_000_000, billion: 1_000_000_000 };
const NUMBER_WORDS: Readonly<Record<string, number>> = Object.fromEntries(
  "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen"
    .split(" ")
    .map((word, i) => [word, i + 1] as const)
    .concat("twenty thirty forty fifty sixty seventy eighty ninety".split(" ").map((word, i) => [word, (i + 2) * 10] as const)),
);

/** Digits, with an optional currency sign and version prefix: "$5", "1,000", "3.5", "v1.2.3", "10:30". */
const DIGIT_NUMBER = /(?<![A-Za-z0-9_.,:])([$€£] ?)?(v?)(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d{1,20}(?:[.:/]\d{1,20}){0,5})/g;
/** Number words: "three", "twenty-five". "one" alone is left out: it is far more often a pronoun ("the one that"). */
const WORD_NUMBER =
  /(?<![A-Za-z'’-])(?:(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](one|two|three|four|five|six|seven|eight|nine))?|(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen))(?![A-Za-z'’-])/gi;
/** What may come before a list or heading number on its line ("1. Install", "## 2) Setup"). */
const LIST_NUMBER_PREFIX = /^[ \t]{0,8}(?:#{1,6}[ \t]+)?$/;

const QUALIFIERS_BEFORE: Array<[RegExp, Qualifier]> = [
  [/\b(?:at least|no less than|no fewer than|not less than|a minimum of|minimum of|minimum)\s*$/i, "at_least"],
  [/\b(?:at most|no more than|not more than|up to|a maximum of|maximum of|maximum|max\.?|within|not exceeding)\s*$/i, "at_most"],
  [/\b(?:more than|greater than|over|above|beyond|exceeding)\s*$/i, "more_than"],
  [/\b(?:less than|fewer than|under|below)\s*$/i, "less_than"],
  [/(?:\b(?:about|approximately|approx\.?|around|roughly|nearly|almost|circa|close to)|~)\s*$/i, "about"],
  [/\b(?:exactly|precisely)\s*$/i, "exactly"],
];
const QUALIFIERS_AFTER: Array<[RegExp, Qualifier]> = [
  [/^\s*(?:\+|or more\b|or longer\b|or higher\b|or above\b|or greater\b|or later\b)/i, "at_least"],
  [/^\s*(?:or less\b|or fewer\b|or lower\b|or below\b|or shorter\b|or earlier\b)/i, "at_most"],
];
const QUALIFIER_TEXT: Readonly<Record<Qualifier, string>> = {
  at_least: "at least",
  at_most: "at most",
  more_than: "more than",
  less_than: "less than",
  about: "about",
  exactly: "exactly",
};

function normalizeDigits(raw: string): string {
  const plain = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(raw) ? raw.replace(/,/g, "") : raw;
  return /^\d+(?:\.\d+)?$/.test(plain) ? String(Number(plain)) : plain;
}

/** The unit right after a number ("5 minutes", "8GB", "50 %", "2 million users"), and where it ends. */
function unitAfter(masked: string, end: number): { unit: string; end: number; multiplier: number } {
  let multiplier = 1;
  let position = end;
  const multiplierMatch = /^ (hundred|thousand|million|billion)\b/i.exec(masked.slice(position, position + 12));
  if (multiplierMatch) {
    multiplier = own(MULTIPLIERS, multiplierMatch[1]!.toLowerCase()) ?? 1;
    position += multiplierMatch[0].length;
  }
  const unitMatch = /^ ?(%|° ?[CF]\b|per cent\b|[A-Za-z]{1,12}\b)/.exec(masked.slice(position, position + 24));
  if (unitMatch) {
    const raw = unitMatch[1]!;
    if (raw.startsWith("°")) return { unit: `°${raw.slice(-1).toUpperCase()}`, end: position + unitMatch[0].length, multiplier };
    const unit = raw.toLowerCase() === "per cent" ? "%" : own(UNITS, raw.toLowerCase());
    if (unit) return { unit, end: position + unitMatch[0].length, multiplier };
  }
  return { unit: "", end: position, multiplier };
}

function qualifierAround(masked: string, start: number, end: number): Qualifier | null {
  const lineStart = masked.lastIndexOf("\n", start - 1) + 1;
  const before = masked.slice(Math.max(lineStart, start - 30), start);
  for (const [pattern, qualifier] of QUALIFIERS_BEFORE) if (pattern.test(before)) return qualifier;
  const after = masked.slice(end, end + 16);
  for (const [pattern, qualifier] of QUALIFIERS_AFTER) if (pattern.test(after)) return qualifier;
  return null;
}

function numberLabel(value: string, unit: string): string {
  const sign = Object.entries(CURRENCY_SIGNS).find(([, name]) => name === unit)?.[0];
  if (sign) return `${sign}${value}`;
  if (!unit) return value;
  return unit === "%" || unit.startsWith("°") ? `${value}${unit}` : `${value} ${unit}`;
}

function sentenceIndexAt(doc: DocumentModel, offset: number): number {
  let lo = 0;
  let hi = doc.sentences.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const sentence = doc.sentences[mid]!;
    if (offset < sentence.start) hi = mid - 1;
    else if (offset >= sentence.end) lo = mid + 1;
    else return mid;
  }
  return -1;
}

function numberFacts(doc: DocumentModel): Fact[] {
  const { masked } = doc.text;
  const facts: Fact[] = [];
  const add = (start: number, numberEnd: number, value: number | string, currency: string | null) => {
    const { unit, end, multiplier } = unitAfter(masked, numberEnd);
    const scaled = typeof value === "number" ? String(value * multiplier) : value;
    const finalUnit = currency ?? unit;
    const finalEnd = currency ? numberEnd : end;
    facts.push({
      kind: "number",
      key: `${scaled}|${finalUnit}`,
      label: numberLabel(scaled, finalUnit),
      start,
      end: finalEnd,
      sentence: sentenceIndexAt(doc, start),
      qualifier: qualifierAround(masked, start, finalEnd),
    });
  };
  for (const match of masked.matchAll(DIGIT_NUMBER)) {
    const start = match.index;
    const end = start + match[0].length;
    const lineStart = masked.lastIndexOf("\n", start - 1) + 1;
    const listNumber = LIST_NUMBER_PREFIX.test(masked.slice(lineStart, start)) && /^[.)][ \t]/.test(masked.slice(end, end + 2));
    if (!match[1] && !match[2] && listNumber) continue;
    const currency = match[1] ? (own(CURRENCY_SIGNS, match[1].trim()) ?? null) : null;
    const digits = normalizeDigits(match[3]!);
    const numeric = /^\d+(?:\.\d+)?$/.test(digits) && !match[2];
    add(start, end, numeric ? Number(digits) : digits, currency);
  }
  for (const match of masked.matchAll(WORD_NUMBER)) {
    const word = (match[1] ?? match[3] ?? "").toLowerCase();
    const value = (own(NUMBER_WORDS, word) ?? 0) + (match[2] ? (own(NUMBER_WORDS, match[2].toLowerCase()) ?? 0) : 0);
    if (value > 0) add(match.index, match.index + match[0].length, value, null);
  }
  return facts.sort((a, b) => a.start - b.start);
}

function codeAndLinkFacts(doc: DocumentModel): Fact[] {
  const facts: Fact[] = [];
  const { original } = doc.text;
  for (const range of doc.text.ranges) {
    const raw = original.slice(range.start, range.end);
    if (range.kind === "inline_code") {
      const code = raw.replace(/^`+|`+$/g, "").trim();
      if (!code) continue;
      facts.push({
        kind: "code",
        key: code,
        label: `\`${quoteOf(code, 0, code.length, 80)}\``,
        start: range.start,
        end: range.end,
        sentence: sentenceIndexAt(doc, range.start),
        qualifier: null,
      });
    } else if (range.kind === "code_block") {
      const lines = raw.replace(/\r\n?/g, "\n").split("\n");
      const closed = lines.length > 1 && /^\s*(?:```|~~~)/.test(lines[lines.length - 1] ?? "");
      const code = lines
        .slice(1, closed ? -1 : undefined)
        .map((line) => line.replace(/\s+$/, ""))
        .join("\n")
        .trim();
      if (!code) continue;
      const firstLine = code.split("\n")[0]!;
      facts.push({
        kind: "code",
        key: code,
        label: `the code block starting "${quoteOf(firstLine, 0, firstLine.length, 60)}"`,
        start: range.start,
        end: range.end,
        sentence: -1,
        qualifier: null,
      });
    } else if (range.kind === "url" || range.kind === "link_target") {
      const link = raw.replace(/[.,;:!?]+$/, "");
      if (!link) continue;
      facts.push({
        kind: "link",
        key: link.toLowerCase(),
        label: quoteOf(link, 0, link.length, 100),
        start: range.start,
        end: range.start + link.length,
        sentence: sentenceIndexAt(doc, range.start),
        qualifier: null,
      });
    }
  }
  return facts;
}

// ---------------------------------------------------------------- sentence markers

/** A marker word or phrase in a sentence ("must not", "only"). */
interface Mark {
  start: number;
  end: number;
  text: string;
}

const words = (list: string) => new Set(list.split(/\s+/).filter(Boolean));
const NEGATIONS = words("not no never none nothing nobody nowhere neither nor without cannot");
/** Words with a negation in their meaning: "Do not use X" can become "Avoid X", "is not required" "is optional". */
const NEGATIVE_MEANING = words(`avoid avoids avoided avoiding prevent prevents prevented preventing forbid forbids forbidden
  prohibit prohibits prohibited unable impossible refuse refuses refused lack lacks lacking absent missing fail fails
  failed failing invalid incorrect disabled disallow disallowed deny denies denied reject rejects rejected stop stops
  stopped instead except unless optional optionally`);
const OBLIGATION = words("must shall required mandatory necessary obligatory");
const RECOMMENDATION = words("should ought recommended recommend recommends advisable preferably");
const PERMISSION = words("may might optional optionally allowed permitted");
const ABILITY = words("can could");
/** Strong condition words: losing all of them changes when the statement holds. */
const CONDITIONS = words("if unless except until provided otherwise");
/** Words that keep a condition in a revision ("If X" may become "When X"). */
const CONDITION_KEEPERS = new Set([...CONDITIONS, ...words("when whenever once after before while during only")]);
const UNIVERSAL = words("all every each always everyone everybody everything entire whole never any");
const PARTIAL = words("some several many most few often usually sometimes rarely occasionally typically generally mostly partly partially frequently seldom");
/** Verbs after which "if" means "whether". */
const WHETHER_VERBS = words("check checks checking see know ask asks test tests verify verifies determine find wonder decide tell");
/** Words that can come before the verb of an instruction. */
const IMPERATIVE_LEADS = words("then first next finally also now please just simply");
const INSTRUCTION_OBJECTS = words(
  "the a an this that these those your my our their his her its it them him us me you everything all each every any some no to in on at for with from into up down out off",
);

interface Markers {
  negation: Mark[];
  /** Number of words with a negative meaning ("avoid", "missing", "unencrypted"). */
  negativeMeaning: number;
  obligation: Mark[];
  recommendation: Mark[];
  permission: Mark[];
  ability: Mark[];
  prohibition: Mark[];
  noObligation: Mark[];
  imperative: boolean;
  condition: Mark[];
  conditionKept: boolean;
  unless: Mark[];
  universal: Mark[];
  partial: Mark[];
  only: Mark[];
}

const MARK_LISTS = [
  "negation",
  "obligation",
  "recommendation",
  "permission",
  "ability",
  "prohibition",
  "noObligation",
  "condition",
  "unless",
  "universal",
  "partial",
  "only",
] as const;

function emptyMarkers(): Markers {
  return {
    negation: [],
    negativeMeaning: 0,
    obligation: [],
    recommendation: [],
    permission: [],
    ability: [],
    prohibition: [],
    noObligation: [],
    imperative: false,
    condition: [],
    conditionKept: false,
    unless: [],
    universal: [],
    partial: [],
    only: [],
  };
}

function isNegationWord(word: string): boolean {
  return NEGATIONS.has(word) || word.endsWith("n't");
}

/** "unencrypted", "non-blocking": a prefix that negates a known word. */
function hasNegatingPrefix(word: string): boolean {
  if (word.startsWith("non-")) return true;
  return word.length >= 6 && word.startsWith("un") && word !== "unless" && word !== "until" && rawZipf(word.slice(2)) >= 3;
}

function sentenceMarkers(sentence: Sentence): Markers {
  const markers = emptyMarkers();
  const tokens = sentence.tokens.filter((token) => token.kind === "word");
  const lower = tokens.map((t) => t.lower);
  const mark = (from: number, to = from): Mark => ({
    start: tokens[from]!.start,
    end: tokens[to]!.end,
    text: sentence.text.slice(tokens[from]!.start - sentence.start, tokens[to]!.end - sentence.start),
  });
  for (let i = 0; i < tokens.length; i++) {
    const word = lower[i]!;
    const previous = i > 0 ? lower[i - 1]! : "";
    const next = lower[i + 1] ?? "";
    const afterNext = lower[i + 2] ?? "";
    const negated = isNegationWord(word);
    // "no more than 5" is a limit and "not only" an emphasis, not negations.
    const limitNo = word === "no" && /^(?:more|less|fewer|longer)$/.test(next) && afterNext === "than";
    if (negated && !limitNo && !(word === "not" && next === "only")) markers.negation.push(mark(i));
    if (NEGATIVE_MEANING.has(word) || hasNegatingPrefix(word)) markers.negativeMeaning++;

    // Lack of obligation: "don't have to", "does not need to", "need not", "not required", "optional".
    if (negated && /^(?:have|has|need|needs)$/.test(next) && (afterNext === "to" || next.startsWith("need"))) {
      const from = word === "not" && /^(?:do|does|did)$/.test(previous) ? i - 1 : i;
      markers.noObligation.push(mark(from, afterNext === "to" ? i + 2 : i + 1));
      i += afterNext === "to" ? 2 : 1;
      continue;
    }
    if ((word === "need" && next === "not") || word === "needn't" || (negated && /^(?:required|necessary|mandatory)$/.test(next))) {
      markers.noObligation.push(mark(i, word === "needn't" ? i : i + 1));
      if (word !== "needn't") i++;
      continue;
    }
    if (word === "optional" || word === "optionally") {
      markers.noObligation.push(mark(i));
      continue;
    }
    // Prohibition: "must not", "mustn't", "may not", "should not", "cannot", "Don't ..." as an instruction.
    if (/^(?:must|shall|may|should)$/.test(word) && next === "not") {
      markers.prohibition.push(mark(i, i + 1));
      markers.negation.push(mark(i + 1));
      i++;
      continue;
    }
    if (/^(?:mustn't|shouldn't|cannot|can't)$/.test(word) || (i === 0 && (word === "don't" || (word === "do" && next === "not")))) {
      markers.prohibition.push(mark(i, word === "do" ? i + 1 : i));
      continue;
    }
    if (OBLIGATION.has(word)) markers.obligation.push(mark(i));
    else if (/^(?:have|has|had|need|needs)$/.test(word) && next === "to" && !isNegationWord(previous)) markers.obligation.push(mark(i, i + 1));
    else if (RECOMMENDATION.has(word)) markers.recommendation.push(mark(i));
    else if (PERMISSION.has(word)) markers.permission.push(mark(i));
    else if (ABILITY.has(word)) markers.ability.push(mark(i));

    // "Check if the file exists" asks whether; it is not a condition.
    const whetherIf = word === "if" && WHETHER_VERBS.has(previous);
    if ((CONDITIONS.has(word) && !whetherIf) || (word === "as" && next === "long" && afterNext === "as") || (word === "in" && next === "case")) {
      markers.condition.push(mark(i));
    }
    if (CONDITION_KEEPERS.has(word)) markers.conditionKept = true;
    if (word === "unless") markers.unless.push(mark(i));
    // "at all", "after all", "above all" and "at most" are not about scope.
    const idiom = previous === "at" || previous === "after" || previous === "above";
    if (UNIVERSAL.has(word) && !idiom) markers.universal.push(mark(i));
    const most = word !== "most" || next === "of" || (next.endsWith("s") && !next.endsWith("ss"));
    if (PARTIAL.has(word) && !idiom && most) markers.partial.push(mark(i));
    if ((word === "only" || word === "solely" || word === "exclusively") && previous !== "not") markers.only.push(mark(i));
  }
  // An instruction ("Restart the server.", "Then run `make`.") keeps an obligation without "must".
  let lead = 0;
  while (lead < 2 && IMPERATIVE_LEADS.has(sentence.tokens[lead]?.lower ?? "")) lead++;
  const first = sentence.tokens[lead];
  const second = sentence.tokens[lead + 1];
  if (first?.kind === "word" && !STOPWORDS.has(first.lower) && second) {
    markers.imperative = second.kind !== "word" || second.isCapitalized || INSTRUCTION_OBJECTS.has(second.lower);
  }
  if (first?.kind === "word" && /^(?:please|always|never|don't|do)$/.test(first.lower)) markers.imperative = true;
  return markers;
}

function mergeMarkers(list: Markers[]): Markers {
  const merged = emptyMarkers();
  for (const m of list) {
    for (const key of MARK_LISTS) for (const item of m[key]) merged[key].push(item);
    merged.negativeMeaning += m.negativeMeaning;
    merged.imperative ||= m.imperative;
    merged.conditionKept ||= m.conditionKept;
  }
  return merged;
}

// ---------------------------------------------------------------- sentence alignment

interface SentenceInfo {
  sentence: Sentence;
  content: Set<string>;
  markers: Markers;
}

/** "utilize" and "use" count as the same content word, so plain rewrites still align. */
function contentKey(word: string): string {
  const hit = findInflected(word, (base) => own(PLAIN_ALTERNATIVES, base));
  const plain = hit ? (hit.value.split(" / ")[0]!.split(" ")[0] ?? word) : word;
  return stem(plain);
}

function sentenceInfo(sentence: Sentence, facts: readonly Fact[]): SentenceInfo {
  const content = new Set<string>();
  for (const token of sentence.tokens) {
    if (token.kind === "word" && token.lower.length >= 3 && !STOPWORDS.has(token.lower) && !isNegationWord(token.lower)) {
      content.add(contentKey(token.lower));
    }
  }
  for (const fact of facts) content.add(`#${fact.key}`);
  return { sentence, content, markers: sentenceMarkers(sentence) };
}

function overlap(a: Set<string>, b: Set<string>): number {
  let count = 0;
  for (const item of a) if (b.has(item)) count++;
  return count;
}

interface Alignment {
  /** Indexes of the revision sentences (one, or two for a split sentence). */
  revision: number[];
  coverage: number;
}

/** Content word -> revision sentences that contain it. */
type Postings = Map<string, number[]>;

function buildPostings(revision: SentenceInfo[]): Postings {
  const postings: Postings = new Map();
  revision.forEach((info, j) => {
    for (const key of info.content) {
      const list = postings.get(key);
      if (list) list.push(j);
      else postings.set(key, [j]);
    }
  });
  return postings;
}

/** Words in more revision sentences than this are too common to find candidates with. */
const MAX_POSTING = 200;
const MAX_CANDIDATES = 20;

/** The revision sentences worth comparing with a source sentence: those sharing the most words, and its neighbours by position. */
function candidateSentences(source: SentenceInfo, position: number, postings: Postings, count: number): number[] {
  const shared = new Map<number, number>();
  for (const key of source.content) {
    const list = postings.get(key);
    if (!list || list.length > MAX_POSTING) continue;
    for (const j of list) shared.set(j, (shared.get(j) ?? 0) + 1);
  }
  const center = Math.round(position * (count - 1));
  for (let j = Math.max(0, center - 2); j <= Math.min(count - 1, center + 2); j++) if (!shared.has(j)) shared.set(j, 0);
  // Keep the best few without sorting every candidate.
  const top: Array<[number, number]> = [];
  const better = (a: [number, number], b: [number, number]) =>
    a[1] !== b[1] ? a[1] > b[1] : Math.abs(a[0] - center) < Math.abs(b[0] - center);
  for (const entry of shared) {
    if (top.length === MAX_CANDIDATES && !better(entry, top[top.length - 1]!)) continue;
    let at = top.length;
    while (at > 0 && better(entry, top[at - 1]!)) at--;
    top.splice(at, 0, entry);
    if (top.length > MAX_CANDIDATES) top.pop();
  }
  return top.map(([j]) => j);
}

function alignSentence(source: SentenceInfo, position: number, revision: SentenceInfo[], postings: Postings): Alignment | null {
  const size = source.content.size;
  if (size === 0 || revision.length === 0) return null;
  const windows = new Map<number, number[]>();
  for (const j of candidateSentences(source, position, postings, revision.length)) {
    windows.set(j * 2, [j]);
    if (j + 1 < revision.length) windows.set(j * 2 + 1, [j, j + 1]);
    if (j > 0) windows.set((j - 1) * 2 + 1, [j - 1, j]);
  }
  let best: { alignment: Alignment; score: number } | null = null;
  for (const indexes of windows.values()) {
    const window =
      indexes.length === 1
        ? revision[indexes[0]!]!.content
        : new Set([...revision[indexes[0]!]!.content, ...revision[indexes[1]!]!.content]);
    const shared = overlap(source.content, window);
    if (shared === 0) continue;
    const coverage = shared / size;
    const dice = (2 * shared) / (size + window.size);
    if (!((shared >= 2 && coverage >= 0.3) || coverage >= 0.5)) continue;
    const place = revision.length > 1 ? indexes[0]! / (revision.length - 1) : 0;
    const score = 0.6 * coverage + 0.4 * dice + 0.05 * (1 - Math.abs(position - place));
    if (!best || score > best.score) best = { alignment: { revision: indexes, coverage }, score };
  }
  return best?.alignment ?? null;
}

interface Cluster {
  source: number[];
  revision: number[];
}

/** Groups source and revision sentences linked by alignment: splits and merges end up in one cluster. */
function clusters(alignments: Array<Alignment | null>): Cluster[] {
  const parent = new Map<string, string>();
  const find = (node: string): string => {
    let root = node;
    while (parent.get(root) !== root) root = parent.get(root)!;
    let current = node;
    while (parent.get(current) !== root) {
      const next = parent.get(current)!;
      parent.set(current, root);
      current = next;
    }
    return root;
  };
  alignments.forEach((alignment, i) => {
    if (!alignment) return;
    parent.set(`s${i}`, `s${i}`);
    for (const j of alignment.revision) {
      if (!parent.has(`r${j}`)) parent.set(`r${j}`, `r${j}`);
      parent.set(find(`s${i}`), find(`r${j}`));
    }
  });
  const groups = new Map<string, Cluster>();
  for (const node of parent.keys()) {
    const root = find(node);
    let group = groups.get(root);
    if (!group) groups.set(root, (group = { source: [], revision: [] }));
    (node.startsWith("s") ? group.source : group.revision).push(Number(node.slice(1)));
  }
  return [...groups.values()].map((g) => ({ source: g.source.sort((a, b) => a - b), revision: g.revision.sort((a, b) => a - b) }));
}

// ---------------------------------------------------------------- comparison

function passage(text: string, start: number, end: number): Passage {
  return { start, end, quote: quoteOf(text, start, end) };
}

function spanOf(infos: SentenceInfo[], indexes: number[]): { start: number; end: number } | null {
  if (indexes.length === 0) return null;
  return { start: infos[indexes[0]!]!.sentence.start, end: infos[indexes[indexes.length - 1]!]!.sentence.end };
}

function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}

const LEVEL_ORDER: Readonly<Record<Level3, number>> = { high: 0, medium: 1, low: 2 };
const FACT_NAME: Readonly<Record<Fact["kind"], string>> = { number: "number", code: "code", link: "link" };

/** Facts (numbers, code, links) that are lost, added or changed. Returns the drafts and the lost facts not yet reported. */
function compareFacts(
  source: string,
  revision: string,
  sourceFacts: Fact[],
  revisionFacts: Fact[],
  clusterOfSource: Map<number, Cluster>,
  clusterOfRevision: Map<number, Cluster>,
): { drafts: Draft[]; lost: Fact[]; added: Set<Fact> } {
  const drafts: Draft[] = [];
  // Equal facts are paired in order; a pair whose limit differs ("at least 12" -> "12") is a change.
  const byKey = groupBy(revisionFacts, (fact) => `${fact.kind}:${fact.key}`);
  const nextOfKey = new Map<string, number>();
  const used = new Set<Fact>();
  const lost: Fact[] = [];
  for (const fact of sourceFacts) {
    const key = `${fact.kind}:${fact.key}`;
    const index = nextOfKey.get(key) ?? 0;
    const match = byKey.get(key)?.[index];
    if (!match) {
      lost.push(fact);
      continue;
    }
    nextOfKey.set(key, index + 1);
    used.add(match);
    if (fact.kind !== "number" || fact.qualifier === match.qualifier) continue;
    const loose = (q: Qualifier | null) => q === null || q === "about" || q === "exactly";
    const was = fact.qualifier ? `${QUALIFIER_TEXT[fact.qualifier]} ${fact.label}` : fact.label;
    const now = match.qualifier ? `${QUALIFIER_TEXT[match.qualifier]} ${match.label}` : match.label;
    drafts.push({
      category: "number",
      change: "changed",
      severity: loose(fact.qualifier) && loose(match.qualifier) ? "low" : "high",
      confidence: "medium",
      source: passage(source, fact.start, fact.end),
      revision: passage(revision, match.start, match.end),
      message: `The source says "${was}", the revision "${now}": the limit around the number changed.`,
      suggestion: `Keep the limit of the source ("${was}") unless the change is intended.`,
    });
  }
  const added = new Set(revisionFacts.filter((fact) => !used.has(fact)));

  // A lost and an added fact of the same kind in the same place (cluster, or both outside sentences) are one change.
  const placeOfRevision = (fact: Fact) => (fact.sentence < 0 ? "outside" : clusterOfRevision.get(fact.sentence));
  const addedByPlace = groupBy([...added], placeOfRevision);
  const startOfPlace = new Map<Fact[], number>();
  const valueOf = (fact: Fact) => fact.key.split("|")[0]!;
  const remainingLost: Fact[] = [];
  for (const fact of lost) {
    const place = fact.sentence < 0 ? "outside" : clusterOfSource.get(fact.sentence);
    const candidates = place === undefined ? undefined : addedByPlace.get(place);
    let partner: Fact | undefined;
    if (candidates) {
      // Bounded search, so that a place with thousands of facts stays fast.
      let start = startOfPlace.get(candidates) ?? 0;
      while (start < candidates.length && !added.has(candidates[start]!)) start++;
      startOfPlace.set(candidates, start);
      let fallback: Fact | undefined;
      for (let k = start, seen = 0; k < candidates.length && k < start + 500 && seen < 50; k++) {
        const candidate = candidates[k]!;
        if (!added.has(candidate) || candidate.kind !== fact.kind) continue;
        seen++;
        if (fact.kind === "number" && valueOf(candidate) === valueOf(fact)) {
          partner = candidate;
          break;
        }
        fallback ??= candidate;
      }
      partner ??= fallback;
    }
    if (!partner) {
      remainingLost.push(fact);
      continue;
    }
    added.delete(partner);
    const sameValue = fact.kind === "number" && valueOf(partner) === valueOf(fact);
    drafts.push({
      category: fact.kind,
      change: "changed",
      severity: "high",
      confidence: sameValue ? "medium" : "high",
      source: passage(source, fact.start, fact.end),
      revision: passage(revision, partner.start, partner.end),
      message: `The ${FACT_NAME[fact.kind]} ${fact.label} of the source became ${partner.label} in the revision.`,
      suggestion: `Check that ${partner.label} is right; if not, keep ${fact.label} as in the source.`,
    });
  }
  return { drafts, lost: remainingLost, added };
}

interface MarkerContext {
  /** Markers of the cluster's source and revision sentences. */
  s: Markers;
  r: Markers;
  /** Markers of the same sentences and their neighbours: a word found only there may belong to a sentence the alignment missed. */
  nearS: Markers;
  nearR: Markers;
  at: { source: (marks: Mark[]) => Passage; revision: (marks: Mark[]) => Passage };
}

/** Negation, obligation, condition and scope words of one cluster of aligned sentences. */
function compareMarkers({ s, r, nearS, nearR, at }: MarkerContext): Draft[] {
  const drafts: Draft[] = [];
  /** Medium confidence, or low when the missing word is right next to the aligned sentences. */
  const unless = (nearby: boolean): Level3 => (nearby ? "low" : "medium");
  const first = (marks: Mark[]) => marks.reduce((a, b) => (b.start < a.start ? b : a));
  const quoted = (marks: Mark[]) => `"${first(marks).text}"`;

  // Negation. A negative word in the revision ("avoid", "missing") can take the place of "not".
  const sNeg = [...s.negation, ...s.prohibition];
  const rNeg = [...r.negation, ...r.prohibition];
  if (sNeg.length > 0 && rNeg.length === 0 && r.negativeMeaning <= s.negativeMeaning) {
    drafts.push({
      category: "negation",
      change: "lost",
      severity: "high",
      confidence: unless(nearR.negation.length + nearR.prohibition.length > 0),
      source: at.source(sNeg),
      revision: at.revision([]),
      message: `The source says ${quoted(sNeg)} here; the revision has no negation, so it may now say the opposite.`,
      suggestion: "Check that the revision still says what is not true, not allowed or not needed.",
    });
  } else if (rNeg.length > 0 && sNeg.length === 0 && s.negativeMeaning <= r.negativeMeaning) {
    drafts.push({
      category: "negation",
      change: "added",
      severity: "high",
      confidence: unless(nearS.negation.length + nearS.prohibition.length > 0),
      source: at.source([]),
      revision: at.revision(rNeg),
      message: `The revision says ${quoted(rNeg)} here; the source has no negation, so the revision may say the opposite.`,
      suggestion: "Check that the negation matches the source.",
    });
  }

  // "must not" and "do not have to" mean different things.
  if (s.prohibition.length > 0 && r.prohibition.length === 0 && r.noObligation.length > 0) {
    drafts.push({
      category: "modality",
      change: "weakened",
      severity: "high",
      confidence: "high",
      source: at.source(s.prohibition),
      revision: at.revision(r.noObligation),
      message: `The source forbids this (${quoted(s.prohibition)}); the revision only says it is not needed (${quoted(r.noObligation)}).`,
      suggestion: 'Keep the prohibition: "must not" and "do not have to" mean different things.',
    });
  } else if (s.noObligation.length > 0 && s.prohibition.length === 0 && r.prohibition.length > 0 && r.noObligation.length === 0) {
    drafts.push({
      category: "modality",
      change: "strengthened",
      severity: "high",
      confidence: "high",
      source: at.source(s.noObligation),
      revision: at.revision(r.prohibition),
      message: `The source says this is not needed (${quoted(s.noObligation)}); the revision forbids it (${quoted(r.prohibition)}).`,
      suggestion: "Say that it is optional, as the source does.",
    });
  }

  // must / should / may. A direct instruction ("Restart the server.") counts as a requirement.
  const rRequires = r.obligation.length > 0 || r.imperative;
  const rSofter = [...r.recommendation, ...r.permission, ...r.ability, ...r.noObligation];
  const sSofter = [...s.permission, ...s.ability, ...s.noObligation];
  if (s.obligation.length > 0 && !rRequires && r.prohibition.length === 0) {
    const nearby = nearR.obligation.length > 0 || nearR.imperative;
    drafts.push({
      category: "modality",
      change: "weakened",
      severity: rSofter.length > 0 ? "high" : "medium",
      confidence: nearby ? "low" : rSofter.length > 0 ? "high" : "medium",
      source: at.source(s.obligation),
      revision: at.revision(rSofter),
      message:
        rSofter.length > 0
          ? `The source makes this a requirement (${quoted(s.obligation)}); the revision only says ${quoted(rSofter)}.`
          : `The source makes this a requirement (${quoted(s.obligation)}); the revision no longer says that it is required.`,
      suggestion: 'Keep it a requirement ("must", or a direct instruction).',
    });
  } else if (s.obligation.length === 0 && s.imperative && !rRequires && r.permission.length + r.ability.length + r.noObligation.length > 0) {
    drafts.push({
      category: "modality",
      change: "weakened",
      severity: "medium",
      confidence: "medium",
      source: at.source([]),
      revision: at.revision(rSofter),
      message: `The source gives this as an instruction; the revision only says ${quoted(rSofter)}.`,
      suggestion: "Keep it an instruction if the reader has to do it.",
    });
  } else if (s.obligation.length === 0 && r.obligation.length > 0 && (sSofter.length > 0 || s.recommendation.length > 0)) {
    drafts.push({
      category: "modality",
      change: "strengthened",
      severity: sSofter.length > 0 ? "high" : "medium",
      confidence: nearS.obligation.length > 0 ? "low" : "high",
      source: at.source([...sSofter, ...s.recommendation]),
      revision: at.revision(r.obligation),
      message: `The source says ${quoted([...sSofter, ...s.recommendation])}; the revision makes it a requirement (${quoted(r.obligation)}).`,
      suggestion: "Keep the weaker wording of the source unless the requirement is intended.",
    });
  } else if (s.recommendation.length > 0 && r.recommendation.length === 0 && !rRequires && r.permission.length + r.ability.length > 0) {
    drafts.push({
      category: "modality",
      change: "weakened",
      severity: "medium",
      confidence: "medium",
      source: at.source(s.recommendation),
      revision: at.revision([...r.permission, ...r.ability]),
      message: `The source recommends this (${quoted(s.recommendation)}); the revision only says it is possible (${quoted([...r.permission, ...r.ability])}).`,
      suggestion: "Keep the recommendation.",
    });
  } else if (s.permission.length > 0 && s.recommendation.length === 0 && r.recommendation.length > 0 && r.permission.length === 0) {
    drafts.push({
      category: "modality",
      change: "strengthened",
      severity: "medium",
      confidence: "medium",
      source: at.source(s.permission),
      revision: at.revision(r.recommendation),
      message: `The source only allows this (${quoted(s.permission)}); the revision recommends it (${quoted(r.recommendation)}).`,
      suggestion: "Keep it optional, as the source does.",
    });
  }

  // Conditions. "Unless X" is "if not X": dropping "unless" without adding a negation reverses the condition.
  if (s.condition.length > 0 && !r.conditionKept) {
    drafts.push({
      category: "condition",
      change: "lost",
      severity: "high",
      confidence: unless(nearR.conditionKept),
      source: at.source(s.condition),
      revision: at.revision([]),
      message: `The source limits this with ${quoted(s.condition)}; the revision states it without the condition.`,
      suggestion: "Keep the condition: say when or in which case the statement holds.",
    });
  } else if (
    s.unless.length > 0 &&
    r.unless.length === 0 &&
    rNeg.length <= sNeg.length &&
    r.negativeMeaning <= s.negativeMeaning - s.unless.length
  ) {
    drafts.push({
      category: "condition",
      change: "changed",
      severity: "high",
      confidence: unless(nearR.unless.length > 0),
      source: at.source(s.unless),
      revision: at.revision([]),
      message: 'The source says "unless" here; the revision drops it without adding a negation ("if ... not"), so the condition may now be reversed.',
      suggestion: '"Unless X" means "if not X": check the condition.',
    });
  }

  // Scope.
  if (s.universal.length > 0 && r.universal.length === 0 && r.partial.length > 0) {
    drafts.push({
      category: "scope",
      change: "weakened",
      severity: "high",
      confidence: unless(nearR.universal.length > 0),
      source: at.source(s.universal),
      revision: at.revision(r.partial),
      message: `The source says ${quoted(s.universal)}; the revision says ${quoted(r.partial)}, which covers less.`,
      suggestion: "Keep the scope of the source.",
    });
  } else if (s.partial.length > 0 && s.universal.length === 0 && r.universal.length > 0 && r.partial.length === 0) {
    drafts.push({
      category: "scope",
      change: "strengthened",
      severity: "high",
      confidence: unless(nearR.partial.length > 0),
      source: at.source(s.partial),
      revision: at.revision(r.universal),
      message: `The source says ${quoted(s.partial)}; the revision says ${quoted(r.universal)}, which claims more.`,
      suggestion: "Keep the scope of the source.",
    });
  }
  if (s.only.length > 0 && r.only.length === 0 && rNeg.length === 0 && r.negativeMeaning <= s.negativeMeaning) {
    drafts.push({
      category: "scope",
      change: "lost",
      severity: "high",
      confidence: unless(nearR.only.length > 0),
      source: at.source(s.only),
      revision: at.revision([]),
      message: `The source restricts this with ${quoted(s.only)}; the revision drops the restriction.`,
      suggestion: 'Keep the restriction ("only ...").',
    });
  } else if (r.only.length > 0 && s.only.length === 0 && sNeg.length === 0 && s.negativeMeaning <= r.negativeMeaning) {
    drafts.push({
      category: "scope",
      change: "added",
      severity: "medium",
      confidence: unless(nearS.only.length > 0),
      source: at.source([]),
      revision: at.revision(r.only),
      message: `The revision adds a restriction (${quoted(r.only)}) that the source does not have.`,
      suggestion: "Check that the restriction is right.",
    });
  }
  return drafts;
}

export function compareTexts(source: string, revision: string, options: CompareOptions = {}): ComparisonResult {
  const started = Date.now();
  const sourceDoc = buildDocument(source);
  const revisionDoc = buildDocument(revision);
  const sourceFacts = [...numberFacts(sourceDoc), ...codeAndLinkFacts(sourceDoc)];
  const revisionFacts = [...numberFacts(revisionDoc), ...codeAndLinkFacts(revisionDoc)];
  const sourceFactsBySentence = groupBy(sourceFacts, (fact) => fact.sentence);
  const revisionFactsBySentence = groupBy(revisionFacts, (fact) => fact.sentence);
  const sourceInfos = sourceDoc.sentences.map((s) => sentenceInfo(s, sourceFactsBySentence.get(s.index) ?? []));
  const revisionInfos = revisionDoc.sentences.map((s) => sentenceInfo(s, revisionFactsBySentence.get(s.index) ?? []));

  // Align every source sentence that is not a heading, then group splits and merges.
  const postings = buildPostings(revisionInfos);
  const alignments = sourceInfos.map((info, i) =>
    info.sentence.isHeading ? null : alignSentence(info, sourceInfos.length > 1 ? i / (sourceInfos.length - 1) : 0, revisionInfos, postings),
  );
  const groups = clusters(alignments);
  const clusterOfSource = new Map<number, Cluster>();
  const clusterOfRevision = new Map<number, Cluster>();
  for (const group of groups) {
    for (const i of group.source) clusterOfSource.set(i, group);
    for (const j of group.revision) clusterOfRevision.set(j, group);
  }

  const facts = compareFacts(source, revision, sourceFacts, revisionFacts, clusterOfSource, clusterOfRevision);
  const drafts: Draft[] = [...facts.drafts];

  // Source sentences without a counterpart, with the facts they take with them.
  const lostBySentence = groupBy(facts.lost, (fact) => fact.sentence);
  const reported = new Set<Fact>();
  let matched = 0;
  let unmatched = 0;
  sourceInfos.forEach((info, i) => {
    if (info.sentence.isHeading || info.content.size === 0) return;
    if (alignments[i]) {
      matched++;
      return;
    }
    const lostHere = lostBySentence.get(i) ?? [];
    if (info.content.size < 3 && lostHere.length === 0) return;
    unmatched++;
    for (const fact of lostHere) reported.add(fact);
    const labels = lostHere.slice(0, 5).map((fact) => fact.label);
    drafts.push({
      category: "missing_content",
      change: "lost",
      severity: lostHere.length > 0 ? "high" : "medium",
      confidence: lostHere.length > 0 ? "high" : info.content.size >= 5 ? "medium" : "low",
      source: passage(source, info.sentence.start, info.sentence.end),
      revision: null,
      message:
        lostHere.length > 0
          ? `This source sentence has no counterpart in the revision, and the revision lacks its ${labels.join(", ")}${lostHere.length > 5 ? " and more" : ""}.`
          : "This source sentence has no counterpart in the revision.",
      suggestion: "Check whether the reader still needs this information; if so, put it back in plain words.",
    });
  });

  for (const fact of facts.lost) {
    if (reported.has(fact)) continue;
    const cluster = fact.sentence >= 0 ? clusterOfSource.get(fact.sentence) : undefined;
    const counterpart = cluster ? spanOf(revisionInfos, cluster.revision) : null;
    drafts.push({
      category: fact.kind,
      change: "lost",
      severity: fact.kind === "link" ? "medium" : "high",
      confidence: "high",
      source: passage(source, fact.start, fact.end),
      revision: counterpart ? passage(revision, counterpart.start, counterpart.end) : null,
      message: `The ${FACT_NAME[fact.kind]} ${fact.label} of the source is not in the revision.`,
      suggestion: `Keep ${fact.label} unless it is no longer needed.`,
    });
  }
  for (const fact of facts.added) {
    drafts.push({
      category: fact.kind,
      change: "added",
      severity: "medium",
      confidence: "high",
      source: null,
      revision: passage(revision, fact.start, fact.end),
      message: `The revision has the ${FACT_NAME[fact.kind]} ${fact.label}, which is not in the source.`,
      suggestion: `Check that ${fact.label} is correct; a rewrite should not add facts the source does not support.`,
    });
  }

  for (const group of groups) {
    if (group.source.length === 0 || group.revision.length === 0) continue;
    const sourceSpan = spanOf(sourceInfos, group.source)!;
    const revisionSpan = spanOf(revisionInfos, group.revision)!;
    const at = {
      source: (marks: Mark[]) => {
        const m = marks.length > 0 ? marks.reduce((a, b) => (b.start < a.start ? b : a)) : sourceSpan;
        return passage(source, m.start, m.end);
      },
      revision: (marks: Mark[]) => {
        const m = marks.length > 0 ? marks.reduce((a, b) => (b.start < a.start ? b : a)) : revisionSpan;
        return passage(revision, m.start, m.end);
      },
    };
    const markersOf = (infos: SentenceInfo[], from: number, to: number) =>
      mergeMarkers(infos.slice(Math.max(0, from), Math.min(infos.length, to + 1)).map((info) => info.markers));
    const firstS = group.source[0]!;
    const lastS = group.source[group.source.length - 1]!;
    const firstR = group.revision[0]!;
    const lastR = group.revision[group.revision.length - 1]!;
    drafts.push(
      ...compareMarkers({
        s: mergeMarkers(group.source.map((i) => sourceInfos[i]!.markers)),
        r: mergeMarkers(group.revision.map((j) => revisionInfos[j]!.markers)),
        nearS: markersOf(sourceInfos, firstS - 1, lastS + 1),
        nearR: markersOf(revisionInfos, firstR - 1, lastR + 1),
        at,
      }),
    );
  }

  drafts.sort(
    (a, b) =>
      LEVEL_ORDER[a.severity] - LEVEL_ORDER[b.severity] ||
      LEVEL_ORDER[a.confidence] - LEVEL_ORDER[b.confidence] ||
      (a.source?.start ?? Number.MAX_SAFE_INTEGER) - (b.source?.start ?? Number.MAX_SAFE_INTEGER) ||
      (a.revision?.start ?? 0) - (b.revision?.start ?? 0),
  );
  const blocking = drafts.some((d) => d.severity === "high" && d.confidence !== "low");
  const score = drafts.reduce((sum, d) => sum + findingWeight(d), 0);
  const verdict: ComparisonVerdict = blocking || score >= 3 ? "check_changes" : "no_changes_found";
  const findings = drafts.slice(0, Math.max(1, options.maxFindings ?? 20)).map((draft, i) => ({ id: `C${i + 1}`, ...draft }));
  return {
    verdict,
    summary: summarize(verdict, drafts),
    findings,
    omittedFindings: drafts.length - findings.length,
    stats: {
      sourceSentences: sourceInfos.length,
      revisionSentences: revisionInfos.length,
      matchedSourceSentences: matched,
      unmatchedSourceSentences: unmatched,
    },
    durationMs: Date.now() - started,
  };
}

function summarize(verdict: ComparisonVerdict, drafts: Draft[]): string {
  if (drafts.length === 0) {
    return "No lost or changed facts found. The check is rule-based: it cannot prove that the meaning is the same.";
  }
  const counts = new Map<string, number>();
  for (const d of drafts) counts.set(d.category, (counts.get(d.category) ?? 0) + 1);
  const parts = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([category, n]) => `${n} ${category.replace("_", " ")}`);
  const head = verdict === "check_changes" ? "Check the revision" : "Probably the same meaning";
  return `${head}: ${drafts.length} possible change(s) (${parts.join(", ")}).`;
}
