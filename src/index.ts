#!/usr/bin/env node
/**
 * Entry point: starts the MCP server on stdio.
 *
 *   text-quality-guard-mcp [--model path/to/model.gguf] [--no-model]
 *
 * See README.md for the environment variables.
 */
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { createModel, loadConfig } from "./config.js";
import { SERVER_NAME, SERVER_VERSION, createServer } from "./server.js";
import { loadBundledSkills } from "./skills.js";

const HELP = `${SERVER_NAME} ${SERVER_VERSION}: MCP server (stdio) that checks whether English texts are understandable for a given reader.

Usage: text-quality-guard-mcp [--model <file.gguf>] [--no-model]

  --model <file>   Local GGUF model for term rating (also TQG_MODEL_PATH). Without it, rules only.
  --no-model       Rules only, even if TQG_MODEL_PATH is set.
  --help           Show this help.
  --version        Show the version.

The model file is never downloaded automatically; see README.md.`;

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes("--help") || argv.includes("-h")) {
    process.stdout.write(`${HELP}\n`);
    return;
  }
  if (argv.includes("--version")) {
    process.stdout.write(`${SERVER_VERSION}\n`);
    return;
  }
  const config = loadConfig(process.env, argv);
  const setup = createModel(config);
  // Diagnostics go to stderr: stdout carries the MCP protocol.
  process.stderr.write(
    `[${SERVER_NAME}] ${setup.analyzer ? `local model: ${setup.analyzer.modelName}` : `rules only (${setup.reason})`}\n`,
  );
  const skills = await loadBundledSkills({
    onWarning: (message) => process.stderr.write(`[${SERVER_NAME}] skill problem: ${message}\n`),
  }).catch((error: unknown) => {
    // The tools work without the skill: report the problem and go on.
    process.stderr.write(`[${SERVER_NAME}] skills not served: ${error instanceof Error ? error.message : String(error)}\n`);
    return null;
  });
  const server = createServer({
    model: setup.analyzer,
    ...(setup.reason ? { modelUnavailableReason: setup.reason } : {}),
    config,
    skills,
  });
  const shutdown = async () => {
    try {
      await server.close();
      await setup.model?.unload();
    } finally {
      process.exit(0);
    }
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
  process.stdin.on("close", () => void shutdown());
  await server.connect(new StdioServerTransport());
}

main().catch((error: unknown) => {
  process.stderr.write(`[${SERVER_NAME}] fatal: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
