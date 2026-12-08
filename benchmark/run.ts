/**
 * Benchmark runner: measures any MCP server through an adapter.
 *
 *   node dist/benchmark/run.js --check-cases
 *   node dist/benchmark/run.js --adapter path/to/adapter.mjs [--split dev|test|all] [--case <id part>] [--verbose] [--out results.json]
 *
 * An adapter starts the MCP server over stdio and maps cases to its tool; see benchmark/README.md.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import {
  checkCases,
  formatSummary,
  loadCaseDirectory,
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

const USAGE = `Usage:
  node dist/benchmark/run.js --check-cases
  node dist/benchmark/run.js --adapter <adapter.mjs> [--split dev|test|all] [--case <id part>] [--verbose] [--out <file.json>]
  node dist/benchmark/run.js --adapter <adapter.mjs> --cases <directory>   (another case set, e.g. benchmark/external/...)`;

// Compiled to dist/benchmark/run.js; the cases stay in benchmark/cases.
const here = dirname(fileURLToPath(import.meta.url));
export const repoRoot = resolve(here, "..", "..");
export const casesRoot = join(repoRoot, "benchmark", "cases");

function arg(name: string): string | undefined {
  const argv = process.argv.slice(2);
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}

function flag(name: string): boolean {
  return process.argv.slice(2).includes(name);
}

/** Prints what an implementation reported for one case (with --verbose). */
export function reportCase(testCase: BenchmarkCase, score: CaseScore, result: NormalizedResult | null): void {
  const lines = [
    `## ${testCase.id} verdict=${score.verdict} (expected ${score.expectedVerdict}) missed=${JSON.stringify(score.missed.map((m) => m.anchor))} falseFlags=${JSON.stringify(score.falseFlags)}`,
  ];
  for (const f of result?.findings ?? []) {
    const passage = f.quote ?? (typeof f.start === "number" && typeof f.end === "number" ? testCase.text.slice(f.start, f.end) : "");
    lines.push(`   ${f.severity ?? "-"} ${f.group ?? "-"} "${passage}"`);
  }
  if (score.error) lines.push(`   error: ${score.error}`);
  process.stderr.write(`\n${lines.join("\n")}\n`);
}

async function runWithMcp(adapter: Adapter, cases: BenchmarkCase[], verbose: boolean): Promise<CaseScore[]> {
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
      let normalized: NormalizedResult | null = null;
      let score: CaseScore;
      try {
        const result = await client.callTool(
          { name: adapter.toolName, arguments: adapter.toArguments(testCase) },
          undefined,
          { timeout: adapter.timeoutMs ?? 300_000 },
        );
        normalized = adapter.fromResult(result, testCase);
        score = scoreCase(testCase, normalized, Date.now() - started);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        score = scoreCase(testCase, null, Date.now() - started, message);
      }
      scores.push(score);
      if (verbose) reportCase(testCase, score, normalized);
      else process.stderr.write(".");
    }
  } finally {
    process.stderr.write("\n");
    await client.close();
  }
  return scores;
}

/** Prints the summary and writes the JSON report if --out is given. */
export function finish(name: string, splitLabel: string, split: string, scores: CaseScore[]): void {
  const summary = summarize(scores);
  console.log(formatSummary(name, splitLabel, summary));
  const out = arg("--out");
  if (out) {
    mkdirSync(dirname(resolve(out)), { recursive: true });
    writeFileSync(resolve(out), JSON.stringify({ name, split, date: new Date().toISOString(), summary, scores }, null, 2) + "\n");
  }
}

/** Cases selected by --cases or --split, and --case. */
export function selectCases(): { cases: BenchmarkCase[]; split: string; label: string } {
  const directory = arg("--cases");
  const split = directory ? basename(resolve(directory)) : ((arg("--split") ?? "all") as "dev" | "test" | "all");
  const cases = directory ? loadCaseDirectory(resolve(directory)) : loadCases(casesRoot, split as "dev" | "test" | "all");
  const only = arg("--case");
  return {
    cases: only ? cases.filter((c) => c.id.includes(only)) : cases,
    split,
    label: only ? `${split}, filter "${only}"` : split,
  };
}

async function main(): Promise<void> {
  if (flag("--check-cases")) {
    const directory = arg("--cases");
    const all = directory ? loadCaseDirectory(resolve(directory)) : loadCases(casesRoot, "all");
    const errors = checkCases(all);
    if (errors.length > 0) {
      console.error(errors.join("\n"));
      process.exitCode = 1;
    } else {
      console.log(`${all.length} cases OK`);
    }
    return;
  }
  const adapterPath = arg("--adapter");
  if (!adapterPath) {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }
  const { cases, split, label } = selectCases();
  const url = pathToFileURL(isAbsolute(adapterPath) ? adapterPath : resolve(adapterPath)).href;
  const adapter = (await import(url)).default as Adapter;
  const scores = await runWithMcp(adapter, cases, flag("--verbose"));
  finish(adapter.name, label, split, scores);
}

// Run only when executed directly, not when imported by other tools.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
