/**
 * Rule-based checks. Each check returns finding drafts; they are combined,
 * de-duplicated and ranked in validate.ts.
 */
import { isKnownConcept, languageProfile, normalizeTermKey, subjectProfile } from "../audience.js";
import { wordZipf } from "../lexicon/frequency.js";
import {
  CAUSAL_OPENERS,
  CLAUSE_WORDS,
  EXAMPLE_MARKERS,
  FILLER_PHRASES,
  IDIOMS,
  OBVIOUSNESS_MARKERS,
  PLAIN_ALTERNATIVES,
  PLAIN_PHRASES,
  RESTATEMENT_MARKERS,
  STOPWORDS,
  VAGUE_WORDS,
} from "../lexicon/phrases.js";
import type { DocumentModel, Sentence } from "../text/segment.js";
import type { Audience, Level3 } from "../types.js";
import { findDefinitionSentences } from "./definitions.js";
import { stem, type FindingDraft } from "./draft.js";
import { findOccurrences, isDeclaredUnknown, type Term } from "./terms.js";

export interface RuleContext {
  doc: DocumentModel;
  audience: Audience;
  terms: Term[];
}

function list(items: string[]): string {
  const quoted = items.map((t) => `"${t}"`);
  if (quoted.length <= 1) return quoted.join("");
  return `${quoted.slice(0, -1).join(", ")} and ${quoted[quoted.length - 1]}`;
}

function isBasicReader(audience: Audience): boolean {
  return audience.subjectLevel === "none" || audience.subjectLevel === "beginner";
}

/** Phrase search on the masked, lower-cased text with word boundaries. */
function findPhrase(doc: DocumentModel, phrase: string): Array<{ start: number; end: number }> {
  const lower = doc.text.masked.toLowerCase();
  const out: Array<{ start: number; end: number }> = [];
  const needle = phrase.toLowerCase();
  let from = 0;
  while (from < lower.length) {
    const index = lower.indexOf(needle, from);
    if (index < 0) break;
    const before = lower[index - 1] ?? " ";
    const after = lower[index + needle.length] ?? " ";
    const lastIsPunct = /[^a-z0-9]$/.test(needle);
    if (!/[a-z0-9]/.test(before) && (lastIsPunct || !/[a-z0-9]/.test(after))) {
      out.push({ start: index, end: index + needle.length });
    }
    from = index + needle.length;
  }
  return out;
}

function sentenceIndexOf(doc: DocumentModel, offset: number): number {
  return sentenceAt(doc, offset)?.index ?? doc.sentences.length;
}

/** Readers with no or beginner knowledge of the subject. */
function isBasicSubjectReader(audience: Audience): boolean {
  return audience.subjectLevel === "none" || audience.subjectLevel === "beginner" || audience.subjectLevel === "intermediate";
}

function sentenceAt(doc: DocumentModel, offset: number): Sentence | undefined {
  return doc.sentences.find((s) => s.start <= offset && offset < s.end);
}

// ---------------------------------------------------------------- terminology

export function terminologyFindings({ doc, audience, terms }: RuleContext): FindingDraft[] {
  const drafts: FindingDraft[] = [];
  const needing = terms.filter((t) => t.needsExplanation);
  const firstStart = (term: Term) => term.occurrences[0]!.start;

  /** Is the term explained before the given offset, in the same sentence or in the next one? */
  const explainedBy = (term: Term, offset: number) =>
    term.explanation !== null && term.explanation.sentenceIndex <= sentenceIndexOf(doc, offset) + 1;

  for (const term of needing) {
    const first = term.occurrences[0]!;
    const source = term.signals.has("model") ? (term.signals.size > 1 ? "rules+model" : "model") : "rules";
    const margin = term.rating !== undefined ? term.rating - subjectProfile(audience).explainFromRating : null;
    const declared = isDeclaredUnknown(term);
    // A borderline term made of everyday words ("random passwords") can usually be worked out.
    const borderlineTransparent = !declared && term.transparent && (margin === null || margin < 1);
    // An acronym a basic reader needs explained cannot be worked out from its letters, whatever the model's rating.
    const opaqueForBasicReader = term.signals.has("acronym") && isBasicReader(audience);
    const severity: Level3 = declared
      ? "high"
      : borderlineTransparent
        ? "low"
        : (margin !== null && margin >= 1) || opaqueForBasicReader
          ? "high"
          : "medium";
    const confidence: Level3 = borderlineTransparent ? "low" : term.confidence;
    // Is the term used inside the explanation of another term?
    const host = needing.find(
      (other) =>
        other !== term &&
        other.explanation !== null &&
        other.explanation.start <= first.start &&
        first.end <= other.explanation.end,
    );
    if (!term.explanation) {
      drafts.push({
        category: "unexplained_term",
        severity,
        confidence,
        source,
        start: first.start,
        end: first.end,
        message: host
          ? `"${term.text}" is used to explain "${host.text}", but the reader does not know it and the text never explains it.`
          : declared
            ? `The reader does not know "${term.text}" (it is listed as unknown to them), and the text never explains it.`
            : `"${term.text}" is a term this reader probably does not know, and the text never explains it.`,
        suggestion: term.signals.has("acronym")
          ? `Write out what "${term.text}" stands for and say in plain words what it is, the first time it appears.`
          : `Explain "${term.text}" in plain words the first time it appears, or replace it with an everyday description.`,
        terms: [term.text],
      });
      continue;
    }
    const explanationSentence = term.explanation.sentenceIndex;
    // Explaining a term in the very next sentence is normal; later than that the reader is left guessing.
    if (explanationSentence - first.sentenceIndex >= 2) {
      drafts.push({
        category: "term_explained_too_late",
        severity: borderlineTransparent ? "low" : "medium",
        confidence,
        source,
        start: first.start,
        end: first.end,
        message: `"${term.text}" is used before it is explained (the explanation comes ${explanationSentence - first.sentenceIndex} sentence(s) later).`,
        suggestion: `Move the explanation of "${term.text}" to its first use.`,
        terms: [term.text],
      });
    }
    // Explanation that relies on other unexplained terms.
    const jargon = needing.filter(
      (other) =>
        other !== term &&
        other.occurrences.some(
          (o) => o.start >= term.explanation!.start && o.end <= term.explanation!.end && !explainedBy(other, o.start),
        ),
    );
    if (jargon.length > 0) {
      const at = term.occurrences.find((o) => o.sentenceIndex === explanationSentence) ?? first;
      drafts.push({
        category: "jargon_in_explanation",
        severity: "high",
        confidence: term.confidence,
        source,
        start: at.start,
        end: at.end,
        message: `"${term.text}" is explained with ${list(jargon.map((t) => t.text))}, which the reader also does not know, so the explanation does not help.`,
        suggestion: `Explain "${term.text}" with everyday words, or explain ${list(jargon.map((t) => t.text))} first.`,
        terms: [term.text, ...jargon.map((t) => t.text)],
      });
    }
  }
  return drafts;
}

// ---------------------------------------------------------------- redundancy: explanations the reader does not need

export function unnecessaryExplanationFindings({ doc, audience, terms }: RuleContext): FindingDraft[] {
  const drafts: FindingDraft[] = [];
  const profile = subjectProfile(audience);
  const seen = new Set<number>();
  for (const definition of findDefinitionSentences(doc)) {
    const key = normalizeTermKey(definition.subject);
    const term = terms.find((t) => t.key === key || key.endsWith(` ${t.key}`) || t.key.endsWith(` ${key}`));
    // The caller said the reader does not know this term: its explanation is needed.
    if (term && isDeclaredUnknown(term)) continue;
    const known = isKnownConcept(audience, definition.subject) || (term?.known ?? false);
    let confidence: Level3 | null = null;
    let reason = "";
    if (known) {
      confidence = "high";
      reason = `The reader already knows "${definition.subject}".`;
    } else if (profile.definitionsLikelyUnnecessary) {
      const rating = term?.rating;
      const zipf = term ? term.zipf : Math.min(...definition.subject.split(/\s+/).map((w) => wordZipf(w)));
      if (rating !== undefined ? rating <= 3 : zipf >= 3.0) {
        confidence = audience.subjectLevel === "expert" ? "medium" : "low";
        reason = `An ${audience.subjectLevel} reader most likely knows what "${definition.subject}" is.`;
      } else if (rating === 4 && audience.subjectLevel === "expert") {
        confidence = "low";
        reason = `An expert reader probably knows what "${definition.subject}" is.`;
      }
    }
    if (!confidence) continue;
    const sentence = doc.sentences[definition.sentenceIndex]!;
    seen.add(sentence.index);
    drafts.push({
      category: "unnecessary_explanation",
      severity: audience.detailLevel === "brief" || audience.subjectLevel === "expert" || known ? "medium" : "low",
      confidence,
      source: term?.rating !== undefined ? "rules+model" : "rules",
      start: sentence.start,
      end: sentence.end,
      message: `${reason} Explaining it slows the reader down.`,
      suggestion: `Remove the explanation of "${definition.subject}" or shorten it.`,
      terms: [definition.subject],
    });
  }
  // Explanations found through term analysis (parentheses, appositions) for terms the reader knows.
  for (const term of terms) {
    if (!term.known || !term.explanation) continue;
    const sentence = doc.sentences[term.explanation.sentenceIndex]!;
    if (seen.has(sentence.index)) continue;
    seen.add(sentence.index);
    drafts.push({
      category: "unnecessary_explanation",
      severity: "medium",
      confidence: "high",
      source: "rules",
      start: term.explanation.start,
      end: term.explanation.end,
      message: `The reader already knows "${term.text}"; explaining it slows the reader down.`,
      suggestion: `Remove the explanation of "${term.text}".`,
      terms: [term.text],
    });
  }
  return drafts;
}

// ---------------------------------------------------------------- density

export function densityFindings({ doc, audience, terms }: RuleContext): FindingDraft[] {
  const drafts: FindingDraft[] = [];
  const limit = subjectProfile(audience).maxNewTermsPerSentence;
  if (!Number.isFinite(limit)) return drafts;
  for (const sentence of doc.sentences) {
    const fresh = terms.filter((term) => {
      if (!term.needsExplanation) return false;
      const first = term.occurrences[0]!;
      if (first.sentenceIndex !== sentence.index) return false;
      // A term explained in this very sentence still adds load, an earlier explanation does not.
      return !(term.explanation && term.explanation.sentenceIndex < sentence.index);
    });
    if (fresh.length <= limit) continue;
    drafts.push({
      category: "information_density",
      severity: fresh.length >= limit + 2 ? "high" : "medium",
      confidence: fresh.some((t) => t.confidence === "low") ? "medium" : "high",
      source: fresh.some((t) => t.signals.has("model")) ? "rules+model" : "rules",
      start: sentence.start,
      end: sentence.end,
      message: `This sentence introduces ${fresh.length} new terms at once (${list(fresh.map((t) => t.text))}); this reader can take in about ${limit}.`,
      suggestion: "Split the sentence and introduce one new idea at a time, each with a short explanation.",
      terms: fresh.map((t) => t.text),
    });
  }
  return drafts;
}

// ---------------------------------------------------------------- language

export function languageFindings({ doc, audience, terms }: RuleContext): FindingDraft[] {
  const drafts: FindingDraft[] = [];
  const profile = languageProfile(audience);
  const handled: Array<{ start: number; end: number }> = [];
  for (const term of terms) {
    if (term.needsExplanation || term.known || term.explanation) {
      for (const o of term.occurrences) handled.push(o);
    }
  }
  // Subjects of definitions are explained by the text itself.
  for (const definition of findDefinitionSentences(doc)) {
    for (const occurrence of findOccurrences(doc, definition.subject)) handled.push(occurrence);
  }
  const isHandled = (start: number, end: number) => handled.some((r) => start < r.end && end > r.start);

  // Difficult words.
  const reported = new Set<string>();
  for (const sentence of doc.sentences) {
    for (const word of sentence.words) {
      if (word.isAllCaps || word.isMixedCase || word.hasDigit) continue;
      if (word.isCapitalized && !word.sentenceInitial) continue;
      if (word.text.length < 3) continue;
      const lower = word.lower.replace(/'s$/, "");
      if (reported.has(lower) || PLAIN_ALTERNATIVES[lower] || VAGUE_WORDS.has(lower)) continue;
      if (isHandled(word.start, word.end) || isKnownConcept(audience, lower)) continue;
      const zipf = wordZipf(lower);
      if (zipf >= profile.rareZipf) continue;
      // Words missing from the frequency list are very rare words, field jargon or typos.
      // Readers who know the field probably know its jargon.
      const unknown = zipf === 0;
      if (unknown && !isBasicSubjectReader(audience)) continue;
      reported.add(lower);
      const gap = profile.rareZipf - zipf;
      drafts.push({
        category: "difficult_word",
        severity: gap >= 1.0 ? "medium" : "low",
        confidence: unknown ? "low" : "medium",
        source: "rules",
        start: word.start,
        end: word.end,
        message: `"${word.text}" is an uncommon word for a ${audience.languageLevel} English reader.`,
        suggestion: `Use a more common word, or explain "${word.text}" briefly.`,
      });
    }
  }

  // Idioms.
  if (audience.languageLevel !== "C2") {
    for (const idiom of IDIOMS) {
      for (const hit of findPhrase(doc, idiom)) {
        drafts.push({
          category: "idiom",
          severity: audience.languageLevel === "C1" ? "low" : "medium",
          confidence: "high",
          source: "rules",
          start: hit.start,
          end: hit.end,
          message: `"${doc.text.original.slice(hit.start, hit.end)}" is an idiom; its meaning cannot be guessed from its words, which makes it hard for non-native readers.`,
          suggestion: "Say it literally.",
        });
      }
    }
  }

  // Long or complex sentences.
  for (const sentence of doc.sentences) {
    if (sentence.isHeading) continue;
    const words = sentence.wordCount;
    const masked = doc.text.masked.slice(sentence.start, sentence.end);
    const clauses =
      sentence.words.filter((w) => CLAUSE_WORDS.has(w.lower)).length +
      (masked.match(/[;:—–]|\s-\s|\(/g)?.length ?? 0) +
      Math.max(0, (masked.match(/,/g)?.length ?? 0) - 1);
    const tooLong = words > profile.maxSentenceWords;
    const tooComplex = clauses > profile.maxClauses && words > profile.maxSentenceWords * 0.7;
    if (!tooLong && !tooComplex) continue;
    drafts.push({
      category: "complex_sentence",
      severity: words > profile.maxSentenceWords * 1.5 ? "high" : tooLong ? "medium" : "low",
      confidence: "high",
      source: "rules",
      start: sentence.start,
      end: sentence.end,
      message: tooLong
        ? `This sentence has ${words} words; for a ${audience.languageLevel} reader, sentences should stay under about ${profile.maxSentenceWords} words.`
        : `This sentence packs ${clauses + 1} clauses into ${words} words; that is hard to follow at ${audience.languageLevel} level.`,
      suggestion: "Split it into shorter sentences with one idea each.",
    });
  }
  return drafts;
}

// ---------------------------------------------------------------- clarity

const NOMINALIZATION = /(?:tion|sion|ment|ance|ence|ity|ness|ization|isation)s?$/;

export function clarityFindings({ doc, audience, terms }: RuleContext): FindingDraft[] {
  const drafts: FindingDraft[] = [];
  const plainSeverity: Level3 = ["C1", "C2"].includes(audience.languageLevel) ? "low" : "medium";

  for (const sentence of doc.sentences) {
    for (const word of sentence.words) {
      const lower = word.lower;
      const plain = audience.languageLevel === "C2" ? undefined : PLAIN_ALTERNATIVES[lower];
      if (plain) {
        drafts.push({
          category: "unnecessary_complexity",
          severity: plainSeverity,
          confidence: "medium",
          source: "rules",
          start: word.start,
          end: word.end,
          message: `"${word.text}" is more formal and harder than needed.`,
          suggestion: `Use "${plain}" instead.`,
        });
      } else if (VAGUE_WORDS.has(lower)) {
        drafts.push({
          category: "unnecessary_complexity",
          severity: plainSeverity,
          confidence: "medium",
          source: "rules",
          start: word.start,
          end: word.end,
          message: `"${word.text}" is a vague buzzword; it sounds impressive but does not say anything concrete.`,
          suggestion: "Say concretely what you mean, with an example if possible.",
        });
      }
    }
    // Nominal style: many abstract nouns instead of verbs.
    const nominal = sentence.words.filter((w) => w.text.length > 6 && NOMINALIZATION.test(w.lower));
    if (nominal.length >= 4 && nominal.length / Math.max(1, sentence.words.length) >= 0.12) {
      drafts.push({
        category: "unnecessary_complexity",
        severity: plainSeverity,
        confidence: "medium",
        source: "rules",
        start: sentence.start,
        end: sentence.end,
        message: `This sentence is built from abstract nouns (${list(nominal.slice(0, 5).map((w) => w.text))}), which makes it heavy and indirect.`,
        suggestion: "Use verbs for the actions and say who does what.",
      });
    }
  }
  for (const [phrase, plain] of Object.entries(PLAIN_PHRASES)) {
    for (const hit of findPhrase(doc, phrase)) {
      drafts.push({
        category: "unnecessary_complexity",
        severity: "low",
        confidence: "high",
        source: "rules",
        start: hit.start,
        end: hit.end,
        message: `"${doc.text.original.slice(hit.start, hit.end)}" is wordy.`,
        suggestion: `Use "${plain}" instead.`,
      });
    }
  }

  // Explanations for novices without any example.
  if (isBasicReader(audience) && audience.detailLevel !== "brief") {
    const words = doc.sentences.reduce((sum, s) => sum + s.wordCount, 0);
    const hasExample = EXAMPLE_MARKERS.some((marker) => findPhrase(doc, marker).length > 0);
    const explained = terms.filter((t) => t.needsExplanation && t.explanation);
    const firstDefinition = findDefinitionSentences(doc)[0];
    if (!hasExample && words >= 12 && (explained.length > 0 || firstDefinition)) {
      const sentence = firstDefinition
        ? doc.sentences[firstDefinition.sentenceIndex]!
        : doc.sentences[explained[0]!.explanation!.sentenceIndex]!;
      drafts.push({
        category: "missing_example",
        severity: audience.detailLevel === "detailed" ? "medium" : "low",
        confidence: "low",
        source: "rules",
        start: sentence.start,
        end: sentence.end,
        message: "The explanation stays abstract: there is no example or comparison that a novice reader could hold on to.",
        suggestion: "Add a short, concrete example from everyday life.",
      });
    }
  }
  return drafts;
}

// ---------------------------------------------------------------- logic

function contentStems(sentence: Sentence): Set<string> {
  return new Set(
    sentence.words.filter((w) => !STOPWORDS.has(w.lower) && w.text.length > 2).map((w) => stem(w.text)),
  );
}

export function logicFindings({ doc, audience }: RuleContext): FindingDraft[] {
  const drafts: FindingDraft[] = [];
  if (audience.subjectLevel === "advanced" || audience.subjectLevel === "expert") return drafts;

  for (const sentence of doc.sentences) {
    if (sentence.index === 0 || sentence.isHeading) continue;
    const opening = doc.text.masked.slice(sentence.start, Math.min(sentence.end, sentence.start + 40)).toLowerCase();
    const opener = CAUSAL_OPENERS.find((o) => opening.startsWith(o) && !/[a-z]/.test(opening[o.length] ?? " "));
    if (!opener) continue;
    const previous = doc.sentences
      .slice(Math.max(0, sentence.index - 2), sentence.index)
      .filter((s) => s.paragraphIndex === sentence.paragraphIndex || s.index === sentence.index - 1);
    const mine = contentStems(sentence);
    const shared = previous.some((p) => [...contentStems(p)].some((s) => mine.has(s)));
    if (shared) continue;
    drafts.push({
      category: "missing_logical_connection",
      severity: "medium",
      confidence: "low",
      source: "rules",
      start: sentence.start,
      end: sentence.end,
      message: `"${doc.text.original.slice(sentence.start, sentence.start + opener.length)}" presents this as a consequence of the previous sentence, but they share no ideas: a step in the reasoning seems to be missing.`,
      suggestion: "Add the missing step that connects the two statements.",
    });
  }

  for (const marker of OBVIOUSNESS_MARKERS) {
    for (const hit of findPhrase(doc, marker)) {
      const sentence = sentenceAt(doc, hit.start);
      if (!sentence) continue;
      drafts.push({
        category: "missing_logical_connection",
        severity: "medium",
        confidence: "low",
        source: "rules",
        start: hit.start,
        end: sentence.end,
        message: `"${doc.text.original.slice(hit.start, hit.end).replace(/,$/, "")}" presents the point as obvious, but a reader new to the subject needs the reason spelled out.`,
        suggestion: "Explain why this is so, step by step, or give an example.",
      });
    }
  }
  return drafts;
}

// ---------------------------------------------------------------- redundancy

const STRONG_RESTATEMENT = new Set(RESTATEMENT_MARKERS.filter((m) => m !== "this means that" && m !== "again,"));

export function redundancyFindings({ doc, audience }: RuleContext): FindingDraft[] {
  const drafts: FindingDraft[] = [];
  const restatementUnwanted =
    audience.detailLevel === "brief" || audience.subjectLevel === "advanced" || audience.subjectLevel === "expert";
  const stems = doc.sentences.map(contentStems);

  for (const sentence of doc.sentences) {
    if (sentence.index === 0 || sentence.isHeading) continue;
    const mine = stems[sentence.index]!;
    let bestContainment = 0;
    for (let i = 0; i < sentence.index; i++) {
      const other = stems[i]!;
      const smaller = Math.min(other.size, mine.size);
      if (smaller < 3) continue;
      const shared = [...other].filter((s) => mine.has(s)).length;
      bestContainment = Math.max(bestContainment, shared / smaller);
    }
    const opening = doc.text.masked.slice(sentence.start, sentence.start + 40).toLowerCase();
    const marker = RESTATEMENT_MARKERS.find((m) => opening.startsWith(m));
    const strongMarker = marker !== undefined && STRONG_RESTATEMENT.has(marker);
    const repeats =
      bestContainment >= 0.8 || (marker !== undefined && restatementUnwanted && (strongMarker || bestContainment >= 0.5));
    if (!repeats) continue;
    drafts.push({
      category: "repetition",
      severity: audience.detailLevel === "brief" ? "medium" : "low",
      confidence: bestContainment >= 0.8 ? "high" : "medium",
      source: "rules",
      start: sentence.start,
      end: sentence.end,
      message: "This sentence repeats what the text has already said.",
      suggestion: "Remove it, or keep only the clearer of the two versions.",
    });
  }

  for (const phrase of FILLER_PHRASES) {
    for (const hit of findPhrase(doc, phrase)) {
      drafts.push({
        category: "filler_phrase",
        severity: audience.detailLevel === "brief" ? "medium" : "low",
        confidence: "high",
        source: "rules",
        start: hit.start,
        end: hit.end,
        message: `"${doc.text.original.slice(hit.start, hit.end)}" adds words but no information.`,
        suggestion: "Delete it and state the point directly.",
      });
    }
  }
  return drafts;
}
