/**
 * English word frequencies (Zipf scale) from data/en-word-frequency.tsv.
 *
 * Zipf = log10(occurrences per billion words). Roughly: 7 = "the", 5 = very common,
 * 4 = common, 3 = uncommon, 2 = rare. Words missing from the list get 0.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EVERYDAY_WORDS } from "./everyday.js";

const DATA_FILE = join("data", "en-word-frequency.tsv");

let table: Map<string, number> | null = null;

function findDataFile(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i++) {
    const candidate = join(dir, DATA_FILE);
    if (existsSync(candidate)) return candidate;
    dir = dirname(dir);
  }
  throw new Error(`Word frequency data not found (${DATA_FILE}).`);
}

function load(): Map<string, number> {
  if (table) return table;
  const map = new Map<string, number>();
  const content = readFileSync(findDataFile(), "utf8");
  for (const line of content.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const tab = line.indexOf("\t");
    if (tab <= 0) continue;
    map.set(line.slice(0, tab), Number(line.slice(tab + 1)));
  }
  table = map;
  return map;
}

/** Zipf value of an exact (lower-case) word form, 0 when unknown. */
export function rawZipf(word: string): number {
  return load().get(word) ?? 0;
}

const DOUBLED = /([bcdfgklmnprstvz])\1$/;

/** Possible base forms of an inflected word ("configurations" -> "configuration"). */
export function lemmaCandidates(word: string): string[] {
  const out: string[] = [];
  const add = (w: string) => {
    if (w.length >= 2 && w !== word) out.push(w);
  };
  if (word.endsWith("'s")) add(word.slice(0, -2));
  if (word.endsWith("ies") && word.length > 4) add(word.slice(0, -3) + "y");
  if (word.endsWith("es") && word.length > 4) add(word.slice(0, -2));
  if (word.endsWith("s") && !word.endsWith("ss") && word.length > 3) add(word.slice(0, -1));
  if (word.endsWith("ied") && word.length > 4) add(word.slice(0, -3) + "y");
  if (word.endsWith("ed") && word.length > 4) {
    const stem = word.slice(0, -2);
    add(stem);
    add(stem + "e");
    if (DOUBLED.test(stem)) add(stem.slice(0, -1));
  }
  if (word.endsWith("ing") && word.length > 5) {
    const stem = word.slice(0, -3);
    add(stem);
    add(stem + "e");
    if (DOUBLED.test(stem)) add(stem.slice(0, -1));
  }
  if (word.endsWith("ily") && word.length > 5) add(word.slice(0, -3) + "y");
  if (word.endsWith("ly") && word.length > 4) add(word.slice(0, -2));
  // Comparatives and superlatives: safer -> safe, bigger -> big, easier -> easy.
  if (word.endsWith("ier") && word.length > 4) add(word.slice(0, -3) + "y");
  if (word.endsWith("iest") && word.length > 5) add(word.slice(0, -4) + "y");
  if (word.endsWith("er") && word.length > 4) {
    add(word.slice(0, -1));
    if (DOUBLED.test(word.slice(0, -2))) add(word.slice(0, -3));
  }
  if (word.endsWith("est") && word.length > 5) {
    add(word.slice(0, -2));
    if (DOUBLED.test(word.slice(0, -3))) add(word.slice(0, -4));
  }
  return out;
}

const PREFIXES = ["re", "un", "pre", "non", "multi", "sub", "over", "under", "co", "mis", "out"];

/**
 * Familiarity of a transparent derivation ("reuse" = re + use, "retrying") or
 * closed compound ("backoff" = back + off). Such words are easier than their
 * corpus frequency suggests, but not as easy as their parts.
 */
function derivedZipf(word: string): number {
  // Real derivations and compounds are short; long inputs would only cost time (quadratic splitting).
  if (word.length > 40) return 0;
  let best = 0;
  for (const prefix of PREFIXES) {
    if (word.length - prefix.length < 3 || !word.startsWith(prefix)) continue;
    const rest = word.slice(prefix.length);
    const restZipf = Math.max(rawZipf(rest), ...lemmaCandidates(rest).map(rawZipf));
    if (restZipf >= 4.0) best = Math.max(best, Math.min(restZipf - 0.5, 4.5));
  }
  for (let i = 3; i <= word.length - 2; i++) {
    const left = rawZipf(word.slice(0, i));
    const right = Math.max(rawZipf(word.slice(i)), ...lemmaCandidates(word.slice(i)).map(rawZipf));
    if (left >= 4.5 && right >= 4.5) best = Math.max(best, Math.min(left, right) - 1.0);
  }
  return Math.min(best, 4.0);
}

export function normalizeWord(word: string): string {
  return word.toLowerCase().replace(/[’‘`]/g, "'");
}

/**
 * Familiarity of a word on the Zipf scale, taking base forms and hyphenated
 * compounds into account. Everyday words that learners meet early (soap, towel, ...)
 * count as common even when they are rare in written corpora.
 */
export function wordZipf(word: string): number {
  const w = normalizeWord(word).replace(/'s$/, "");
  if (!w) return 0;
  if (EVERYDAY_WORDS.has(w)) return Math.max(5, rawZipf(w));
  let best = rawZipf(w);
  for (const candidate of lemmaCandidates(w)) {
    if (EVERYDAY_WORDS.has(candidate)) return Math.max(5, rawZipf(candidate));
    best = Math.max(best, rawZipf(candidate));
  }
  if (best === 0 && w.includes("-")) {
    const parts = w.split("-").filter(Boolean);
    if (parts.length > 1) return Math.min(...parts.map((part) => wordZipf(part)));
  }
  if (best < 4.0 && /^[a-z]+$/.test(w)) best = Math.max(best, derivedZipf(w));
  return best;
}

/** True when the word (or a base form of it) is in the English list. */
export function isKnownEnglishWord(word: string): boolean {
  return wordZipf(word) > 0;
}
