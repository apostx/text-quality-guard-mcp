/**
 * Shared types of the validator: audience description, findings and results.
 */

export const SUBJECT_LEVELS = ["none", "beginner", "intermediate", "advanced", "expert"] as const;
export type SubjectLevel = (typeof SUBJECT_LEVELS)[number];

export const LANGUAGE_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type LanguageLevel = (typeof LANGUAGE_LEVELS)[number];

export const DETAIL_LEVELS = ["brief", "standard", "detailed"] as const;
export type DetailLevel = (typeof DETAIL_LEVELS)[number];

export interface KnowledgeArea {
  subject: string;
  level: SubjectLevel;
}

/** The reader the text is written for. */
export interface Audience {
  /** Knowledge of the text's subject, from "none" (complete beginner) to "expert". */
  subjectLevel: SubjectLevel;
  /** English proficiency on the CEFR scale. Independent of subject knowledge. */
  languageLevel: LanguageLevel;
  /** How much detail the reader wants. */
  detailLevel: DetailLevel;
  /** The subject of the text, e.g. "computer networking". Optional but improves results. */
  subject?: string;
  /** Terms the reader already knows; they never need an explanation. */
  knownConcepts: string[];
  /** Terms the reader does not know, whatever their level; every one needs an explanation. */
  unknownConcepts: string[];
  /** Knowledge in other subjects, e.g. an expert web developer reading about medicine. */
  otherKnowledge: KnowledgeArea[];
}

/** Coarse problem groups, shared with the benchmark so different implementations can be compared. */
export const GROUPS = [
  "terminology",
  "prerequisite",
  "logic",
  "clarity",
  "language",
  "density",
  "redundancy",
] as const;
export type Group = (typeof GROUPS)[number];

/** Fine-grained finding categories and the group each belongs to. */
export const CATEGORY_GROUP = {
  unexplained_term: "terminology",
  jargon_in_explanation: "terminology",
  term_explained_too_late: "terminology",
  missing_prerequisite: "prerequisite",
  missing_logical_connection: "logic",
  unclear_explanation: "clarity",
  unclear_reference: "clarity",
  missing_example: "clarity",
  unnecessary_complexity: "clarity",
  difficult_word: "language",
  idiom: "language",
  complex_sentence: "language",
  information_density: "density",
  unnecessary_explanation: "redundancy",
  repetition: "redundancy",
  filler_phrase: "redundancy",
} as const satisfies Record<string, Group>;

export type Category = keyof typeof CATEGORY_GROUP;
export const CATEGORIES = Object.keys(CATEGORY_GROUP) as Category[];

export type Level3 = "high" | "medium" | "low";

export type FindingSource = "rules" | "model" | "rules+model";

export interface Finding {
  /** Stable identifier within one result, e.g. "F3". */
  id: string;
  category: Category;
  group: Group;
  /** How much the problem hurts understanding for this reader. */
  severity: Level3;
  /** How sure the validator is that the problem is real. */
  confidence: Level3;
  /** Which part of the validator found it. */
  source: FindingSource;
  /** Start offset in the submitted text (UTF-16 code units, as in JavaScript strings). */
  start: number;
  /** End offset (exclusive). */
  end: number;
  /** The problematic passage, copied from the text (may be shortened). */
  quote: string;
  /** Why this passage is hard for the reader. */
  message: string;
  /** How the text could be improved. */
  suggestion: string;
  /** Terms the finding is about, if any. */
  terms?: string[];
}

export interface TextMetrics {
  words: number;
  sentences: number;
  paragraphs: number;
  averageSentenceWords: number;
  longestSentenceWords: number;
  /** Share of words that are rarer than the reader's vocabulary level (0..1). */
  rareWordShare: number;
  /** Distinct terms that need an explanation for this reader. */
  termsNeedingExplanation: number;
  /** Of those, how many the text leaves unexplained. */
  unexplainedTerms: number;
  /** Flesch-Kincaid grade level (informative only; designed for native readers). */
  fleschKincaidGrade: number;
  /** Flesch reading ease, 0..100 (informative only). */
  fleschReadingEase: number;
}

export interface Reliability {
  level: Level3;
  notes: string[];
  /** Checks that could not run, e.g. because no local model is configured. */
  checksSkipped: string[];
  /** File name of the local model used, or null when only rules ran. */
  model: string | null;
}

export type Verdict = "pass" | "needs_revision";

export interface ValidationResult {
  verdict: Verdict;
  summary: string;
  audience: Audience;
  findings: Finding[];
  /** Number of findings omitted because of the findings limit. */
  omittedFindings: number;
  metrics: TextMetrics;
  reliability: Reliability;
  durationMs: number;
}
