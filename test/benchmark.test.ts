import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkCases, loadCaseDirectory, loadCases, matchesAnchor, scoreCase, violatesAnchor } from "../benchmark/lib.js";

const benchmarkRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "benchmark");
const casesRoot = join(benchmarkRoot, "cases");

describe("benchmark cases", () => {
  it("are valid and balanced across the splits", () => {
    const cases = loadCases(casesRoot, "all");
    expect(checkCases(cases)).toEqual([]);
    expect(cases.filter((c) => c.split === "dev").length).toBe(20);
    expect(cases.filter((c) => c.split === "test").length).toBe(20);
  });

  it("include a valid external case set", () => {
    const cases = loadCaseDirectory(join(benchmarkRoot, "external", "implementation-gpt"));
    expect(cases.length).toBe(26);
    expect(checkCases(cases)).toEqual([]);
  });
});

describe("matching rules", () => {
  it("accepts a finding on the anchor or slightly around it", () => {
    expect(matchesAnchor([10, 13], [10, 13])).toBe(true);
    expect(matchesAnchor([5, 20], [10, 13])).toBe(true);
    // A whole paragraph is not a finding about a three-letter term.
    expect(matchesAnchor([0, 300], [10, 13])).toBe(false);
    expect(matchesAnchor([20, 30], [10, 13])).toBe(false);
  });

  it("counts a must-not-flag violation only for focused findings", () => {
    expect(violatesAnchor([10, 13], [10, 13])).toBe(true);
    expect(violatesAnchor([0, 300], [10, 13])).toBe(false);
  });

  it("scores missed issues and false flags", () => {
    const [testCase] = loadCases(casesRoot, "dev");
    const first = testCase!.expected.issues[0]!;
    const start = testCase!.text.indexOf(first.anchor);
    const score = scoreCase(
      testCase!,
      { verdict: testCase!.expected.verdict, findings: [{ start, end: start + first.anchor.length, group: first.groups[0]! }] },
      1,
    );
    expect(score.verdictCorrect).toBe(true);
    expect(score.missed.map((m) => m.anchor)).not.toContain(first.anchor);
  });
});
