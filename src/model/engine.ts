/**
 * In-process local language model (llama.cpp through node-llama-cpp).
 *
 * - Runs on the CPU by default; nothing is downloaded or built at run time
 *   (`build: "never"`, `skipDownload`). The model file is provided by the user.
 * - Calls are serialized: one completion at a time.
 * - The model is loaded lazily on first use and unloaded after a period of inactivity.
 */
import { basename } from "node:path";
import { statSync } from "node:fs";

export interface LocalModelConfig {
  modelPath: string;
  /** CPU threads; 0 = library default. */
  threads: number;
  contextSize: number;
  /** Unload the model after this many milliseconds without use (0 = never). */
  idleUnloadMs: number;
  /** Allow GPU acceleration when available (default false: CPU only). */
  gpu: boolean;
}

export interface CompletionRequest {
  system: string;
  prompt: string;
  /** GBNF grammar that constrains the output format. */
  grammar: string;
  maxTokens: number;
  signal?: AbortSignal;
}

// Types of node-llama-cpp are imported lazily so that the server still starts
// (with rules only) when the native module is not available on a platform.
type NodeLlamaCpp = typeof import("node-llama-cpp");
type Llama = Awaited<ReturnType<NodeLlamaCpp["getLlama"]>>;
type LlamaModel = Awaited<ReturnType<Llama["loadModel"]>>;
type LlamaContext = Awaited<ReturnType<LlamaModel["createContext"]>>;
type LlamaGrammar = Awaited<ReturnType<Llama["createGrammar"]>>;

interface LoadedState {
  lib: NodeLlamaCpp;
  llama: Llama;
  model: LlamaModel;
  context: LlamaContext;
  sequence: ReturnType<LlamaContext["getSequence"]>;
  grammars: Map<string, LlamaGrammar>;
}

export class LocalModel {
  private state: Promise<LoadedState> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private idleTimer: NodeJS.Timeout | null = null;

  constructor(private readonly config: LocalModelConfig) {}

  get name(): string {
    return basename(this.config.modelPath);
  }

  /** Checks that the model file exists and is readable, without loading it. */
  static check(modelPath: string): { ok: true } | { ok: false; reason: string } {
    try {
      const stat = statSync(modelPath);
      if (!stat.isFile()) return { ok: false, reason: "the model path is not a file" };
      if (!modelPath.toLowerCase().endsWith(".gguf")) return { ok: false, reason: "the model file must be a .gguf file" };
      return { ok: true };
    } catch {
      return { ok: false, reason: "the model file does not exist or cannot be read" };
    }
  }

  private async loadState(): Promise<LoadedState> {
    const lib = await import("node-llama-cpp");
    const llama = await lib.getLlama({
      gpu: this.config.gpu ? "auto" : false,
      build: "never",
      skipDownload: true,
      progressLogs: false,
      logLevel: lib.LlamaLogLevel.error,
      logger: () => {},
    });
    const model = await llama.loadModel({ modelPath: this.config.modelPath });
    const context = await model.createContext({
      contextSize: this.config.contextSize,
      ...(this.config.threads > 0 ? { threads: this.config.threads } : {}),
    });
    return { lib, llama, model, context, sequence: context.getSequence(), grammars: new Map() };
  }

  private ensureLoaded(): Promise<LoadedState> {
    if (!this.state) {
      this.state = this.loadState().catch((error: unknown) => {
        this.state = null;
        throw error;
      });
    }
    return this.state;
  }

  /** Loads the model now instead of at the first completion. */
  async preload(): Promise<void> {
    await this.ensureLoaded();
    this.touch();
  }

  private touch(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.config.idleUnloadMs > 0) {
      this.idleTimer = setTimeout(() => void this.unload(), this.config.idleUnloadMs);
      this.idleTimer.unref();
    }
  }

  /** Runs one completion; completions are executed one after another. */
  complete(request: CompletionRequest): Promise<string> {
    const run = async () => {
      if (request.signal?.aborted) throw new Error("aborted");
      const state = await this.ensureLoaded();
      let grammar = state.grammars.get(request.grammar);
      if (!grammar) {
        grammar = await state.llama.createGrammar({ grammar: request.grammar });
        state.grammars.set(request.grammar, grammar);
      }
      const session = new state.lib.LlamaChatSession({
        contextSequence: state.sequence,
        systemPrompt: request.system,
        autoDisposeSequence: false,
      });
      try {
        return await session.prompt(request.prompt, {
          grammar,
          maxTokens: request.maxTokens,
          temperature: 0,
          seed: 42,
          budgets: { thoughtTokens: 0 },
          ...(request.signal ? { signal: request.signal, stopOnAbortSignal: true } : {}),
        });
      } finally {
        session.dispose({ disposeSequence: false });
        await state.sequence.clearHistory();
        this.touch();
      }
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  async unload(): Promise<void> {
    const pending = this.state;
    this.state = null;
    if (!pending) return;
    try {
      const state = await pending;
      await state.context.dispose();
      await state.model.dispose();
      await state.llama.dispose();
    } catch {
      // Loading failed; nothing to release.
    }
  }
}
