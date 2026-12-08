import type { Category, FindingSource, Level3 } from "../types.js";

/** A finding before ids are assigned and duplicates are merged. */
export interface FindingDraft {
  category: Category;
  severity: Level3;
  confidence: Level3;
  source: FindingSource;
  start: number;
  end: number;
  message: string;
  suggestion: string;
  terms?: string[];
}

const LEVEL_ORDER: Record<Level3, number> = { low: 0, medium: 1, high: 2 };

export function maxLevel(a: Level3, b: Level3): Level3 {
  return LEVEL_ORDER[a] >= LEVEL_ORDER[b] ? a : b;
}

export function minLevel(a: Level3, b: Level3): Level3 {
  return LEVEL_ORDER[a] <= LEVEL_ORDER[b] ? a : b;
}

export function levelValue(level: Level3): number {
  return LEVEL_ORDER[level];
}

/** Quote of a passage, shortened in the middle when long. */
export function quoteOf(text: string, start: number, end: number, max = 220): string {
  const raw = text.slice(start, end).replace(/\s+/g, " ").trim();
  if (raw.length <= max) return raw;
  const half = Math.floor((max - 5) / 2);
  return `${raw.slice(0, half)} ... ${raw.slice(raw.length - half)}`;
}

/** Light stemmer used to compare sentences ("caching" ~ "cache", "copies" ~ "copy"). */
export function stem(word: string): string {
  let w = word.toLowerCase().replace(/[’']s$/, "").replace(/[’']/g, "");
  if (w.length > 5 && w.endsWith("ies")) w = w.slice(0, -3) + "y";
  else if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith("es")) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  if (w.length > 4 && w.endsWith("ly")) w = w.slice(0, -2);
  if (w.length > 3 && w.endsWith("e")) w = w.slice(0, -1);
  if (w.length > 3 && w.endsWith("y")) w = w.slice(0, -1) + "i";
  return w;
}
