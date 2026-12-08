/**
 * Test harness: serves a local GGUF model through a minimal Ollama-compatible
 * chat endpoint (POST /api/chat, non-streaming, JSON schema in "format") on
 * 127.0.0.1. It lets implementations that expect an Ollama daemon be
 * benchmarked with the same model file as this one. Not part of the server.
 *
 *   node dist/tools/ollama-compatible-server.js --model models/gemma-4-E2B-it-Q4_0.gguf [--port 11434] [--context 8192]
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { basename, resolve } from "node:path";
import { getLlama, LlamaChatSession, LlamaLogLevel } from "node-llama-cpp";

function option(name: string): string | undefined {
  const argv = process.argv.slice(2);
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}

const modelPath = option("--model") ?? process.env.TQG_MODEL_PATH;
if (!modelPath) {
  console.error("Usage: node dist/tools/ollama-compatible-server.js --model <file.gguf> [--port 11434] [--context 8192]");
  process.exit(2);
}
const port = Number(option("--port") ?? 11434);
const contextSize = Number(option("--context") ?? 8192);
const MAX_BODY = 1024 * 1024;

const llama = await getLlama({ gpu: false, build: "never", skipDownload: true, logLevel: LlamaLogLevel.error });
const model = await llama.loadModel({ modelPath: resolve(modelPath) });
const context = await model.createContext({ contextSize });
const sequence = context.getSequence();
let queue: Promise<unknown> = Promise.resolve();

/** JSON Schema -> the subset node-llama-cpp grammars accept ({type:"string", enum} becomes {enum}). */
function toGrammarSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toGrammarSchema);
  if (schema === null || typeof schema !== "object") return schema;
  const record = schema as Record<string, unknown>;
  if (Array.isArray(record.enum)) return { enum: record.enum };
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (key === "default" || key === "description" || key === "title") continue;
    out[key] = toGrammarSchema(value);
  }
  return out;
}

interface ChatRequest {
  model?: string;
  messages?: Array<{ role: string; content: string }>;
  format?: unknown;
  options?: { temperature?: number; seed?: number; num_predict?: number };
}

async function chat(request: ChatRequest): Promise<{ content: string; doneReason: string }> {
  const messages = request.messages ?? [];
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
  const user = messages.filter((m) => m.role === "user").map((m) => m.content).join("\n");
  const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: system, autoDisposeSequence: false });
  try {
    const grammar =
      request.format && typeof request.format === "object"
        ? // The schema comes from the client at run time; node-llama-cpp validates it while building the grammar.
          await llama.createGrammarForJsonSchema(toGrammarSchema(request.format) as never)
        : undefined;
    const result = await session.promptWithMeta(user, {
      ...(grammar ? { grammar } : {}),
      temperature: request.options?.temperature ?? 0,
      seed: request.options?.seed ?? 42,
      maxTokens: request.options?.num_predict ?? 1024,
      budgets: { thoughtTokens: 0 },
    });
    return { content: result.responseText, doneReason: result.stopReason === "maxTokens" ? "length" : "stop" };
  } finally {
    session.dispose({ disposeSequence: false });
    await sequence.clearHistory();
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolveBody, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolveBody(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(text) });
  res.end(text);
}

const server = createServer((req, res) => {
  if (req.method !== "POST" || req.url !== "/api/chat") {
    send(res, 404, { error: "not found" });
    return;
  }
  readBody(req)
    .then((body) => {
      const request = JSON.parse(body) as ChatRequest;
      // One inference at a time, like a single local daemon.
      const job = queue.then(() => chat(request));
      queue = job.catch(() => undefined);
      return job.then(({ content, doneReason }) =>
        send(res, 200, {
          model: request.model ?? basename(modelPath),
          created_at: new Date().toISOString(),
          message: { role: "assistant", content },
          done: true,
          done_reason: doneReason,
        }),
      );
    })
    .catch((error: unknown) => send(res, 500, { error: error instanceof Error ? error.message : "error" }));
});

server.listen(port, "127.0.0.1", () => {
  console.error(`Ollama-compatible endpoint for ${basename(modelPath)} on http://127.0.0.1:${port}/api/chat`);
});
