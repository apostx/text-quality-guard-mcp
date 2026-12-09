/**
 * Orchestration: rules + optional local model -> ranked findings, verdict,
 * metrics and an honest statement of how reliable the result is.
 */
import { normalizeAudience, type AudienceInput } from "./audience.js";
import { levelValue, maxLevel, quoteOf, type FindingDraft } from "./analysis/draft.js";
import { computeMetrics, englishShare } from "./analysis/metrics.js";
import {
  clarityFindings,
  densityFindings,
  languageFindings,
  logicFindings,
  openingReferenceFindings,
  redundancyFindings,
  terminologyFindings,
  unnecessaryExplanationFindings,
  type RuleContext,
} from "./analysis/rules.js";
import { analyzeTerms, applyModelExplanations, isDeclaredUnknown } from "./analysis/terms.js";
import type { ModelAnalysis, ModelAnalyzer, ModelBudget } from "./model/analyzer.js";
import { buildDocument } from "./text/segment.js";
import {
  CATEGORY_GROUP,
  type Finding,
  type Level3,
  type Reliability,
  type ValidationResult,
  type Verdict,
} from "./types.js";

export type ModelUse = "auto" | "never";

export interface ValidateOptions {
  /** "auto": use the local model when one is configured (default). "never": rules only. */
  useModel?: ModelUse;
  /** Maximum number of findings returned (most important first). */
  maxFindings?: number;
  signal?: AbortSignal;
}

export interface ValidatorDeps {
  model: ModelAnalyzer | null;
  /** Why no model is available, reported in the reliability notes. */
  modelUnavailableReason?: string;
}

const SEVERITY_WEIGHT: Record<Level3, number> = { high: 3, medium: 2, low: 0.5 };
const CONFIDENCE_WEIGHT: Record<Level3, number> = { high: 1, medium: 0.8, low: 0.5 };

/** How much a finding counts towards the verdict. */
export function findingWeight(finding: Pick<Finding, "severity" | "confidence">): number {
  return SEVERITY_WEIGHT[finding.severity] * CONFIDENCE_WEIGHT[finding.confidence];
}

/** Removes duplicates: same category and overlapping span -> keep the stronger one. */
function merge(drafts: FindingDraft[]): FindingDraft[] {
  const sorted = [...drafts].sort((a, b) => findingWeight(b) - findingWeight(a) || a.start - b.start);
  const kept: FindingDraft[] = [];
  for (const draft of sorted) {
    // Same category and (nearly) the same passage; findings of different granularity stay separate.
    const twin = kept.find((k) => {
      if (k.category !== draft.category) return false;
      const overlap = Math.min(k.end, draft.end) - Math.max(k.start, draft.start);
      return overlap > 0 && overlap >= 0.5 * Math.max(k.end - k.start, draft.end - draft.start);
    });
    if (twin) {
      if (twin.source !== draft.source) twin.source = "rules+model";
      twin.confidence = maxLevel(twin.confidence, draft.confidence);
      continue;
    }
    // A word already reported as a term does not need a vocabulary finding too.
    if (
      draft.category === "difficult_word" &&
      kept.some((k) => CATEGORY_GROUP[k.category] === "terminology" && draft.start < k.end && draft.end > k.start)
    ) {
      continue;
    }
    kept.push({ ...draft });
  }
  return kept;
}

function modelIssueDrafts(analysis: ModelAnalysis, existing: FindingDraft[]): FindingDraft[] {
  const drafts: FindingDraft[] = [];
  for (const issue of analysis.issues) {
    // A rule finding of the same kind at the same place confirms the model.
    const confirmed = existing.find(
      (d) => CATEGORY_GROUP[d.category] === CATEGORY_GROUP[issue.category] && d.start < issue.end && d.end > issue.start,
    );
    if (confirmed) {
      confirmed.source = "rules+model";
      confirmed.confidence = "medium";
      continue;
    }
    const suggestion =
      issue.category === "missing_prerequisite"
        ? "Add the background knowledge the reader needs, or link this step to something the reader already knows."
        : issue.category === "missing_logical_connection"
          ? "Add the missing reasoning step: say why this follows."
          : "Make it concrete: say exactly what happens, with an example.";
    drafts.push({
      category: issue.category,
      severity: "medium",
      confidence: "low",
      source: "model",
      start: issue.start,
      end: issue.end,
      message: `Possible problem for this reader: ${issue.problem.replace(/\.$/, "")}.`,
      suggestion,
    });
  }
  return drafts;
}

/**
 * Low-severity findings count by how dense they are: the score was calibrated on texts of up to about this many
 * words, and a longer text collects more small hints without being harder to read.
 */
const LOW_SEVERITY_REFERENCE_WORDS = 100;

/**
 * "needs_revision" when there is a likely high-severity problem, or when the weighted findings
 * add up to about two medium-severity problems (one medium problem alone still passes).
 */
export function decideVerdict(findings: ReadonlyArray<Pick<Finding, "severity" | "confidence">>, words: number): Verdict {
  const blocking = findings.some((f) => f.severity === "high" && f.confidence !== "low");
  const lowScale = Math.min(1, LOW_SEVERITY_REFERENCE_WORDS / Math.max(1, words));
  const score = findings.reduce((sum, f) => sum + findingWeight(f) * (f.severity === "low" ? lowScale : 1), 0);
  return blocking || score >= 3 ? "needs_revision" : "pass";
}

function summarize(verdict: Verdict, findings: Finding[], omitted: number): string {
  if (findings.length === 0) return "No comprehension problems found for this reader.";
  const counts = new Map<string, number>();
  for (const f of findings) counts.set(CATEGORY_GROUP[f.category], (counts.get(CATEGORY_GROUP[f.category]) ?? 0) + 1);
  const parts = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([group, n]) => `${n} ${group}`);
  const total = findings.length + omitted;
  const head = verdict === "pass" ? "Mostly understandable for this reader" : "Needs revision for this reader";
  return `${head}: ${total} finding(s) (${parts.join(", ")}${omitted > 0 ? `, ${omitted} more not shown` : ""}).`;
}

export async function validateText(
  text: string,
  audienceInput: AudienceInput | undefined,
  deps: ValidatorDeps,
  options: ValidateOptions = {},
): Promise<ValidationResult> {
  const started = Date.now();
  const audience = normalizeAudience(audienceInput);
  const doc = buildDocument(text);
  const reliability: Reliability = { level: "high", notes: [], checksSkipped: [], model: null };

  let analysis: ModelAnalysis | null = null;
  let budget: ModelBudget | null = null;
  const wantModel = (options.useModel ?? "auto") === "auto";
  if (wantModel && deps.model && doc.sentences.length > 0) {
    try {
      await deps.model.prepare();
      budget = deps.model.createBudget(options.signal);
      analysis = await deps.model.analyze(doc, audience, budget);
      reliability.model = deps.model.modelName;
      reliability.notes.push(...analysis.notes);
      if (analysis.incomplete) reliability.level = "medium";
      if (analysis.calls === 0) analysis = null;
    } catch (error) {
      reliability.notes.push(
        `The local model failed (${error instanceof Error ? error.message : "unknown error"}); only rule-based checks ran.`,
      );
      analysis = null;
    }
  }
  if (!analysis) {
    reliability.level = "medium";
    reliability.checksSkipped.push("model_term_rating", "model_explanation_check");
    if (!wantModel) {
      reliability.notes.push("Rules only (model disabled for this call).");
    } else {
      reliability.notes.push(
        `Rules only${deps.modelUnavailableReason ? ` (${deps.modelUnavailableReason})` : ""}: unexplained terms are estimated from word frequency, and missing background knowledge or reasoning steps are only detected through simple signals.`,
      );
    }
  }

  const terms = analyzeTerms(doc, audience, analysis?.terms ?? null);
  if (analysis && deps.model && budget && audience.otherKnowledge.some((area) => area.level !== "none")) {
    // Terms of this subject that the reader may know from another subject ("compiler" for a web developer).
    const asked = terms.filter((t) => t.needsExplanation && !t.explanation && !isDeclaredUnknown(t));
    if (asked.length > 0) {
      try {
        const check = await deps.model.checkOtherKnowledge(
          audience.subject,
          audience.otherKnowledge,
          asked.map((t) => t.text),
          budget,
        );
        const knownFrom: string[] = [];
        for (const term of asked) {
          const area = check.known.get(term.text);
          if (area === undefined) continue;
          term.knownFrom = area;
          term.needsExplanation = false;
          knownFrom.push(`"${term.text}" (${area})`);
        }
        if (knownFrom.length > 0) {
          const listed = knownFrom.slice(0, 10).join(", ") + (knownFrom.length > 10 ? `, and ${knownFrom.length - 10} more` : "");
          reliability.notes.push(`Not reported because the reader probably knows them from another subject: ${listed}.`);
        }
        reliability.notes.push(...check.notes);
        if (check.incomplete) reliability.level = "medium";
      } catch (error) {
        reliability.notes.push(
          `The local model could not check what the reader knows from other subjects (${error instanceof Error ? error.message : "unknown error"}).`,
        );
      }
    }
  }
  if (analysis && deps.model && budget) {
    // Terms the rules found no explanation for: maybe the text explains them in other words.
    const queries = terms
      .filter((t) => t.needsExplanation && !t.explanation)
      .map((t) => ({ key: t.key, text: t.text, start: t.occurrences[0]!.start }));
    try {
      const check = await deps.model.checkExplanations(doc, queries, budget);
      applyModelExplanations(doc, terms, check.explanations);
      reliability.notes.push(...check.notes);
      if (check.incomplete) reliability.level = "medium";
    } catch (error) {
      reliability.notes.push(
        `The local model could not check term explanations (${error instanceof Error ? error.message : "unknown error"}).`,
      );
    }
  }
  const context: RuleContext = { doc, audience, terms };
  let drafts: FindingDraft[] = [
    ...terminologyFindings(context),
    ...unnecessaryExplanationFindings(context),
    ...densityFindings(context),
    ...languageFindings(context),
    ...clarityFindings(context),
    ...openingReferenceFindings(context),
    ...logicFindings(context),
    ...redundancyFindings(context),
  ];
  if (analysis) drafts = [...drafts, ...modelIssueDrafts(analysis, drafts)];
  const merged = merge(drafts);

  const ranked = merged.sort(
    (a, b) => levelValue(b.severity) - levelValue(a.severity) || findingWeight(b) - findingWeight(a) || a.start - b.start,
  );
  const limit = Math.max(1, options.maxFindings ?? 40);
  const findings: Finding[] = ranked.slice(0, limit).map((draft, i) => ({
    id: `F${i + 1}`,
    category: draft.category,
    group: CATEGORY_GROUP[draft.category],
    severity: draft.severity,
    confidence: draft.confidence,
    source: draft.source,
    start: draft.start,
    end: draft.end,
    quote: quoteOf(text, draft.start, draft.end),
    message: draft.message,
    suggestion: draft.suggestion,
    ...(draft.terms ? { terms: draft.terms } : {}),
  }));
  const omittedFindings = Math.max(0, ranked.length - findings.length);
  const metrics = computeMetrics(doc, audience, terms);
  const verdict = decideVerdict(ranked, metrics.words);
  if (metrics.words < 15) {
    reliability.level = "low";
    reliability.notes.push("The text is very short; there is little evidence to judge it.");
  }
  if (englishShare(doc) < 0.6) {
    reliability.level = "low";
    reliability.notes.push("The text does not look like English; this validator only supports English.");
  }
  const codeChars = doc.text.ranges.filter((r) => r.kind === "code_block").reduce((sum, r) => sum + r.end - r.start, 0);
  if (text.length > 0 && codeChars / text.length > 0.6) {
    reliability.notes.push("Most of the text is code; only the prose around it was checked.");
  }
  reliability.notes.push(
    "Findings are estimates for a typical reader with the given profile; confidence shows how sure each one is.",
  );

  return {
    verdict,
    summary: summarize(verdict, findings, omittedFindings),
    audience,
    findings,
    omittedFindings,
    metrics,
    reliability,
    durationMs: Date.now() - started,
  };
}
