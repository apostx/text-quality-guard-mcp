import { describe, expect, it } from "vitest";
import { explanationAt, findDefinitionSentences } from "../src/analysis/definitions.js";
import { buildDocument } from "../src/text/segment.js";

function explanationOf(text: string, term: string, isAcronym = false) {
  const doc = buildDocument(text);
  const start = text.indexOf(term);
  const end = start + term.length;
  const sentence = doc.sentences.find((s) => s.start <= start && start < s.end)!;
  return explanationAt(doc, sentence, start, end, isAcronym);
}

describe("segmentation", () => {
  it("keeps offsets of sentences exact", () => {
    const text = "First sentence here. Second one, e.g. with an abbreviation. Dr. Smith wrote the third!\n\n# Heading\n\n- a list item";
    const doc = buildDocument(text);
    for (const sentence of doc.sentences) {
      expect(text.slice(sentence.start, sentence.end)).toBe(sentence.text);
    }
    expect(doc.sentences.map((s) => s.text.trim())).toEqual([
      "First sentence here.",
      "Second one, e.g. with an abbreviation.",
      "Dr. Smith wrote the third!",
      "# Heading",
      "- a list item",
    ]);
  });

  it("starts a new sentence at inline code after a full stop", () => {
    const sentences = (text: string) => buildDocument(text).sentences.map((s) => s.text.trim());
    expect(sentences("Commit the lockfile with `node_modules` ignored. `npm ci` then installs the same versions.")).toEqual([
      "Commit the lockfile with `node_modules` ignored.",
      "`npm ci` then installs the same versions.",
    ]);
    expect(sentences("Run it again (see `README.md`). `make test` checks the rest.")).toEqual([
      "Run it again (see `README.md`).",
      "`make test` checks the rest.",
    ]);
    expect(sentences("Use a clean install, e.g. `npm ci`, in CI.")).toEqual(["Use a clean install, e.g. `npm ci`, in CI."]);
  });

  it("masks code, URLs and HTML so they are not analyzed as prose", () => {
    const text = "Run `kubectl get pods` first.\n\n```\nSELECT * FROM users;\n```\n\nSee https://example.com/a-b and <b>this</b>.";
    const doc = buildDocument(text);
    expect(doc.text.masked.length).toBe(text.length);
    const words = doc.words.map((w) => w.lower);
    expect(words).not.toContain("kubectl");
    expect(words).not.toContain("select");
    expect(words).not.toContain("example");
    expect(words).toContain("run");
  });
});

describe("explanations of terms", () => {
  it("finds definitions, appositions, parentheses, namings and acronym expansions", () => {
    expect(explanationOf("A load balancer is a service that spreads requests across servers.", "load balancer")?.kind).toBe("definition");
    expect(explanationOf("The learning rate decides how big each step is.", "learning rate")?.kind).toBe("definition");
    expect(explanationOf("Use a socket, a numbered door for network traffic, to connect.", "socket")?.kind).toBe("apposition");
    expect(explanationOf("The API (the part other programs talk to) is public.", "API", true)?.kind).toBe("expansion");
    expect(explanationOf("Turn on Multi-Factor Authentication (MFA) today.", "MFA", true)?.kind).toBe("expansion");
    expect(explanationOf("We measure the error with a single score called the loss.", "loss")?.kind).toBe("naming");
  });

  it("does not treat a new clause after a comma as an explanation", () => {
    expect(explanationOf("Keep the dough warm, the process is remarkably forgiving.", "dough")).toBeNull();
    expect(explanationOf("The client sends a sequence number, the server replies with a SYN-ACK, and so on.", "sequence number")).toBeNull();
    expect(explanationOf("You can use TCP, or you can use UDP.", "TCP", true)).toBeNull();
  });

  it("finds sentences that define their subject", () => {
    const doc = buildDocument("A database is an organized collection of data. It is fast. The process is remarkably forgiving.");
    const subjects = findDefinitionSentences(doc).map((d) => d.subject);
    expect(subjects).toEqual(["database"]);
  });

  it("does not take a consequence for a definition", () => {
    const doc = buildDocument(
      "Aborting the request means that the old response is ignored. More memory means fewer page faults. A mutex is a lock that one thread holds at a time.",
    );
    expect(findDefinitionSentences(doc).map((d) => d.subject)).toEqual(["mutex"]);
  });
});
