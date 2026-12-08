/**
 * Runs the benchmark against this repository's validator in-process (no MCP),
 * printing more detail per finding than the MCP runner. For development only.
 *
 *   node dist/tools/benchmark-direct.js [--split dev|test|all] [--case <id part>] [--no-model] [--model <file.gguf>] [--verbose] [--out <file.json>]
 */
import { finish, selectCases } from "../benchmark/run.js";
import { scoreCase, type CaseScore, type NormalizedResult } from "../benchmark/lib.js";
import { createModel, loadConfig } from "../src/config.js";
import { validateText } from "../src/validate.js";

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const verbose = argv.includes("--verbose");
  const { cases, split, label } = selectCases();
  const config = loadConfig(process.env, argv);
  const setup = createModel(config);
  const scores: CaseScore[] = [];
  try {
    for (const testCase of cases) {
      const started = Date.now();
      const result = await validateText(
        testCase.text,
        testCase.audience as Parameters<typeof validateText>[1],
        { model: setup.analyzer, ...(setup.reason ? { modelUnavailableReason: setup.reason } : {}) },
        { maxFindings: config.maxFindings },
      );
      const normalized: NormalizedResult = {
        verdict: result.verdict,
        findings: result.findings.map((f) => ({ start: f.start, end: f.end, quote: f.quote, group: f.group, severity: f.severity })),
      };
      const score = scoreCase(testCase, normalized, Date.now() - started);
      scores.push(score);
      if (verbose) {
        process.stderr.write(
          `\n## ${testCase.id} verdict=${result.verdict} (expected ${testCase.expected.verdict}) missed=${JSON.stringify(score.missed.map((m) => m.anchor))} falseFlags=${JSON.stringify(score.falseFlags)}\n` +
            result.findings.map((f) => `   ${f.severity}/${f.confidence} ${f.category} [${f.source}] "${f.quote}"`).join("\n") +
            "\n",
        );
      } else {
        process.stderr.write(".");
      }
    }
  } finally {
    process.stderr.write("\n");
    await setup.model?.unload();
  }
  finish(`text-quality-guard (direct, ${setup.analyzer ? `model: ${setup.analyzer.modelName}` : "rules only"})`, label, split, scores);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
