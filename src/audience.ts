/**
 * Audience normalization and the thresholds derived from it.
 *
 * All numbers here are heuristics. They follow common plain-language guidance
 * (sentence length) and corpus-frequency research on learner vocabulary size
 * (CEFR levels), but they are approximations, not measurements of a real reader.
 */
import type { Audience, DetailLevel, KnowledgeArea, LanguageLevel, SubjectLevel } from "./types.js";

export const DEFAULT_AUDIENCE: Audience = {
  subjectLevel: "beginner",
  languageLevel: "B2",
  detailLevel: "standard",
  knownConcepts: [],
  unknownConcepts: [],
  otherKnowledge: [],
};

export interface AudienceInput {
  subjectLevel?: SubjectLevel;
  languageLevel?: LanguageLevel;
  detailLevel?: DetailLevel;
  subject?: string;
  knownConcepts?: string[];
  unknownConcepts?: string[];
  otherKnowledge?: KnowledgeArea[];
}

const MAX_CONCEPTS = 200;
const MAX_AREAS = 20;
const MAX_LABEL = 120;

function cleanLabel(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_LABEL);
}

function cleanConcepts(values: string[] | undefined): string[] {
  return [...new Set((values ?? []).map(cleanLabel).filter(Boolean))].slice(0, MAX_CONCEPTS);
}

/** Concepts listed both as known and as unknown (compared like terms: case and plural "s" ignored). */
export function conflictingConcepts(known: string[] | undefined, unknown: string[] | undefined): string[] {
  const unknownKeys = new Set(cleanConcepts(unknown).map(normalizeTermKey));
  return cleanConcepts(known).filter((concept) => unknownKeys.has(normalizeTermKey(concept)));
}

export function normalizeAudience(input: AudienceInput | undefined): Audience {
  const subject = input?.subject ? cleanLabel(input.subject) : undefined;
  const unknownConcepts = cleanConcepts(input?.unknownConcepts);
  // A concept declared unknown wins over the same concept declared known (the server rejects such input).
  const unknownKeys = new Set(unknownConcepts.map(normalizeTermKey));
  const knownConcepts = cleanConcepts(input?.knownConcepts).filter((concept) => !unknownKeys.has(normalizeTermKey(concept)));
  const otherKnowledge = (input?.otherKnowledge ?? [])
    .map((area) => ({ subject: cleanLabel(area.subject), level: area.level }))
    .filter((area) => area.subject)
    .slice(0, MAX_AREAS);
  return {
    subjectLevel: input?.subjectLevel ?? DEFAULT_AUDIENCE.subjectLevel,
    languageLevel: input?.languageLevel ?? DEFAULT_AUDIENCE.languageLevel,
    detailLevel: input?.detailLevel ?? DEFAULT_AUDIENCE.detailLevel,
    ...(subject ? { subject } : {}),
    knownConcepts,
    unknownConcepts,
    otherKnowledge,
  };
}

export interface LanguageProfile {
  label: string;
  /** Words with a Zipf frequency below this value are probably unknown to the reader. */
  rareZipf: number;
  /** Sentences longer than this are hard for the reader. */
  maxSentenceWords: number;
  /** Clause markers (subordinators, semicolons, ...) above this count make a sentence hard. */
  maxClauses: number;
}

export const LANGUAGE_PROFILES: Record<LanguageLevel, LanguageProfile> = {
  A1: { label: "A1 (beginner English)", rareZipf: 4.5, maxSentenceWords: 10, maxClauses: 1 },
  A2: { label: "A2 (elementary English)", rareZipf: 4.2, maxSentenceWords: 14, maxClauses: 2 },
  B1: { label: "B1 (intermediate English)", rareZipf: 3.9, maxSentenceWords: 18, maxClauses: 3 },
  B2: { label: "B2 (upper-intermediate English)", rareZipf: 3.5, maxSentenceWords: 22, maxClauses: 3 },
  C1: { label: "C1 (advanced English)", rareZipf: 3.0, maxSentenceWords: 30, maxClauses: 4 },
  C2: { label: "C2 (near-native English)", rareZipf: 2.5, maxSentenceWords: 36, maxClauses: 5 },
};

export interface SubjectProfile {
  label: string;
  description: string;
  /**
   * Lowest specialization rating (1 = everyday, 5 = specialist) that needs an
   * explanation for this reader. Infinity: no term needs an explanation.
   */
  explainFromRating: number;
  /** Rules-only fallback: words rarer than this Zipf value may be unexplained terms. */
  termZipf: number;
  /** New unfamiliar terms in one sentence that make it too dense. */
  maxNewTermsPerSentence: number;
  /** Whether definitions of ordinary field terms are likely unnecessary for this reader. */
  definitionsLikelyUnnecessary: boolean;
}

export const SUBJECT_PROFILES: Record<SubjectLevel, SubjectProfile> = {
  none: {
    label: "no knowledge of the subject",
    description: "has never studied this subject and does not know its terms, even the basic ones",
    explainFromRating: 3,
    termZipf: 4.0,
    maxNewTermsPerSentence: 2,
    definitionsLikelyUnnecessary: false,
  },
  beginner: {
    label: "beginner",
    description: "knows only the most basic ideas and terms of this subject",
    explainFromRating: 4,
    termZipf: 3.6,
    maxNewTermsPerSentence: 2,
    definitionsLikelyUnnecessary: false,
  },
  intermediate: {
    label: "intermediate",
    description: "knows the common terms of this subject but not the specialist ones",
    explainFromRating: 5,
    termZipf: 3.0,
    maxNewTermsPerSentence: 3,
    definitionsLikelyUnnecessary: false,
  },
  advanced: {
    label: "advanced",
    description: "knows most terms of this subject, including many specialist ones",
    explainFromRating: Number.POSITIVE_INFINITY,
    termZipf: Number.NEGATIVE_INFINITY,
    maxNewTermsPerSentence: Number.POSITIVE_INFINITY,
    definitionsLikelyUnnecessary: true,
  },
  expert: {
    label: "expert",
    description: "is an expert in this subject and knows its terminology",
    explainFromRating: Number.POSITIVE_INFINITY,
    termZipf: Number.NEGATIVE_INFINITY,
    maxNewTermsPerSentence: Number.POSITIVE_INFINITY,
    definitionsLikelyUnnecessary: true,
  },
};

export function languageProfile(audience: Audience): LanguageProfile {
  return LANGUAGE_PROFILES[audience.languageLevel];
}

export function subjectProfile(audience: Audience): SubjectProfile {
  return SUBJECT_PROFILES[audience.subjectLevel];
}

/** One-line description of the reader, used in prompts and guidelines. */
export function describeAudience(audience: Audience): string {
  const subject = audience.subject ? `"${audience.subject}"` : "the subject of the text";
  const parts = [
    `The reader ${SUBJECT_PROFILES[audience.subjectLevel].description} (${subject}).`,
    `English level: ${LANGUAGE_PROFILES[audience.languageLevel].label}.`,
    `Wanted level of detail: ${audience.detailLevel}.`,
  ];
  if (audience.otherKnowledge.length > 0) {
    const areas = audience.otherKnowledge.map((area) => `${area.subject} (${area.level})`).join(", ");
    parts.push(`Knowledge in other subjects: ${areas}.`);
  }
  if (audience.knownConcepts.length > 0) {
    parts.push(`Already known terms: ${audience.knownConcepts.slice(0, 40).join(", ")}.`);
  }
  if (audience.unknownConcepts.length > 0) {
    parts.push(`Terms the reader does not know: ${audience.unknownConcepts.slice(0, 40).join(", ")}.`);
  }
  return parts.join(" ");
}

/** True when the reader declared the term as known (case-insensitive, ignores plural "s"). */
export function isKnownConcept(audience: Audience, term: string): boolean {
  if (audience.knownConcepts.length === 0) return false;
  const wanted = normalizeTermKey(term);
  return audience.knownConcepts.some((concept) => normalizeTermKey(concept) === wanted);
}

export function normalizeTermKey(term: string): string {
  return term
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/^(?:the|an?)\s+/, "")
    .replace(/'s$/, "")
    .replace(/(?<=[a-z]{3})s$/, "")
    .replace(/\s+/g, " ")
    .trim();
}
