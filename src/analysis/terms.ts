/**
 * Term analysis: which terms (jargon, acronyms, names, specialist phrases) the
 * text uses, whether this reader needs them explained, and whether and where
 * the text explains them.
 *
 * Terms come from two sources:
 * - rules: acronyms, mixed-case names, words with digits, rare nouns, extended
 *   with typical head nouns ("SYN packet");
 * - the optional local model: terms with a specialization rating (1-5);
 * - the caller: terms the reader is declared not to know (`unknownConcepts`).
 */
import { isKnownConcept, normalizeTermKey, subjectProfile } from "../audience.js";
import { EVERYDAY_WORDS } from "../lexicon/everyday.js";
import { wordZipf } from "../lexicon/frequency.js";
import { STOPWORDS } from "../lexicon/phrases.js";
import type { DocumentModel, Token } from "../text/segment.js";
import type { Audience, Level3 } from "../types.js";
import { explanationAt, findDefinitionSentences, type Explanation } from "./definitions.js";

/** "declared": the caller listed the term in `unknownConcepts`. */
export type TermSignal = "acronym" | "name" | "code_like" | "rare_word" | "phrase" | "model" | "declared";

export interface TermOccurrence {
  start: number;
  end: number;
  sentenceIndex: number;
}

export interface Term {
  key: string;
  text: string;
  /** Occurrences that stand for this term (not part of a longer term). */
  occurrences: TermOccurrence[];
  /** All occurrences, also those inside longer terms (used to find explanations). */
  allOccurrences: TermOccurrence[];
  signals: Set<TermSignal>;
  /** Familiarity of the least familiar word of the term (Zipf; 0 = unknown word). */
  zipf: number;
  /** Specialization rating from the local model (1 everyday .. 5 specialist). */
  rating?: number;
  known: boolean;
  /** Another subject the reader knows this term from (their other knowledge, judged by the local model). */
  knownFrom?: string;
  /** Made of everyday words only ("random passwords"): the reader can probably work out the meaning. */
  transparent: boolean;
  needsExplanation: boolean;
  /** Confidence that the term needs an explanation for this reader. */
  confidence: Level3;
  explanation: Explanation | null;
}

export interface ModelTerm {
  text: string;
  rating: number;
}

/** Nouns that often end a multi-word term ("SYN packet", "IAM roles", "PAM site"). */
const HEAD_NOUNS = new Set(
  `packet packets role roles key keys site sites record records server servers flow flows token tokens endpoint
  endpoints clause clauses column columns table tables index indexes protocol protocols layer layers address
  addresses port ports model models inhibitor inhibitors monitoring adapter adapters schedule precision
  checkpointing algorithm algorithms query queries thread threads variable variables pointer pointers interface
  interfaces framework library module modules signal signals state states gateway balancer proxy certificate
  certificates hash hashes signature signatures verifier hierarchy resolver nameserver nameservers account
  accounts policy policies cluster clusters node nodes queue queues cache caches header headers request requests
  response responses method methods function functions class classes object objects service services rate rates
  curve curves mode modes level levels pipeline pipelines branch branches commit commits container containers
  image images volume volumes cycle cycles test tests chain chains fund funds bond bonds ratio ratios receptor
  receptors enzyme enzymes gene genes sequence sequences break breaks therapy therapies index`
    .split(/\s+/)
    .filter(Boolean),
);

/** Word endings typical of adjectives, verbs and adverbs: such rare words are vocabulary, not terms. */
const NON_NOUN_ENDING = /(?:ous|ful|ive|able|ible|less|ly|ed|ing|ize|izes|ise|ises|ify|ifies|ish)$/;

export function isLikelyNoun(lower: string): boolean {
  return !NON_NOUN_ENDING.test(lower);
}

function lettersOf(text: string): string {
  return text.replace(/[^A-Za-z]/g, "");
}

function tokenZipf(token: Token): number {
  return wordZipf(token.lower);
}

/** Classifies a single token as a possible term, or null. */
function tokenSignal(token: Token): TermSignal | null {
  if (token.kind !== "word" || token.text.length < 2) return null;
  const letters = lettersOf(token.text);
  const zipf = tokenZipf(token);
  if (token.isAllCaps && letters.length >= 2 && letters.length <= 8) {
    // Upper-case ordinary words ("WHERE", "NOT") are keywords or emphasis, not acronyms.
    if (letters.length >= 4 && zipf >= 3.5) return null;
    return "acronym";
  }
  if (token.hasDigit) return "code_like";
  if (token.isMixedCase) return "name";
  if (token.isCapitalized && !token.sentenceInitial && zipf < 3.0) return "name";
  if (token.isCapitalized && token.sentenceInitial && zipf < 2.8 && !EVERYDAY_WORDS.has(token.lower)) return "name";
  return null;
}

interface RawCandidate {
  text: string;
  start: number;
  end: number;
  sentenceIndex: number;
  signal: TermSignal;
  zipf: number;
}

function ruleCandidates(doc: DocumentModel, audience: Audience): RawCandidate[] {
  const profile = subjectProfile(audience);
  const out: RawCandidate[] = [];
  const counts = new Map<string, number>();
  for (const word of doc.words) counts.set(word.lower, (counts.get(word.lower) ?? 0) + 1);

  for (const sentence of doc.sentences) {
    const words = sentence.words;
    for (let i = 0; i < words.length; i++) {
      const token = words[i]!;
      let signal = tokenSignal(token);
      const zipf = tokenZipf(token);
      const novice = audience.subjectLevel === "none" || audience.subjectLevel === "beginner";
      if (!signal && token.kind === "word" && !token.isCapitalized && token.text.length >= 4) {
        const rare =
          (novice ? zipf < profile.termZipf : zipf === 0) && !EVERYDAY_WORDS.has(token.lower) && isLikelyNoun(token.lower);
        if (rare) {
          const next = words[i + 1];
          const strong =
            zipf < 2.8 ||
            (counts.get(token.lower) ?? 0) >= 2 ||
            (next !== undefined && HEAD_NOUNS.has(next.lower) && next.start - token.end <= 1);
          if (strong) signal = "rare_word";
        }
      }
      if (!signal) continue;
      let start = token.start;
      let end = token.end;
      let text = token.text;
      let minZipf = signal === "acronym" ? wordZipf(token.lower) : zipf;
      // Extend with following head nouns or adjacent rare words: "SYN packet", "Cas9 nuclease".
      let j = i + 1;
      while (j < words.length && j <= i + 2) {
        const next = words[j]!;
        if (next.start - end > 1) break;
        const nextZipf = tokenZipf(next);
        const nextIsTermish = HEAD_NOUNS.has(next.lower) || tokenSignal(next) !== null;
        if (!nextIsTermish) break;
        end = next.end;
        minZipf = Math.min(minZipf, nextZipf);
        j++;
      }
      // Extend with a preceding hyphenated or rare modifier: "three-way handshake", "guide RNA".
      const previous = words[i - 1];
      if (previous && token.start - previous.end <= 1 && previous.kind === "word") {
        const prevZipf = tokenZipf(previous);
        if (previous.text.includes("-") || (prevZipf < profile.termZipf && !previous.isCapitalized)) {
          start = previous.start;
          minZipf = Math.min(minZipf, prevZipf);
        }
      }
      text = doc.text.original.slice(start, end);
      out.push({ text, start, end, sentenceIndex: sentence.index, signal: end > token.end || start < token.start ? "phrase" : signal, zipf: minZipf });
      i = Math.max(i, j - 1);
    }
  }
  return out;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** All occurrences of a term in the prose (case-insensitive, singular/plural tolerant). */
export function findOccurrences(doc: DocumentModel, term: string): Array<{ start: number; end: number }> {
  const trimmed = term.trim().replace(/^(?:the|an?)\s+/i, "");
  if (trimmed.length < 2) return [];
  let base = trimmed;
  if (/[a-z]s$/i.test(base) && !/ss$/i.test(base) && base.length > 3) base = base.slice(0, -1);
  const body = base.split(/\s+/).map(escapeRegExp).join("\\s+");
  const pattern = new RegExp(`(?<![A-Za-z0-9])${body}(?:s|es)?(?![A-Za-z0-9])`, "gi");
  const found: Array<{ start: number; end: number }> = [];
  for (const match of doc.text.masked.matchAll(pattern)) {
    const start = match.index ?? 0;
    found.push({ start, end: start + match[0].length });
  }
  return found;
}

export function sentenceIndexAt(doc: DocumentModel, offset: number): number {
  let lo = 0;
  let hi = doc.sentences.length - 1;
  let best = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const sentence = doc.sentences[mid]!;
    if (sentence.start <= offset) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

function termZipf(text: string): number {
  const words = text.match(/[A-Za-z][A-Za-z0-9'’-]*/g) ?? [];
  if (words.length === 0) return 0;
  return Math.min(...words.map((w) => wordZipf(w)));
}

/** Signals that mark a term as opaque even when its words are common ("SYN", "Cas9", "Kubernetes"). */
function hasOpaqueSignal(term: Term): boolean {
  return term.signals.has("acronym") || term.signals.has("code_like") || term.signals.has("name");
}

/** The caller said the reader does not know this term. */
export function isDeclaredUnknown(term: Term): boolean {
  return term.signals.has("declared");
}

function isTransparent(term: Term): boolean {
  if (hasOpaqueSignal(term) || isDeclaredUnknown(term)) return false;
  const words = term.text.match(/[A-Za-z][A-Za-z'’]*/g) ?? [];
  return words.length > 0 && words.every((w) => wordZipf(w) >= 4.0);
}

function decide(term: Term, audience: Audience): void {
  const profile = subjectProfile(audience);
  term.transparent = isTransparent(term);
  if (isDeclaredUnknown(term)) {
    term.known = false;
    term.needsExplanation = true;
    term.confidence = "high";
    return;
  }
  if (term.known) {
    term.needsExplanation = false;
    term.confidence = "high";
    return;
  }
  if (term.rating !== undefined) {
    term.needsExplanation = term.rating >= profile.explainFromRating;
    const margin = term.rating - profile.explainFromRating;
    const strongRule = term.signals.has("acronym") || term.signals.has("code_like");
    term.confidence = !term.needsExplanation ? "medium" : margin >= 1 || strongRule ? "high" : "medium";
    return;
  }
  // Rules only.
  if (!Number.isFinite(profile.explainFromRating)) {
    term.needsExplanation = false;
    term.confidence = "medium";
    return;
  }
  if (term.signals.has("acronym") || term.signals.has("code_like")) {
    term.needsExplanation = term.zipf < profile.termZipf;
    term.confidence = term.zipf === 0 ? "high" : "medium";
    return;
  }
  term.needsExplanation = term.zipf < profile.termZipf;
  term.confidence = term.signals.has("name") || term.zipf >= 2.8 ? "low" : "medium";
}

/**
 * "Use the XYZ" from the model is the acronym "XYZ" with function words around it: a finding on the whole phrase
 * would hide the acronym. Returns the text of the strong rule candidate, or the input unchanged.
 */
function trimToStrongCandidate(text: string, terms: Map<string, Term>): string {
  const key = normalizeTermKey(text);
  for (const term of terms.values()) {
    if (term.key === key || !(term.signals.has("acronym") || term.signals.has("code_like"))) continue;
    const index = ` ${key} `.indexOf(` ${term.key} `);
    if (index < 0) continue;
    const rest = `${key.slice(0, index)} ${key.slice(index + term.key.length)}`.split(" ").filter(Boolean);
    if (rest.length > 0 && rest.every((word) => STOPWORDS.has(word))) return term.text;
  }
  return text;
}

/**
 * Builds the term list. Model terms (if any) decide familiarity; rule candidates
 * that the model saw but did not list are dropped unless they are strong signals.
 */
export function analyzeTerms(doc: DocumentModel, audience: Audience, modelTerms: ModelTerm[] | null): Term[] {
  const terms = new Map<string, Term>();
  const add = (text: string, signal: TermSignal, rating?: number) => {
    const key = normalizeTermKey(text);
    if (!key || key.length < 2) return;
    let term = terms.get(key);
    if (!term) {
      const occurrences = findOccurrences(doc, text).map((o) => ({ ...o, sentenceIndex: sentenceIndexAt(doc, o.start) }));
      if (occurrences.length === 0) return;
      term = {
        key,
        text: doc.text.original.slice(occurrences[0]!.start, occurrences[0]!.end),
        occurrences,
        allOccurrences: occurrences,
        signals: new Set(),
        zipf: termZipf(text),
        known: isKnownConcept(audience, text),
        transparent: false,
        needsExplanation: false,
        confidence: "low",
        explanation: null,
      };
      terms.set(key, term);
    }
    term.signals.add(signal);
    if (rating !== undefined) term.rating = Math.max(term.rating ?? 0, rating);
  };

  for (const candidate of ruleCandidates(doc, audience)) add(candidate.text, candidate.signal);
  // Terms the caller declared unknown are matched literally (never as patterns); function words are ignored.
  for (const concept of audience.unknownConcepts) {
    if (!STOPWORDS.has(concept.toLowerCase())) add(concept, "declared");
  }
  if (modelTerms) {
    for (const modelTerm of modelTerms) {
      // "multi-factor authentication (MFA)" is two terms.
      const pair = /^(.+?)\s*\(([^()]+)\)$/.exec(modelTerm.text.trim());
      const parts = pair ? [pair[1]!, pair[2]!] : [modelTerm.text];
      for (const part of parts) {
        const trimmed = trimToStrongCandidate(part, terms);
        // The rating of "Use the XYZ" is mostly about its function words: the acronym keeps the rules' judgment.
        if (trimmed !== part) add(trimmed, "model");
        else add(part, "model", modelTerm.rating);
      }
    }
    // Rule candidates the model did not confirm: keep strong signals only, as rules-only decisions.
    // Words missing from the frequency list ("hyperparameter") are strong signals too.
    for (const [key, term] of terms) {
      if (term.signals.has("model")) continue;
      const strong =
        term.signals.has("acronym") || term.signals.has("code_like") || term.signals.has("declared") || term.zipf === 0;
      if (!strong) terms.delete(key);
    }
  }

  // A term contained in a longer term at the same position is represented by the longer one,
  // unless it also occurs on its own.
  const list = [...terms.values()];
  for (const term of list) {
    const containers = list.filter(
      (other) => other !== term && other.key.length > term.key.length && other.key.includes(term.key),
    );
    if (containers.length === 0) continue;
    const standalone = term.occurrences.filter(
      (o) => !containers.some((c) => c.occurrences.some((co) => co.start <= o.start && co.end >= o.end)),
    );
    if (standalone.length === 0) {
      // Keep the model rating of the part on the container when it is higher.
      for (const container of containers) {
        if (term.rating !== undefined) container.rating = Math.max(container.rating ?? 0, term.rating);
        for (const signal of term.signals) if (signal !== "rare_word") container.signals.add(signal);
      }
      terms.delete(term.key);
    } else {
      term.occurrences = standalone;
    }
  }

  const result = [...terms.values()];
  const definitions = findDefinitionSentences(doc);
  for (const term of result) {
    term.occurrences.sort((a, b) => a.start - b.start);
    decide(term, audience);
    const isAcronym = term.signals.has("acronym");
    for (const occurrence of term.allOccurrences) {
      const sentence = doc.sentences[occurrence.sentenceIndex]!;
      const explanation = explanationAt(doc, sentence, occurrence.start, occurrence.end, isAcronym);
      if (explanation) {
        term.explanation = explanation;
        break;
      }
    }
    // A definition sentence whose subject ends with the term: "A load balancer is ..." explains "balancer".
    const definition = definitions.find((d) => {
      const subject = normalizeTermKey(d.subject);
      return subject === term.key || subject.endsWith(` ${term.key}`);
    });
    if (definition && (!term.explanation || definition.sentenceIndex < term.explanation.sentenceIndex)) {
      term.explanation = {
        kind: "definition",
        sentenceIndex: definition.sentenceIndex,
        start: definition.bodyStart,
        end: definition.bodyEnd,
      };
    }
  }
  return result.sort((a, b) => a.occurrences[0]!.start - b.occurrences[0]!.start);
}

/** An explanation that the local model pointed at: a passage of the text (absolute offsets). */
export interface ModelExplanation {
  key: string;
  start: number;
  end: number;
}

/**
 * Accepts explanations found by the model only when the text supports them: the passage
 * must not merely use the term ("The client sends a SYN packet" is not an explanation of
 * "SYN packet") and must be in the sentence of an occurrence or right next to it.
 * Returns the number of accepted explanations.
 */
export function applyModelExplanations(doc: DocumentModel, terms: Term[], explanations: ModelExplanation[]): number {
  let accepted = 0;
  for (const found of explanations) {
    const term = terms.find((t) => t.key === found.key);
    if (!term || term.explanation) continue;
    const occurrences = findOccurrences(doc, term.text);
    if (occurrences.some((o) => o.start < found.end && o.end > found.start)) continue;
    const sentenceIndex = sentenceIndexAt(doc, found.start);
    const near = term.allOccurrences.some((o) => Math.abs(o.sentenceIndex - sentenceIndex) <= 1);
    if (!near) continue;
    term.explanation = { kind: "model", sentenceIndex, start: found.start, end: found.end };
    accepted++;
  }
  return accepted;
}
