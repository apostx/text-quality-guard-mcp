/**
 * Splits a masked text into paragraphs, sentences and tokens.
 * Offsets always refer to the original text.
 */
import { CODE_CHAR, maskText, type MaskedText } from "./preprocess.js";

export type TokenKind = "word" | "code" | "number";

export interface Token {
  text: string;
  lower: string;
  start: number;
  end: number;
  kind: TokenKind;
  isCapitalized: boolean;
  /** Two or more letters, all upper case ("TCP", "CYP2C9"). */
  isAllCaps: boolean;
  /** Upper-case letters after the first one, mixed with lower case ("JavaScript", "ElastiCache"). */
  isMixedCase: boolean;
  hasDigit: boolean;
  sentenceInitial: boolean;
}

export interface Sentence {
  index: number;
  paragraphIndex: number;
  start: number;
  end: number;
  text: string;
  tokens: Token[];
  /** Word tokens only. */
  words: Token[];
  /** Words, numbers and inline code spans: the length a reader perceives. */
  wordCount: number;
  isHeading: boolean;
  isListItem: boolean;
}

export interface Paragraph {
  index: number;
  start: number;
  end: number;
  sentences: Sentence[];
}

export interface DocumentModel {
  text: MaskedText;
  paragraphs: Paragraph[];
  sentences: Sentence[];
  words: Token[];
}

const HEADING = /^\s{0,3}#{1,6}\s+/;
const LIST_ITEM = /^\s{0,8}(?:[-*+]|\d{1,3}[.)])\s+/;
const QUOTE_MARK = /^\s{0,3}>\s?/;
/** Abbreviations after which a sentence break is only real if a capitalized word follows. */
const ABBREVIATIONS = /\b(?:e\.g|i\.e|etc|vs|cf|approx|Fig|No|St)\.\s*$/;
/** Abbreviations that are never the end of a sentence (titles, initials, "U.S."). */
const NON_FINAL_ABBREVIATIONS = /(?:\b(?:Dr|Mr|Mrs|Ms|Prof|Jr|Sr|Inc|Ltd)\.|\b[A-Z]\.(?:[A-Z]\.)+|\b[A-Z]\.)\s*$/;

const TOKEN_PATTERN = new RegExp(
  [
    `(?<code>${CODE_CHAR}+)`,
    "(?<word>[A-Za-z][A-Za-z0-9]*(?:['’][A-Za-z]+)*(?:-[A-Za-z0-9]+)*)",
    "(?<number>\\d+(?:[.,/:]\\d+)*%?)",
  ].join("|"),
  "g",
);

const sentenceSegmenter = new Intl.Segmenter("en", { granularity: "sentence" });
/** The end of a sentence followed by a sentence that starts with inline code. */
const CODE_SENTENCE_START = new RegExp(`[.!?]["')\\]]*\\s+(?=${CODE_CHAR})`, "g");

interface Block {
  start: number;
  end: number;
  kind: "prose" | "heading" | "list" | "quote";
  paragraph: number;
}

function splitBlocks(masked: string): Block[] {
  const blocks: Block[] = [];
  let paragraph = 0;
  let offset = 0;
  let current: Block | null = null;
  const flush = () => {
    if (current) blocks.push(current);
    current = null;
  };
  for (const line of masked.split("\n")) {
    const lineStart = offset;
    const lineEnd = offset + line.length;
    offset = lineEnd + 1;
    if (line.trim() === "") {
      if (current) {
        flush();
        paragraph++;
      }
      continue;
    }
    if (HEADING.test(line)) {
      flush();
      blocks.push({ start: lineStart, end: lineEnd, kind: "heading", paragraph });
      paragraph++;
      continue;
    }
    if (LIST_ITEM.test(line)) {
      flush();
      current = { start: lineStart, end: lineEnd, kind: "list", paragraph };
      continue;
    }
    if (current) {
      current.end = lineEnd;
    } else {
      current = { start: lineStart, end: lineEnd, kind: QUOTE_MARK.test(line) ? "quote" : "prose", paragraph };
    }
  }
  flush();
  return blocks;
}

function tokenize(original: string, masked: string, start: number, end: number): Token[] {
  const tokens: Token[] = [];
  const slice = masked.slice(start, end);
  for (const match of slice.matchAll(TOKEN_PATTERN)) {
    const groups = match.groups ?? {};
    const kind: TokenKind = groups.code ? "code" : groups.word ? "word" : "number";
    const tStart = start + (match.index ?? 0);
    const tEnd = tStart + match[0].length;
    const text = original.slice(tStart, tEnd);
    const letters = text.replace(/[^A-Za-z]/g, "");
    tokens.push({
      text,
      lower: text.toLowerCase().replace(/’/g, "'"),
      start: tStart,
      end: tEnd,
      kind,
      isCapitalized: kind === "word" && /^[A-Z]/.test(text),
      isAllCaps: kind === "word" && letters.length >= 2 && letters === letters.toUpperCase(),
      isMixedCase: kind === "word" && /[a-z]/.test(letters) && /[A-Z]/.test(letters.slice(1)),
      hasDigit: /\d/.test(text),
      sentenceInitial: false,
    });
  }
  const first = tokens.find((t) => t.kind !== "code");
  if (first) first.sentenceInitial = true;
  return tokens;
}

function sentenceRanges(masked: string, block: Block): Array<[number, number]> {
  const text = masked.slice(block.start, block.end);
  if (block.kind === "heading") return [[block.start, block.end]];
  const raw: Array<[number, number]> = [];
  for (const segment of sentenceSegmenter.segment(text)) {
    raw.push([block.start + segment.index, block.start + segment.index + segment.segment.length]);
  }
  // The segmenter does not see a sentence that starts with inline code ("... `node_modules`. `npm ci` runs ..."):
  // split there too, unless the period belongs to an abbreviation.
  const split: Array<[number, number]> = [];
  for (const [rangeStart, rangeEnd] of raw) {
    let from = rangeStart;
    for (const match of masked.slice(rangeStart, rangeEnd).matchAll(CODE_SENTENCE_START)) {
      const cut = rangeStart + (match.index ?? 0) + match[0].length;
      const before = masked.slice(from, cut);
      if (NON_FINAL_ABBREVIATIONS.test(before) || ABBREVIATIONS.test(before)) continue;
      split.push([from, cut]);
      from = cut;
    }
    split.push([from, rangeEnd]);
  }
  // Merge segments that were split after an abbreviation ("e.g. this").
  const merged: Array<[number, number]> = [];
  for (const range of split) {
    const previous = merged[merged.length - 1];
    if (previous) {
      const before = masked.slice(previous[0], previous[1]);
      const next = masked.slice(range[0], range[1]).trimStart();
      const lowerNext = /^[a-z0-9(]/.test(next);
      if (NON_FINAL_ABBREVIATIONS.test(before) || (lowerNext && ABBREVIATIONS.test(before))) {
        previous[1] = range[1];
        continue;
      }
    }
    merged.push([range[0], range[1]]);
  }
  return merged;
}

function trimRange(masked: string, start: number, end: number): [number, number] {
  while (start < end && /\s/.test(masked[start] ?? "")) start++;
  while (end > start && /\s/.test(masked[end - 1] ?? "")) end--;
  return [start, end];
}

export function buildDocument(input: string): DocumentModel {
  const text = maskText(input);
  const { original, masked } = text;
  const paragraphs: Paragraph[] = [];
  const sentences: Sentence[] = [];
  for (const block of splitBlocks(masked)) {
    for (const [rawStart, rawEnd] of sentenceRanges(masked, block)) {
      const [start, end] = trimRange(masked, rawStart, rawEnd);
      if (end <= start) continue;
      const tokens = tokenize(original, masked, start, end);
      if (tokens.length === 0) continue;
      const words = tokens.filter((t) => t.kind === "word");
      const sentence: Sentence = {
        index: sentences.length,
        paragraphIndex: block.paragraph,
        start,
        end,
        text: original.slice(start, end),
        tokens,
        words,
        wordCount: tokens.length,
        isHeading: block.kind === "heading",
        isListItem: block.kind === "list",
      };
      sentences.push(sentence);
      let paragraph = paragraphs[paragraphs.length - 1];
      if (!paragraph || paragraph.index !== block.paragraph) {
        paragraph = { index: block.paragraph, start, end, sentences: [] };
        paragraphs.push(paragraph);
      }
      paragraph.sentences.push(sentence);
      paragraph.end = end;
    }
  }
  // Renumber paragraphs densely (blank-only blocks were skipped).
  paragraphs.forEach((paragraph, i) => {
    paragraph.index = i;
    for (const sentence of paragraph.sentences) sentence.paragraphIndex = i;
  });
  return { text, paragraphs, sentences, words: sentences.flatMap((s) => s.words) };
}
