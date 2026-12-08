/**
 * Implementation-neutral benchmark: case loading, validation and scoring.
 * See benchmark/README.md for the case format and the matching rules.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const GROUPS = ["terminology", "prerequisite", "logic", "clarity", "language", "density", "redundancy"] as const;
export type Group = (typeof GROUPS)[number];
export type Severity = "high" | "medium" | "low";

export interface ExpectedIssue {
  anchor: string;
  groups: Group[];
  note?: string;
}

export interface BenchmarkCase {
  schemaVersion: 1;
  id: string;
  /** "dev" and "test" are the main sets; other case sets may use their own name. */
  split: string;
  textType: string;
  domain: string;
  audience: {
    subjectLevel: string;
    languageLevel: string;
    detailLevel: string;
    subject?: string;
    knownConcepts?: string[];
    otherKnowledge?: Array<{ subject: string; level: string }>;
  };
  text: string;
  expected: {
    verdict: "pass" | "needs_revision";
    issues: ExpectedIssue[];
    mustNotFlag: Array<{ anchor: string; note?: string }>;
  };
  pairId?: string;
  annotationNotes?: string;
}

/** What an adapter returns for one case, whatever the implementation. */
export interface NormalizedFinding {
  start?: number;
  end?: number;
  quote?: string;
  group?: Group | string;
  severity?: Severity;
}

export interface NormalizedResult {
  verdict: "pass" | "needs_revision" | null;
  findings: NormalizedFinding[];
}

export function loadCases(root: string, split: "dev" | "test" | "all"): BenchmarkCase[] {
  const splits = split === "all" ? ["dev", "test"] : [split];
  const cases: BenchmarkCase[] = [];
  for (const s of splits) {
    const dir = join(root, s);
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
      cases.push(JSON.parse(readFileSync(join(dir, file), "utf8")) as BenchmarkCase);
    }
  }
  return cases;
}

/** All cases in one directory (for case sets outside dev/test, e.g. another implementation's examples). */
export function loadCaseDirectory(dir: string): BenchmarkCase[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((file) => JSON.parse(readFileSync(join(dir, file), "utf8")) as BenchmarkCase);
}

export function checkCases(cases: BenchmarkCase[]): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const c of cases) {
    if (ids.has(c.id)) errors.push(`${c.id}: duplicate id`);
    ids.add(c.id);
    if (c.schemaVersion !== 1) errors.push(`${c.id}: unsupported schemaVersion`);
    if (!["pass", "needs_revision"].includes(c.expected.verdict)) errors.push(`${c.id}: bad verdict`);
    if (c.expected.verdict === "pass" && c.expected.issues.length > 0) errors.push(`${c.id}: pass case with issues`);
    for (const issue of c.expected.issues) {
      if (!c.text.includes(issue.anchor)) errors.push(`${c.id}: anchor not in text: ${issue.anchor}`);
      if (issue.groups.length === 0 || issue.groups.some((g) => !GROUPS.includes(g))) {
        errors.push(`${c.id}: bad groups for ${issue.anchor}`);
      }
    }
    for (const item of c.expected.mustNotFlag) {
      if (!c.text.includes(item.anchor)) errors.push(`${c.id}: mustNotFlag anchor not in text: ${item.anchor}`);
    }
  }
  return errors;
}

function occurrences(text: string, anchor: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let from = 0;
  while (from <= text.length) {
    const index = text.indexOf(anchor, from);
    if (index < 0) break;
    out.push([index, index + anchor.length]);
    from = index + 1;
  }
  return out;
}

function normalizeSpace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Resolves a finding to a span in the text: offsets if valid, otherwise its quote. */
export function locate(text: string, finding: NormalizedFinding): [number, number] | null {
  if (
    typeof finding.start === "number" &&
    typeof finding.end === "number" &&
    finding.start >= 0 &&
    finding.end <= text.length &&
    finding.end > finding.start
  ) {
    return [finding.start, finding.end];
  }
  if (finding.quote) {
    const quote = normalizeSpace(finding.quote.replace(/\s\.\.\.\s.*$/, ""));
    if (quote.length >= 2) {
      const direct = text.indexOf(quote);
      if (direct >= 0) return [direct, direct + finding.quote.length];
      const flat = normalizeSpace(text);
      const index = flat.indexOf(quote);
      if (index >= 0) return [index, index + quote.length];
    }
  }
  return null;
}

/**
 * A finding matches an expected issue when it covers at least half of an
 * occurrence of the anchor and, for short anchors (<= 30 characters), it is
 * targeted: no longer than 3x the anchor + 20 characters. A sentence-level
 * finding therefore cannot claim the individual terms inside the sentence.
 */
export function matchesAnchor(span: [number, number], anchor: [number, number]): boolean {
  const anchorLength = anchor[1] - anchor[0];
  const overlap = Math.min(span[1], anchor[1]) - Math.max(span[0], anchor[0]);
  if (overlap < anchorLength * 0.5) return false;
  if (anchorLength > 30) return true;
  return span[1] - span[0] <= anchorLength * 3 + 20;
}

/** A "must not flag" anchor is violated by a targeted finding on it. */
export function violatesAnchor(span: [number, number], anchor: [number, number]): boolean {
  const overlap = Math.min(span[1], anchor[1]) - Math.max(span[0], anchor[0]);
  if (overlap <= 0) return false;
  return span[1] - span[0] <= anchor[1] - anchor[0] + 40;
}

export interface CaseScore {
  id: string;
  split: string;
  expectedVerdict: "pass" | "needs_revision";
  verdict: "pass" | "needs_revision" | null;
  verdictCorrect: boolean;
  expectedIssues: number;
  matchedStrict: number;
  matchedLenient: number;
  missed: Array<{ anchor: string; groups: Group[] }>;
  byGroup: Record<string, { expected: number; matched: number }>;
  mustNotFlag: number;
  falseFlags: string[];
  findings: number;
  unlocated: number;
  /** Medium/high findings on a case that should pass. */
  cleanCaseAlarms: number;
  durationMs: number;
  error?: string;
  pairId?: string;
}

export function scoreCase(c: BenchmarkCase, result: NormalizedResult | null, durationMs: number, error?: string): CaseScore {
  const score: CaseScore = {
    id: c.id,
    split: c.split,
    expectedVerdict: c.expected.verdict,
    verdict: result?.verdict ?? null,
    verdictCorrect: result?.verdict === c.expected.verdict,
    expectedIssues: c.expected.issues.length,
    matchedStrict: 0,
    matchedLenient: 0,
    missed: [],
    byGroup: {},
    mustNotFlag: c.expected.mustNotFlag.length,
    falseFlags: [],
    findings: result?.findings.length ?? 0,
    unlocated: 0,
    cleanCaseAlarms: 0,
    durationMs,
    ...(error ? { error } : {}),
    ...(c.pairId ? { pairId: c.pairId } : {}),
  };
  const located = (result?.findings ?? []).map((f) => ({ finding: f, span: locate(c.text, f) }));
  score.unlocated = located.filter((l) => l.span === null).length;

  for (const issue of c.expected.issues) {
    const anchors = occurrences(c.text, issue.anchor);
    const hits = located.filter((l) => l.span && anchors.some((a) => matchesAnchor(l.span!, a)));
    const strict = hits.some((h) => issue.groups.includes(h.finding.group as Group));
    for (const group of issue.groups.slice(0, 1)) {
      const entry = (score.byGroup[group] ??= { expected: 0, matched: 0 });
      entry.expected++;
      if (strict) entry.matched++;
    }
    if (strict) score.matchedStrict++;
    if (hits.length > 0) score.matchedLenient++;
    else score.missed.push({ anchor: issue.anchor, groups: issue.groups });
  }
  for (const item of c.expected.mustNotFlag) {
    const anchors = occurrences(c.text, item.anchor);
    if (located.some((l) => l.span && anchors.some((a) => violatesAnchor(l.span!, a)))) {
      score.falseFlags.push(item.anchor);
    }
  }
  if (c.expected.verdict === "pass") {
    score.cleanCaseAlarms = (result?.findings ?? []).filter((f) => f.severity !== "low").length;
  }
  return score;
}

export interface Summary {
  cases: number;
  errors: number;
  verdictAccuracy: number;
  verdictAccuracyNeedsRevision: number;
  verdictAccuracyPass: number;
  pairsBothCorrect: string;
  recallStrict: number;
  recallLenient: number;
  recallByGroup: Record<string, string>;
  mustNotFlagViolations: string;
  cleanCaseAlarmsPerCase: number;
  findingsPerCase: number;
  unlocatedFindings: number;
  meanDurationMs: number;
  p95DurationMs: number;
}

function ratio(a: number, b: number): number {
  return b === 0 ? 0 : Math.round((a / b) * 1000) / 1000;
}

export function summarize(scores: CaseScore[]): Summary {
  const needs = scores.filter((s) => s.expectedVerdict === "needs_revision");
  const pass = scores.filter((s) => s.expectedVerdict === "pass");
  const expected = scores.reduce((sum, s) => sum + s.expectedIssues, 0);
  const byGroup: Record<string, { expected: number; matched: number }> = {};
  for (const s of scores) {
    for (const [group, entry] of Object.entries(s.byGroup)) {
      const total = (byGroup[group] ??= { expected: 0, matched: 0 });
      total.expected += entry.expected;
      total.matched += entry.matched;
    }
  }
  const pairs = new Map<string, CaseScore[]>();
  for (const s of scores) if (s.pairId) pairs.set(s.pairId, [...(pairs.get(s.pairId) ?? []), s]);
  const completePairs = [...pairs.values()].filter((p) => p.length >= 2);
  const durations = scores.map((s) => s.durationMs).sort((a, b) => a - b);
  const mustNotFlag = scores.reduce((sum, s) => sum + s.mustNotFlag, 0);
  const violations = scores.reduce((sum, s) => sum + s.falseFlags.length, 0);
  return {
    cases: scores.length,
    errors: scores.filter((s) => s.error).length,
    verdictAccuracy: ratio(scores.filter((s) => s.verdictCorrect).length, scores.length),
    verdictAccuracyNeedsRevision: ratio(needs.filter((s) => s.verdictCorrect).length, needs.length),
    verdictAccuracyPass: ratio(pass.filter((s) => s.verdictCorrect).length, pass.length),
    pairsBothCorrect: `${completePairs.filter((p) => p.every((s) => s.verdictCorrect)).length}/${completePairs.length}`,
    recallStrict: ratio(scores.reduce((sum, s) => sum + s.matchedStrict, 0), expected),
    recallLenient: ratio(scores.reduce((sum, s) => sum + s.matchedLenient, 0), expected),
    recallByGroup: Object.fromEntries(
      Object.entries(byGroup)
        .sort()
        .map(([group, e]) => [group, `${e.matched}/${e.expected}`]),
    ),
    mustNotFlagViolations: `${violations}/${mustNotFlag}`,
    cleanCaseAlarmsPerCase: ratio(pass.reduce((sum, s) => sum + s.cleanCaseAlarms, 0), pass.length),
    findingsPerCase: ratio(scores.reduce((sum, s) => sum + s.findings, 0), scores.length),
    unlocatedFindings: scores.reduce((sum, s) => sum + s.unlocated, 0),
    meanDurationMs: Math.round(durations.reduce((sum, d) => sum + d, 0) / Math.max(1, durations.length)),
    p95DurationMs: durations[Math.min(durations.length - 1, Math.floor(durations.length * 0.95))] ?? 0,
  };
}

export function formatSummary(name: string, split: string, summary: Summary): string {
  const rows: Array<[string, string]> = [
    ["Cases", `${summary.cases} (${split})${summary.errors ? `, ${summary.errors} errors` : ""}`],
    ["Verdict accuracy", `${summary.verdictAccuracy} (needs revision: ${summary.verdictAccuracyNeedsRevision}, pass: ${summary.verdictAccuracyPass})`],
    ["Audience pairs, both verdicts right", summary.pairsBothCorrect],
    ["Issue recall (strict group / any group)", `${summary.recallStrict} / ${summary.recallLenient}`],
    ["Recall by group (strict)", Object.entries(summary.recallByGroup).map(([g, v]) => `${g} ${v}`).join(", ")],
    ["Must-not-flag violations", summary.mustNotFlagViolations],
    ["Medium/high findings per clean case", String(summary.cleanCaseAlarmsPerCase)],
    ["Findings per case", String(summary.findingsPerCase)],
    ["Unlocated findings", String(summary.unlocatedFindings)],
    ["Mean / p95 duration", `${summary.meanDurationMs} ms / ${summary.p95DurationMs} ms`],
  ];
  return [`### ${name}`, "", "| Metric | Value |", "| --- | --- |", ...rows.map(([k, v]) => `| ${k} | ${v} |`)].join("\n");
}
