import { describe, expect, it } from "vitest";
import { compareTexts, type ComparisonResult } from "../src/compare.js";

const changes = (result: ComparisonResult) => result.findings.map((f) => `${f.category}:${f.change}`);

function expectExactPassages(source: string, revision: string, result: ComparisonResult) {
  for (const f of result.findings) {
    if (f.source) expect(source.slice(f.source.start, f.source.end).replace(/\s+/g, " ").trim()).toBe(f.source.quote);
    if (f.revision) expect(revision.slice(f.revision.start, f.revision.end).replace(/\s+/g, " ").trim()).toBe(f.revision.quote);
  }
}

describe("compareTexts", () => {
  it("finds nothing in an unchanged text", () => {
    const text = "Restart the server within 30 seconds. You must not delete the logs. See `make help`.";
    const result = compareTexts(text, text);
    expect(result.findings).toEqual([]);
    expect(result.verdict).toBe("no_changes_found");
  });

  it("reports lost, changed and added numbers, with units and limits", () => {
    const cases: Array<[string, string, string[], string]> = [
      ["Restart the server within 30 seconds.", "Restart the server quickly.", ["number:lost"], "check_changes"],
      ["The cache keeps results for 5 minutes.", "The cache keeps results for 10 minutes.", ["number:changed"], "check_changes"],
      ["The cache keeps results for 5 minutes.", "The cache keeps results for 5 hours.", ["number:changed"], "check_changes"],
      ["Passwords need at least 12 characters.", "Passwords need 12 characters.", ["number:changed"], "check_changes"],
      // An added number is reported, but alone it does not decide the verdict: rewrites add examples.
      ["The cache keeps results.", "The cache keeps results for 5 minutes.", ["number:added"], "no_changes_found"],
    ];
    for (const [source, revision, expected, verdict] of cases) {
      const result = compareTexts(source, revision);
      expect(changes(result), source).toEqual(expected);
      expect(result.verdict, source).toBe(verdict);
      expectExactPassages(source, revision, result);
    }
  });

  it("treats spelled-out and differently written numbers as the same", () => {
    for (const [source, revision] of [
      ["Keep three copies for five minutes.", "Keep 3 copies for 5 min."],
      ["It costs $1,000 and uses 50 percent of the CPU.", "It costs $1000 and uses 50% of the CPU."],
      ["Wait twenty-five seconds.", "Wait 25 s."],
      ["1. Install the tool.\n2. Run it.", "- Install the tool.\n- Run it."],
    ]) {
      expect(compareTexts(source!, revision!).findings, source).toEqual([]);
    }
  });

  it("reports lost, changed and added code and links", () => {
    const source = "Run `npm test` before you commit. See https://example.com/docs for details.";
    const result = compareTexts(source, "Run `npm run test` before you commit. See https://example.org/help for details.");
    expect(changes(result).sort()).toEqual(["code:changed", "link:changed"]);
    const block = compareTexts("Use this:\n\n```\nmake all\n```\n", "Use this:\n\n```\nmake build\n```\n");
    expect(changes(block)).toEqual(["code:changed"]);
    const added = compareTexts("Run the tests.", "Run the tests with `npm test`.");
    expect(changes(added)).toEqual(["code:added"]);
  });

  it("reports a lost or added negation, but accepts a negative word in its place", () => {
    expect(changes(compareTexts("Do not share the token.", "Share the token."))).toEqual(["negation:lost"]);
    expect(changes(compareTexts("The cache is shared.", "The cache is not shared."))).toEqual(["negation:added"]);
    expect(compareTexts("Do not use the old API.", "Avoid the old API.").findings).toEqual([]);
    expect(compareTexts("If the file does not exist, create it.", "Create the file if it is missing.").findings).toEqual([]);
  });

  it("reports weakened and strengthened requirements", () => {
    expect(changes(compareTexts("You must rotate the key.", "You can rotate the key."))).toEqual(["modality:weakened"]);
    expect(changes(compareTexts("You may restart the server.", "You must restart the server."))).toEqual(["modality:strengthened"]);
    expect(changes(compareTexts("You must not delete the logs.", "You do not have to delete the logs."))).toEqual(["modality:weakened"]);
    expect(changes(compareTexts("You do not have to delete the logs.", "You must not delete the logs."))).toEqual(["modality:strengthened"]);
    // A direct instruction keeps the requirement.
    expect(compareTexts("You must restart the server.", "Restart the server.").findings).toEqual([]);
  });

  it("reports lost and reversed conditions", () => {
    expect(changes(compareTexts("If the build fails, check the log.", "Check the log."))).toEqual(["condition:lost"]);
    expect(changes(compareTexts("Unless you set a key, the request fails.", "If you set a key, the request fails."))).toEqual([
      "condition:changed",
    ]);
    expect(compareTexts("If the build fails, check the log.", "When the build fails, look at the log.").findings).toEqual([]);
    expect(compareTexts("Unless you set a key, the request fails.", "If you do not set a key, the request fails.").findings).toEqual([]);
    expect(compareTexts("Check if the file exists.", "Check whether the file exists.").findings).toEqual([]);
  });

  it("reports changed scope", () => {
    expect(changes(compareTexts("All users need a password.", "Some users need a password."))).toEqual(["scope:weakened"]);
    expect(changes(compareTexts("Most requests are fast.", "All requests are fast."))).toEqual(["scope:strengthened"]);
    expect(changes(compareTexts("Only admins can delete projects.", "Admins can delete projects."))).toEqual(["scope:lost"]);
    expect(compareTexts("It returns at most 100 items.", "It returns up to 100 items.").findings).toEqual([]);
  });

  it("reports source sentences with no counterpart, and the facts they take with them", () => {
    const source = "Most requests finish quickly. Some take longer. The rest time out after 30 seconds.";
    const result = compareTexts(source, "Most requests finish quickly. Some take longer.");
    expect(changes(result)).toEqual(["missing_content:lost"]);
    expect(result.findings[0]).toMatchObject({ severity: "high", confidence: "high", revision: null });
    expect(result.findings[0]!.message).toContain("30 s");
    expect(result.stats).toMatchObject({ sourceSentences: 3, matchedSourceSentences: 2, unmatchedSourceSentences: 1 });
  });

  it("follows split, merged and reworded sentences without false alarms", () => {
    const source =
      "Kubernetes schedules pods onto nodes. Each pod gets its own IP address, and containers in a pod share the network namespace. " +
      "If a node fails, the controller reschedules its pods on healthy nodes within about 5 minutes. " +
      "You should not run stateful workloads without persistent volumes.";
    const revision =
      "Kubernetes is a system that runs your programs on a group of computers. It puts each program in a small unit called a pod, " +
      "and places pods on machines called nodes. Every pod has its own network address. Programs inside the same pod share that address. " +
      "When a node stops working, Kubernetes moves its pods to working nodes. This takes about 5 minutes. " +
      "Do not run programs that store data unless you give them persistent storage (persistent volumes).";
    const result = compareTexts(source, revision);
    expect(result.findings).toEqual([]);
    expect(result.stats.unmatchedSourceSentences).toBe(0);
  });

  it("limits the findings and counts the rest", () => {
    const source = Array.from({ length: 30 }, (_, i) => `Step ${i + 1} takes ${i + 2} minutes.`).join(" ");
    const revision = Array.from({ length: 30 }, (_, i) => `Step ${i + 1} takes a while.`).join(" ");
    const result = compareTexts(source, revision, { maxFindings: 5 });
    expect(result.findings).toHaveLength(5);
    expect(result.omittedFindings).toBe(25);
    expect(result.findings.map((f) => f.id)).toEqual(["C1", "C2", "C3", "C4", "C5"]);
  });
});
