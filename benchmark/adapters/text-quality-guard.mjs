// Benchmark adapter for the text-quality-guard MCP server.
//
// The server must be built (`npm run build` in its checkout). By default the adapter expects it in the
// repository the benchmark runs from; set TQG_SERVER_DIR to use a checkout somewhere else.
// The server inherits the environment, so TQG_MODEL_PATH / TQG_NO_MODEL decide whether its local model is used.
// Copy this file to write an adapter for another implementation; see benchmark/README.md.
import { resolve } from "node:path";

const withModel = Boolean(process.env.TQG_MODEL_PATH) && process.env.TQG_NO_MODEL !== "1";

/** @type {import("../run.js").Adapter} */
const adapter = {
  name: `text-quality-guard (MCP, ${withModel ? "with local model" : "rules only"})`,
  server: {
    command: process.execPath,
    args: ["dist/src/index.js"],
    ...(process.env.TQG_SERVER_DIR ? { cwd: resolve(process.env.TQG_SERVER_DIR) } : {}),
  },
  toolName: "validate_text",
  timeoutMs: 300_000,
  toArguments(testCase) {
    return { text: testCase.text, audience: testCase.audience, maxFindings: 100 };
  },
  fromResult(result) {
    if (result.isError) {
      throw new Error(result.content?.map((c) => c.text ?? "").join(" ") || "tool error");
    }
    const data = result.structuredContent;
    return {
      verdict: data.verdict,
      findings: data.findings.map((f) => ({ start: f.start, end: f.end, quote: f.quote, group: f.group, severity: f.severity })),
    };
  },
};

export default adapter;
