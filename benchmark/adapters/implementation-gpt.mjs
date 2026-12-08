// Benchmark adapter for the implementation on the implementation-gpt branch (dependency-free MCP server).
//
// GPT_SERVER_DIR: path of a checkout of that branch (required).
// GPT_LOCAL_MODEL: optional model tag; starts the server with --local-model and requests its semantic review
// (`semantic: true`) in every call. It needs an Ollama-compatible endpoint on 127.0.0.1:11434.
import { resolve } from "node:path";

if (!process.env.GPT_SERVER_DIR) throw new Error("Set GPT_SERVER_DIR to a checkout of the implementation-gpt branch.");
const dir = resolve(process.env.GPT_SERVER_DIR);
const model = process.env.GPT_LOCAL_MODEL;

const LEVEL = { none: "newcomer", beginner: "beginner", intermediate: "intermediate", advanced: "advanced", expert: "expert" };

// Its rule identifiers mapped to the benchmark's problem groups.
const GROUP = {
  "undefined-term": "terminology",
  "late-definition": "terminology",
  "definition-dependency": "terminology",
  "undefined-acronym": "terminology",
  "difficult-vocabulary": "language",
  "long-sentence": "language",
  "semantic-language": "language",
  "dense-sentence": "density",
  "dense-paragraph": "density",
  "abstract-phrase": "clarity",
  "unclear-reference": "clarity",
  "semantic-abstraction": "clarity",
  "semantic-prerequisite": "prerequisite",
  "semantic-logic": "logic",
  // "semantic-detail" (too much or too little detail) has no single group; it counts for lenient recall only.
};

function profileOf(audience) {
  const profile = {};
  if (audience.subjectLevel) profile.knowledgeLevel = LEVEL[audience.subjectLevel];
  if (audience.languageLevel) profile.languageLevel = audience.languageLevel;
  if (audience.detailLevel) profile.detailLevel = audience.detailLevel;
  if (audience.subject) profile.topic = audience.subject.slice(0, 100);
  if (audience.otherKnowledge?.length) {
    profile.topicLevels = Object.fromEntries(audience.otherKnowledge.slice(0, 40).map((a) => [a.subject.slice(0, 100), LEVEL[a.level]]));
  }
  if (audience.knownConcepts?.length) profile.knownConcepts = audience.knownConcepts.slice(0, 80);
  if (audience.unknownConcepts?.length) profile.unknownConcepts = audience.unknownConcepts.slice(0, 80);
  return profile;
}

/** @type {import("../run.js").Adapter} */
const adapter = {
  name: `implementation-gpt (MCP, ${model ? `semantic review with ${model}` : "rules only"})`,
  server: { command: process.execPath, args: ["src/server.mjs", ...(model ? ["--local-model", model] : [])], cwd: dir },
  toolName: "validate_text",
  timeoutMs: 300_000,
  toArguments(testCase) {
    return { text: testCase.text, profile: profileOf(testCase.audience), ...(model ? { semantic: true } : {}) };
  },
  fromResult(result) {
    if (result.isError) throw new Error(result.content?.map((c) => c.text ?? "").join(" ") || "tool error");
    const data = result.structuredContent;
    return {
      // It reports "review" whenever there is at least one finding.
      verdict: data.status === "review" ? "needs_revision" : "pass",
      // Its findings have no severity levels; every finding is an equal warning.
      findings: data.issues.map((i) => ({ start: i.start, end: i.spanEnd ?? i.end, quote: i.quote, group: GROUP[i.rule], severity: "medium" })),
    };
  },
};

export default adapter;
