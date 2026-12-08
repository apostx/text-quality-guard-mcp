/**
 * Benchmark runner.
 *
 *   node dist/benchmark/run.js --check-cases
 *   node dist/benchmark/run.js [--split dev|test|all] [--adapter path/to/adapter.mjs] [--out results.json]
 *   node dist/benchmark/run.js --direct [--no-model] [--model path.gguf]   (this repository only, in-process)
 *
 * An adapter starts any MCP server over stdio and maps cases to its tool; see benchmark/README.md.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import {
  checkCases,
  formatSummary,
  loadCases,
  scoreCase,
  summarize,
  type BenchmarkCase,
  type CaseScore,
  type NormalizedResult,
} from "./lib.js";

export interface Adapter {
  name: string;
  server: { command: string; args?: string[]; env?: Record<string, string>; cwd?: string };
  toolName: string;
  timeoutMs?: number;
  toArguments(testCase: BenchmarkCase): Record<string, unknown>;
  fromResult(result: unknown, testCase: BenchmarkCase): NormalizedResult;
}

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..", "..");
const casesRoot = join(repoRoot, "benchmark", "cases");

function arg(name: string): string | undefined {
  const argv = process.argv.slice(2);
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}

function flag(name: string): boolean {
  return process.argv.slice(2).includes(name);
}

async function runWithMcp(adapter: Adapter, cases: BenchmarkCase[]): Promise<CaseScore[]> {
  const transport = new StdioClientTransport({
    command: adapter.server.command,
    args: adapter.server.args ?? [],
    env: { ...(process.env as Record<string, string>), ...(adapter.server.env ?? {}) },
    cwd: adapter.server.cwd ?? repoRoot,
    stderr: "ignore",
  });
  const client = new Client({ name: "text-quality-benchmark", version: "1.0.0" });
  await client.connect(transport);
  const scores: CaseScore[] = [];
  try {
    for (const testCase of cases) {
      const started = Date.now();
      try {
        const result = await client.callTool(
          { name: adapter.toolName, arguments: adapter.toArguments(testCase) },
          undefined,
          { timeout: adapter.timeoutMs ?? 300_000 },
        );
        scores.push(scoreCase(testCase, adapter.fromResult(result, testCase), Date.now() - started));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        scores.push(scoreCase(testCase, null, Date.now() - started, message));
      }
      process.stderr.write(".");
    }
  } finally {
    process.stderr.write("\n");
    await client.close();
  }
  return scores;
}

async function runDirect(cases: BenchmarkCase[]): Promise<{ name: string; scores: CaseScore[] }> {
  const { validateText } = await import("../src/validate.js");
  const { loadConfig, createModel } = await import("../src/config.js");
  const argv = process.argv.slice(2);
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
      if (flag("--verbose")) {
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
  const name = `text-quality-guard (direct, ${setup.analyzer ? `model: ${setup.analyzer.modelName}` : "rules only"})`;
  return { name, scores };
}

async function main(): Promise<void> {
  const split = (arg("--split") ?? "all") as "dev" | "test" | "all";
  const cases = loadCases(casesRoot, split);
  if (flag("--check-cases")) {
    const errors = checkCases(loadCases(casesRoot, "all"));
    if (errors.length > 0) {
      console.error(errors.join("\n"));
      process.exitCode = 1;
    } else {
      console.log(`${cases.length} cases OK`);
    }
    return;
  }
  const only = arg("--case");
  const selected = only ? cases.filter((c) => c.id.includes(only)) : cases;

  let name: string;
  let scores: CaseScore[];
  if (flag("--direct")) {
    ({ name, scores } = await runDirect(selected));
  } else {
    const adapterPath = arg("--adapter") ?? join(repoRoot, "benchmark", "adapters", "text-quality-guard.mjs");
    const url = pathToFileURL(isAbsolute(adapterPath) ? adapterPath : resolve(adapterPath)).href;
    const adapter = (await import(url)).default as Adapter;
    name = adapter.name;
    scores = await runWithMcp(adapter, selected);
  }
  const summary = summarize(scores);
  console.log(formatSummary(name, only ? `${split}, filter "${only}"` : split, summary));
  const out = arg("--out");
  if (out) {
    mkdirSync(dirname(resolve(out)), { recursive: true });
    writeFileSync(resolve(out), JSON.stringify({ name, split, date: new Date().toISOString(), summary, scores }, null, 2) + "\n");
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
