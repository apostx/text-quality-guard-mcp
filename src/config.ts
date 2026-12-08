/**
 * Server configuration from command-line arguments and environment variables.
 * Configuration is decided by the person who starts the server, never by tool callers.
 */
import { resolve } from "node:path";
import { DEFAULT_ANALYZER_LIMITS, ModelAnalyzer } from "./model/analyzer.js";
import { LocalModel } from "./model/engine.js";

export interface ServerConfig {
  modelPath: string | null;
  threads: number;
  contextSize: number;
  idleUnloadMs: number;
  gpu: boolean;
  modelTimeBudgetMs: number;
  maxChunks: number;
  /** Enables the experimental model comprehension audit (reasoning gaps, assumed knowledge). */
  modelAudit: boolean;
  /** Longest accepted text, in characters. */
  maxTextChars: number;
  maxFindings: number;
}

function intFrom(value: string | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function argValue(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  if (index >= 0) return argv[index + 1];
  const prefixed = argv.find((a) => a.startsWith(`${name}=`));
  return prefixed?.slice(name.length + 1);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, argv: string[] = process.argv.slice(2)): ServerConfig {
  const noModel = argv.includes("--no-model") || env.TQG_NO_MODEL === "1";
  const modelArg = argValue(argv, "--model") ?? env.TQG_MODEL_PATH;
  return {
    modelPath: !noModel && modelArg ? resolve(modelArg) : null,
    threads: intFrom(env.TQG_THREADS, 0, 0, 256),
    contextSize: intFrom(env.TQG_CONTEXT_SIZE, 4096, 1024, 32768),
    idleUnloadMs: intFrom(env.TQG_IDLE_UNLOAD_SECONDS, 600, 0, 86400) * 1000,
    gpu: env.TQG_GPU === "1",
    modelTimeBudgetMs: intFrom(env.TQG_MODEL_TIME_BUDGET_SECONDS, DEFAULT_ANALYZER_LIMITS.timeBudgetMs / 1000, 5, 1800) * 1000,
    maxChunks: intFrom(env.TQG_MODEL_MAX_CHUNKS, DEFAULT_ANALYZER_LIMITS.maxChunks, 1, 100),
    modelAudit: env.TQG_MODEL_AUDIT === "1",
    maxTextChars: intFrom(env.TQG_MAX_TEXT_CHARS, 20000, 100, 500000),
    maxFindings: intFrom(env.TQG_MAX_FINDINGS, 100, 1, 500),
  };
}

export interface ModelSetup {
  analyzer: ModelAnalyzer | null;
  model: LocalModel | null;
  /** Why the model is not available (for reliability notes). */
  reason?: string;
}

export function createModel(config: ServerConfig): ModelSetup {
  if (!config.modelPath) {
    return { analyzer: null, model: null, reason: "no local model configured" };
  }
  const check = LocalModel.check(config.modelPath);
  if (!check.ok) return { analyzer: null, model: null, reason: `local model not usable: ${check.reason}` };
  const model = new LocalModel({
    modelPath: config.modelPath,
    threads: config.threads,
    contextSize: config.contextSize,
    idleUnloadMs: config.idleUnloadMs,
    gpu: config.gpu,
  });
  const analyzer = new ModelAnalyzer(model, {
    ...DEFAULT_ANALYZER_LIMITS,
    timeBudgetMs: config.modelTimeBudgetMs,
    maxChunks: config.maxChunks,
    audit: config.modelAudit,
  });
  return { analyzer, model };
}
