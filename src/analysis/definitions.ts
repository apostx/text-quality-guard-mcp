/**
 * Detection of places where the text explains a term: definitions ("X is a ..."),
 * parentheses ("X (the part that ...)"), appositions ("X, or Y,"), namings
 * ("... called X") and acronym expansions ("Multi-Factor Authentication (MFA)").
 *
 * The patterns work on the masked text, so code and URLs never match.
 */
import type { DocumentModel, Sentence } from "../text/segment.js";

export type ExplanationKind = "definition" | "parenthetical" | "apposition" | "naming" | "expansion" | "model";

export interface Explanation {
  kind: ExplanationKind;
  sentenceIndex: number;
  /** The explaining words (may be the whole sentence). */
  start: number;
  end: number;
}

/** A sentence that defines a subject at its start ("A database is an organized collection ..."). */
export interface DefinitionSentence {
  sentenceIndex: number;
  /** The defined subject as written, without article. */
  subject: string;
  subjectStart: number;
  subjectEnd: number;
  /** The explaining part (after the defining verb or inside the apposition). */
  bodyStart: number;
  bodyEnd: number;
}

const DEFINING_VERB = String.raw`(?:is|are|means|mean|refers? to|stands? for|describes?|denotes?)`;
const PREDICATE_START = String.raw`(?:an?|the|when|where|like|one|any|some|how|what|that)\b`;
/** A functional definition: "The learning rate decides how big each step is." */
const FUNCTIONAL_DEFINITION = String.raw`(?:decides?|determines?|controls?|measures?|shows?|sets?|says?|tells?(?:\s+(?:you|us|them|the\s+\w+))?)\s+(?:how|what|when|where|which|whether|who)\b`;

/** Text immediately after a term that explains it as a definition: "is a ...", ", which is ...". */
const AFTER_TERM_DEFINITION = new RegExp(
  String.raw`^\s*(?:\([^()]{1,160}\)\s*)?(?:,[^,;:.]{1,120},\s*)?` +
    String.raw`(?:(?:is|are)\s+(?:also\s+)?${PREDICATE_START}|means\b|mean\b|refers? to\b|stands? for\b|describes?\b|denotes?\b|${FUNCTIONAL_DEFINITION})`,
  "i",
);

/** ", which is ...", ", that is ...", ", i.e. ...", ", meaning ...": always explanatory. */
const EXPLICIT_APPOSITION = /^\s*,\s*(?:which\s+(?:is|are|means)\b|that\s+is\b|i\.e\.|meaning\b)/i;
/** ", a/an/the ...", ", or ...", ": a ...", " — a ...": explanatory only when a noun phrase follows. */
const APPOSITION_LEAD = /^\s*(?:,\s*(?:an?|the|or)\s+|:\s*(?:an?|the)\s+|\s?[—–-]{1,2}\s*(?:an?|the)\s+)/i;
const FINITE_VERB = /\b(?:is|are|was|were|has|have|had|can|could|will|would|should|must|may|might|does|do|did)\b/i;
const RELATIVE_PRONOUN = /\b(?:that|which|who|where|whose)\b/i;
const CLAUSE_OBJECT_START = /^(?:a|an|the|this|these|those|its|their|our|your|each|every|with|to)$/i;

/**
 * Is the segment a noun phrase (possibly with a relative clause) rather than a new clause?
 * "a service that spreads requests" is; "the process is remarkably forgiving" and "or you can use UDP" are not.
 */
function isNounPhraseSegment(segment: string): boolean {
  const words = segment.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 14) return false;
  // "server replies with a ...", "client sends the ...": a verb with an object starts a new clause.
  for (let i = 1; i <= 2 && i < words.length - 1; i++) {
    if (/^[a-z]{3,}s$/.test(words[i]!) && !/ss$/.test(words[i]!) && CLAUSE_OBJECT_START.test(words[i + 1]!)) return false;
  }
  const verb = FINITE_VERB.exec(segment);
  if (!verb) return true;
  return RELATIVE_PRONOUN.test(segment.slice(0, verb.index));
}

/** Does the text right after a term start an apposition that explains it? */
function isAppositionAfter(after: string): boolean {
  if (EXPLICIT_APPOSITION.test(after)) return true;
  const lead = APPOSITION_LEAD.exec(after);
  if (!lead) return false;
  const segment = /^[^,;:.!?()—–]*/.exec(after.slice(lead[0].length))?.[0] ?? "";
  return isNounPhraseSegment(segment);
}

/** Words right before a term that name it: "called", "known as", ... */
const BEFORE_TERM_NAMING = /(?:\bcalled|\bknown as|\bnamed|\btermed|\bwe call (?:this|it|that)|\bis called|\bare called)\s+(?:an?\s+|the\s+)?["'“]?$/i;

function initials(words: string[]): string {
  return words
    .filter((w) => !/^(?:of|and|the|for|to|in|on|a|an)$/i.test(w))
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase();
}

/** "Structured Query Language" matches "SQL" (also tolerates hyphenated words: "Multi-Factor"). */
export function isExpansionOf(acronym: string, phrase: string): boolean {
  const letters = acronym.replace(/[^A-Za-z]/g, "").toUpperCase();
  if (letters.length < 2) return false;
  const words = phrase.split(/[\s-]+/).filter(Boolean);
  if (words.length < 2) return false;
  const first = initials(words);
  if (first === letters) return true;
  // Allow acronyms built from parts of words: "OAuth" style or "TLS" from "Transport Layer Security".
  return first.startsWith(letters) || letters.startsWith(first);
}

/**
 * Finds how a given occurrence of a term is explained within its own sentence.
 * Returns null when the sentence does not explain it.
 */
export function explanationAt(
  doc: DocumentModel,
  sentence: Sentence,
  start: number,
  end: number,
  isAcronym: boolean,
): Explanation | null {
  const masked = doc.text.masked;
  const after = masked.slice(end, sentence.end);
  const before = masked.slice(sentence.start, start);
  const leading = before.replace(/^\s*(?:#+\s*|[-*+]\s+|\d+[.)]\s+)?(?:an?|the)?\s*$/i, "");

  // Definition at the start of the sentence: "[A] X [(...)] [, ..., ] is a ..."
  if (leading.trim() === "" && AFTER_TERM_DEFINITION.test(after)) {
    return { kind: "definition", sentenceIndex: sentence.index, start: end, end: sentence.end };
  }
  // Apposition or colon right after the term.
  if (isAppositionAfter(after)) {
    return { kind: "apposition", sentenceIndex: sentence.index, start: end, end: sentence.end };
  }
  // Parenthesis right after the term: "API (the part other programs talk to)".
  const paren = /^\s*\(([^()]{2,200})\)/.exec(after);
  if (paren) {
    const inner = paren[1] ?? "";
    const innerWords = inner.trim().split(/\s+/);
    if ((isAcronym && isExpansionOf(masked.slice(start, end), inner)) || innerWords.length >= 2) {
      const open = end + after.indexOf("(");
      return { kind: isAcronym ? "expansion" : "parenthetical", sentenceIndex: sentence.index, start: open, end: open + paren[0].trim().length };
    }
  }
  // The term itself in parentheses after its explanation or expansion: "... (exponential backoff)", "Multi-Factor Authentication (MFA)".
  if (/\(\s*$/.test(before) && /^\s*\)/.test(after)) {
    const preceding = before.replace(/\s*\(\s*$/, "");
    const precedingWords = preceding.trim().split(/\s+/).filter(Boolean);
    if (isAcronym) {
      const term = masked.slice(start, end).replace(/[^A-Za-z]/g, "");
      for (let n = Math.min(precedingWords.length, term.length + 2); n >= 2; n--) {
        if (isExpansionOf(term, precedingWords.slice(-n).join(" "))) {
          return { kind: "expansion", sentenceIndex: sentence.index, start: sentence.start, end: start };
        }
      }
    }
    if (precedingWords.length >= 4) {
      return { kind: "naming", sentenceIndex: sentence.index, start: sentence.start, end: start };
    }
  }
  // Naming: "... a single score called the loss".
  if (BEFORE_TERM_NAMING.test(before)) {
    return { kind: "naming", sentenceIndex: sentence.index, start: sentence.start, end: start };
  }
  return null;
}

const PRONOUN_SUBJECT = /^(?:this|that|these|those|it|they|there|here|he|she|we|you|i|which|what|who|each|every|all|both|some|one)$/i;
/**
 * Subjects whose "means" states a consequence, not a definition: an action with its object
 * ("Aborting the request means that ...") or a change ("A higher rate means ...").
 */
const CONSEQUENCE_SUBJECT =
  /^(?:[a-z]+ing\s+(?:the|a|an|this|that|these|those|your|my|our|their|its|his|her|it|them|every|each|all|some|any|no)\b|(?:more|less|fewer|higher|lower|larger|smaller|bigger|faster|slower|longer|shorter|greater)\b)/i;

/**
 * Sentences that define something at their start, whatever the subject is.
 * Used to find explanations of terms that the reader already knows.
 */
export function findDefinitionSentences(doc: DocumentModel): DefinitionSentence[] {
  const results: DefinitionSentence[] = [];
  const subjectPattern = new RegExp(
    String.raw`^\s*(?:#+\s*|[-*+]\s+|\d+[.)]\s+)?(?:(?:an?|the)\s+)?` +
      String.raw`([A-Za-z][\w'’/-]*(?:\s+[A-Za-z][\w'’/-]*){0,3})` +
      String.raw`(\s*\([^()]{1,160}\))?(\s*,[^,;:.]{1,120},)?\s+(?:${DEFINING_VERB}|${FUNCTIONAL_DEFINITION})\s`,
    "i",
  );
  for (const sentence of doc.sentences) {
    if (sentence.isHeading) continue;
    const text = doc.text.masked.slice(sentence.start, sentence.end);
    const match = subjectPattern.exec(text);
    if (!match || !match[1]) continue;
    const subject = match[1];
    const firstWord = subject.split(/\s+/)[0] ?? "";
    if (PRONOUN_SUBJECT.test(firstWord) || CONSEQUENCE_SUBJECT.test(subject)) continue;
    // "is" must introduce a noun phrase, "like", "when" ... (not an adjective: "The process is remarkably forgiving").
    const rest = text.slice(match[0].length);
    const verb = match[0].slice(match[0].lastIndexOf(" ", match[0].length - 2)).trim().toLowerCase();
    if ((verb === "is" || verb === "are") && !new RegExp(`^(?:also\\s+)?${PREDICATE_START}`, "i").test(rest)) continue;
    const subjectStart = sentence.start + match.index + match[0].indexOf(subject);
    const apposition = match[3] ?? match[2];
    const bodyStart = apposition
      ? sentence.start + match.index + match[0].indexOf(apposition)
      : sentence.start + match.index + match[0].length;
    results.push({
      sentenceIndex: sentence.index,
      subject,
      subjectStart,
      subjectEnd: subjectStart + subject.length,
      bodyStart,
      bodyEnd: sentence.end,
    });
  }
  // Apposition definitions at the sentence start: "TLS, or Transport Layer Security, encrypts ...".
  const appositionStart = /^\s*(?:(?:an?|the)\s+)?([A-Za-z][\w'’/-]*(?:\s+[A-Za-z][\w'’/-]*){0,2}),\s*(or|the|an?|which (?:is|means))\s+([^,]{2,120}),/i;
  for (const sentence of doc.sentences) {
    if (results.some((r) => r.sentenceIndex === sentence.index)) continue;
    const text = doc.text.masked.slice(sentence.start, sentence.end);
    const match = appositionStart.exec(text);
    if (!match || !match[1]) continue;
    if (!/^which/i.test(match[2] ?? "") && !isNounPhraseSegment(match[3] ?? "")) continue;
    const subject = match[1];
    if (PRONOUN_SUBJECT.test(subject.split(/\s+/)[0] ?? "")) continue;
    const subjectStart = sentence.start + match.index + match[0].indexOf(subject);
    results.push({
      sentenceIndex: sentence.index,
      subject,
      subjectStart,
      subjectEnd: subjectStart + subject.length,
      bodyStart: subjectStart + subject.length,
      bodyEnd: sentence.end,
    });
  }
  return results.sort((a, b) => a.sentenceIndex - b.sentenceIndex);
}
