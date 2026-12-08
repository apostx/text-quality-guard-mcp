import { languageProfile } from "../audience.js";
import { wordZipf } from "../lexicon/frequency.js";
import type { DocumentModel } from "../text/segment.js";
import type { Audience, TextMetrics } from "../types.js";
import type { Term } from "./terms.js";

/** Rough syllable count (vowel groups), good enough for readability formulas. */
export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (w.length <= 3) return 1;
  const groups = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "").match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups?.length ?? 1);
}

function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function computeMetrics(doc: DocumentModel, audience: Audience, terms: Term[]): TextMetrics {
  const prose = doc.sentences.filter((s) => !s.isHeading);
  const words = prose.reduce((sum, s) => sum + s.wordCount, 0);
  const wordTokens = prose.flatMap((s) => s.words);
  const syllableCount = wordTokens.reduce((sum, w) => sum + syllables(w.text), 0);
  const rareZipf = languageProfile(audience).rareZipf;
  const checkable = wordTokens.filter((w) => !w.isAllCaps && !w.isMixedCase && !w.hasDigit);
  const rare = checkable.filter((w) => wordZipf(w.lower) < rareZipf).length;
  const sentences = Math.max(1, prose.length);
  const wordsPerSentence = words / sentences;
  const syllablesPerWord = wordTokens.length > 0 ? syllableCount / wordTokens.length : 0;
  const needing = terms.filter((t) => t.needsExplanation);
  return {
    words,
    sentences: prose.length,
    paragraphs: doc.paragraphs.length,
    averageSentenceWords: round(wordsPerSentence),
    longestSentenceWords: prose.reduce((max, s) => Math.max(max, s.wordCount), 0),
    rareWordShare: checkable.length > 0 ? round(rare / checkable.length, 3) : 0,
    termsNeedingExplanation: needing.length,
    unexplainedTerms: needing.filter((t) => !t.explanation).length,
    fleschKincaidGrade: round(0.39 * wordsPerSentence + 11.8 * syllablesPerWord - 15.59),
    fleschReadingEase: round(Math.min(100, Math.max(0, 206.835 - 1.015 * wordsPerSentence - 84.6 * syllablesPerWord))),
  };
}

/** Share of ordinary lower-case words that are English; low values suggest another language. */
export function englishShare(doc: DocumentModel): number {
  const candidates = doc.words.filter((w) => !w.isCapitalized && !w.hasDigit && w.text.length >= 3);
  if (candidates.length < 5) return 1;
  const english = candidates.filter((w) => wordZipf(w.lower) > 0).length;
  return english / candidates.length;
}
