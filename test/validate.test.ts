import { describe, expect, it } from "vitest";
import { decideVerdict, validateText } from "../src/validate.js";
import type { ValidationResult } from "../src/types.js";

const rulesOnly = { model: null, modelUnavailableReason: "no local model configured" };

function expectExactOffsets(text: string, result: ValidationResult) {
  for (const f of result.findings) {
    expect(f.start).toBeGreaterThanOrEqual(0);
    expect(f.end).toBeLessThanOrEqual(text.length);
    expect(f.end).toBeGreaterThan(f.start);
    const passage = text.slice(f.start, f.end).replace(/\s+/g, " ").trim();
    expect(passage.startsWith(f.quote.split(" ... ")[0]!)).toBe(true);
  }
}

const TCP = "TCP establishes a connection using a three-way handshake. The client sends a SYN packet, the server replies with a SYN-ACK, and the client confirms with an ACK.";

describe("validateText (rules only)", () => {
  it("reports unexplained acronyms for a reader with no background", async () => {
    const result = await validateText(TCP, { subjectLevel: "none", languageLevel: "B2", subject: "computer networking" }, rulesOnly);
    expect(result.verdict).toBe("needs_revision");
    const terms = result.findings.filter((f) => f.category === "unexplained_term").map((f) => f.quote);
    expect(terms).toEqual(expect.arrayContaining(["TCP", "SYN-ACK", "ACK"]));
    expectExactOffsets(TCP, result);
    expect(result.reliability.model).toBeNull();
    expect(result.reliability.checksSkipped).toContain("model_term_rating");
  });

  it("does not ask an expert for definitions", async () => {
    const result = await validateText(TCP, { subjectLevel: "expert", languageLevel: "C2", subject: "computer networking" }, rulesOnly);
    expect(result.findings.filter((f) => f.group === "terminology")).toEqual([]);
    expect(result.verdict).toBe("pass");
  });

  it("respects concepts the reader already knows", async () => {
    const result = await validateText(
      TCP,
      { subjectLevel: "none", languageLevel: "B2", knownConcepts: ["TCP", "SYN packet", "SYN-ACK", "ACK"] },
      rulesOnly,
    );
    const quotes = result.findings.filter((f) => f.group === "terminology").map((f) => f.quote);
    expect(quotes).not.toContain("TCP");
    expect(quotes).not.toContain("ACK");
  });

  it("reports unnecessary definitions for experts", async () => {
    const text = "A database is an organized collection of data. Add an index to the orders table to speed up the query.";
    const result = await validateText(text, { subjectLevel: "expert", languageLevel: "C2", detailLevel: "brief" }, rulesOnly);
    expect(result.findings.map((f) => f.category)).toContain("unnecessary_explanation");
  });

  it("adapts sentence checks to the English level", async () => {
    const text =
      "Although the starter may look inactive after a cold night, it usually recovers within a few hours once it is moved to a warmer place and fed with fresh flour and water.";
    const a2 = await validateText(text, { subjectLevel: "beginner", languageLevel: "A2" }, rulesOnly);
    const c2 = await validateText(text, { subjectLevel: "beginner", languageLevel: "C2" }, rulesOnly);
    expect(a2.findings.map((f) => f.category)).toContain("complex_sentence");
    expect(c2.findings.map((f) => f.category)).not.toContain("complex_sentence");
  });

  it("grades long sentences by how far they exceed the limit", async () => {
    const words = "the team checks each new build before it goes out to users and fixes any small problem that shows up during those quick tests in our office every single morning for about ten minutes".split(" ");
    const severity = async (count: number) => {
      const result = await validateText(`${words.slice(0, count).join(" ")}.`, { subjectLevel: "beginner", languageLevel: "B2" }, rulesOnly);
      return result.findings.filter((f) => f.category === "complex_sentence").map((f) => f.severity);
    };
    // B2: about 22 words.
    expect(await severity(21)).toEqual([]);
    expect(await severity(24)).toEqual(["low"]);
    expect(await severity(28)).toEqual(["medium"]);
    expect(await severity(34)).toEqual(["high"]);
  });

  it("counts a parenthesis as one aside, however many items it lists", async () => {
    const text = "Subscriptions (WebSocket connections, event listeners, intervals, timers) need a cleanup step when the component goes away.";
    const result = await validateText(text, { subjectLevel: "beginner", languageLevel: "B1" }, rulesOnly);
    expect(result.findings.map((f) => f.category)).not.toContain("complex_sentence");
  });

  it("counts small hints by how dense they are, and real problems by their number", () => {
    const hints = Array.from({ length: 8 }, () => ({ severity: "low", confidence: "high" }) as const);
    expect(decideVerdict(hints, 80)).toBe("needs_revision");
    expect(decideVerdict(hints, 400)).toBe("pass");
    const problems = [
      { severity: "medium", confidence: "high" },
      { severity: "medium", confidence: "high" },
    ] as const;
    expect(decideVerdict(problems, 400)).toBe("needs_revision");
    expect(decideVerdict([{ severity: "high", confidence: "medium" }], 1000)).toBe("needs_revision");
  });

  it("reports filler phrases and plain-language alternatives", async () => {
    const text = "It is important to note that you should utilize the backup tool in order to keep your files safe.";
    const result = await validateText(text, { subjectLevel: "beginner", languageLevel: "B1" }, rulesOnly);
    const categories = result.findings.map((f) => f.category);
    expect(categories).toContain("filler_phrase");
    expect(categories).toContain("unnecessary_complexity");
    expectExactOffsets(text, result);
  });

  it("ignores code blocks and inline code", async () => {
    const text = "Run the command below to list the files.\n\n```\nkubectl get pods -n kube-system --field-selector=status.phase!=Running\n```\n";
    const result = await validateText(text, { subjectLevel: "none", languageLevel: "B1" }, rulesOnly);
    for (const f of result.findings) expect(f.start).toBeLessThan(text.indexOf("```"));
  });

  it("says when the text is not English or too short", async () => {
    const hungarian = await validateText(
      "Ez egy magyar nyelvű szöveg, amelyet a validátor nem tud megbízhatóan ellenőrizni, mert csak angolul működik.",
      undefined,
      rulesOnly,
    );
    expect(hungarian.reliability.level).toBe("low");
    const short = await validateText("Hello there.", undefined, rulesOnly);
    expect(short.reliability.level).toBe("low");
  });

  it("handles empty-ish input without failing", async () => {
    const result = await validateText("   \n\n  ", undefined, rulesOnly);
    expect(result.findings).toEqual([]);
    expect(result.verdict).toBe("pass");
  });

  it("limits the number of findings and counts the rest", async () => {
    const text = Array.from({ length: 30 }, (_, i) => `Configure the XQ${i}Z module.`).join(" ");
    const result = await validateText(text, { subjectLevel: "none" }, rulesOnly, { maxFindings: 3 });
    expect(result.findings.length).toBe(3);
    expect(result.omittedFindings).toBeGreaterThan(0);
  });

  it("is deterministic", async () => {
    const a = await validateText(TCP, { subjectLevel: "beginner" }, rulesOnly);
    const b = await validateText(TCP, { subjectLevel: "beginner" }, rulesOnly);
    expect({ ...a, durationMs: 0 }).toEqual({ ...b, durationMs: 0 });
  });
});

describe("terms the reader is declared not to know", () => {
  const expert = { subjectLevel: "expert" as const, languageLevel: "C1" as const };

  it("reports them even for an expert when the text does not explain them", async () => {
    const result = await validateText("The blue widget stores a file.", { ...expert, unknownConcepts: ["blue widget"] }, rulesOnly);
    const finding = result.findings.find((f) => f.category === "unexplained_term");
    expect(finding).toMatchObject({ quote: "blue widget", severity: "high", confidence: "high" });
    expect(result.verdict).toBe("needs_revision");
  });

  it("accepts an explanation and does not call it unnecessary", async () => {
    const text = "A blue widget is a small box that keeps files safe. The blue widget stores a file.";
    const result = await validateText(text, { ...expert, unknownConcepts: ["blue widget"] }, rulesOnly);
    expect(result.findings.filter((f) => f.group === "terminology" || f.group === "redundancy")).toEqual([]);
  });

  it("matches them literally and skips code", async () => {
    const plus = await validateText("Use a+b carefully.", { ...expert, unknownConcepts: ["a+b", "(.*)+$"] }, rulesOnly);
    expect(plus.findings.map((f) => f.quote)).toEqual(["a+b"]);
    const code = await validateText("Set `a+b` to 2.", { ...expert, unknownConcepts: ["a+b"] }, rulesOnly);
    expect(code.findings).toEqual([]);
  });

  it("treats a term listed as both known and unknown as unknown", async () => {
    const result = await validateText(
      "The blue widget stores a file.",
      { ...expert, knownConcepts: ["Blue widgets"], unknownConcepts: ["blue widget"] },
      rulesOnly,
    );
    expect(result.audience.knownConcepts).toEqual([]);
    expect(result.findings.map((f) => f.quote)).toContain("blue widget");
  });
});

describe("a text that starts by referring to something it does not name", () => {
  const reader = { subjectLevel: "beginner" as const, languageLevel: "B2" as const };
  const flagged = async (text: string) =>
    (await validateText(text, reader, rulesOnly)).findings.filter((f) => f.category === "unclear_reference");

  it("flags an opening This, It or They used as the subject", async () => {
    for (const text of [
      "This enables faster processing.",
      "This facilitates the work.",
      "It stores every result in memory.",
      "They store the data in a cache.",
      "This allowed us to ship faster.",
    ]) {
      const findings = await flagged(text);
      expect(findings, text).toHaveLength(1);
      expect(findings[0]).toMatchObject({ severity: "high", confidence: "medium", start: 0, group: "clarity" });
    }
    const result = await validateText("This enables faster processing.", reader, rulesOnly);
    expect(result.verdict).toBe("needs_revision");
  });

  it("leaves other openings alone", async () => {
    for (const text of [
      "This guide explains how caching works.",
      "This is a short introduction to caching.",
      "This change improves startup time.",
      "This sports car is fast.",
      "This improved version is faster.",
      "It is important to back up your files.",
      "It seems that the cache is cold.",
      "That depends on the size of the file.",
      "That is, the cache is cold.",
      "They say caching is hard.",
      "These are the steps:\n\n1. Open the app.",
      "# Caching\n\nThis speeds up reads.",
      "Caching keeps results. This speeds up reads.",
    ]) {
      expect(await flagged(text), text).toEqual([]);
    }
  });
});

describe("plain-language words and hard words", () => {
  const b1 = { subjectLevel: "beginner" as const, languageLevel: "B1" as const };

  it("offers the plain word in the matching form for inflected formal words", async () => {
    const cases: Array<[string, string, string]> = [
      ["The tool facilitates the work.", "facilitates", 'Use "helps / makes easier" instead.'],
      ["We utilized a cache.", "utilized", 'Use "used" instead.'],
      ["We ascertained the cause.", "ascertained", 'Use "found out" instead.'],
      ["The script terminates early.", "terminates", 'Use "ends / stops" instead.'],
      ["The new methodologies help.", "methodologies", 'Use "methods" instead.'],
    ];
    for (const [text, quote, suggestion] of cases) {
      const result = await validateText(text, b1, rulesOnly);
      const findings = result.findings.filter((f) => f.quote === quote);
      expect(findings, text).toHaveLength(1);
      expect(findings[0], text).toMatchObject({ suggestion });
    }
  });

  it("calls a formal word hard for a reader with basic English and only stiff for an advanced one", async () => {
    const text = "The tool facilitates the work.";
    const basic = await validateText(text, { ...b1, languageLevel: "A2" }, rulesOnly);
    expect(basic.findings.find((f) => f.quote === "facilitates")).toMatchObject({ category: "difficult_word", severity: "medium" });
    const advanced = await validateText(text, { ...b1, languageLevel: "C1" }, rulesOnly);
    expect(advanced.findings.find((f) => f.quote === "facilitates")).toMatchObject({ category: "unnecessary_complexity", severity: "low" });
  });

  it("does not treat names of built-in object properties as formal words", async () => {
    const result = await validateText("The constructor sets the name of the user.", b1, rulesOnly);
    expect(result.findings.map((f) => f.suggestion).join(" ")).not.toContain("native code");
    expect(result.findings.filter((f) => f.suggestion.startsWith("Use \"")).map((f) => f.quote)).toEqual([]);
  });

  it("reads a metric prefix on a common word as easy", async () => {
    const result = await validateText("The page loads in 300 milliseconds and weighs 40 kilobytes.", { ...b1, languageLevel: "B2" }, rulesOnly);
    const quotes = result.findings.map((f) => f.quote);
    expect(quotes).not.toContain("milliseconds");
    // "bytes" itself is a rare word for this reader.
    expect(quotes).toContain("kilobytes");
  });

  it("does not call the subject nouns of an expert reader hard words, but still reports general ones", async () => {
    const text = "The quorum tolerates one failure. Replication keeps a copy on each node.";
    const expert = await validateText(text, { subjectLevel: "expert", languageLevel: "B1" }, rulesOnly);
    expect(expert.findings.map((f) => f.quote)).toEqual(["tolerates"]);
    const beginner = await validateText(text, b1, rulesOnly);
    expect(beginner.findings.map((f) => f.quote)).toEqual(expect.arrayContaining(["quorum", "Replication", "node"]));
  });
});
