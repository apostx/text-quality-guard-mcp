# Text Quality Guard MCP

Local-first validation of English text against the needs of its intended reader. The goal is understanding, not a generic readability score.

## Quick start

Requirements: Node.js 22 or newer. No npm dependencies, installation scripts, API keys, or model downloads are required for rule-based operation.

```sh
git clone --branch implementation-gpt https://github.com/apostx/text-quality-guard-mcp.git
cd text-quality-guard-mcp
npm test
```

Run the CLI (JSON input on stdin):

```sh
echo '{"text":"The service uses a saga to ensure eventual consistency.","profile":{"knowledgeLevel":"newcomer","languageLevel":"B1","detailLevel":"detailed"}}' | node src/cli.mjs
```

CLI exit codes: 0 = no findings (not proof of comprehension); 1 = findings to review; 2 = invalid input or incomplete requested semantic review without other findings. The report is JSON on stdout.

## MCP integration

Start the local stdio server with Node. Use the absolute path to the checked-out source.

Claude Code:

```sh
claude mcp add --scope user text-quality-guard -- node /absolute/path/text-quality-guard-mcp/src/server.mjs
```

Codex:

```sh
codex mcp add text-quality-guard -- node /absolute/path/text-quality-guard-mcp/src/server.mjs
```

Or configure any MCP host with command `node` and args `["/absolute/path/text-quality-guard-mcp/src/server.mjs"]`.

The server implements a limited stdio subset of the 2025-06-18, 2025-11-25 and 2026-07-28 protocol revisions. The modern interface advertises SEP-2640 skill discovery, retrieval and a SHA-256 manifest. Older clients can access the same writing guidance as a resource or prompt. The standalone [SKILL.md](skills/text-quality-guard/SKILL.md) can also be copied into an Agent Skills-compatible host. Actual activation and tool permissions are controlled by the host. Full SDK conformance and real-client interoperability have not been established.

## Tools

| Tool | Required arguments | Purpose |
|---|---|---|
| get_guidelines | none | Generate audience-specific writing rules |
| validate_text | text | Identify potential comprehension barriers |
| compare_texts | source, revision | Flag possible information loss or changes in meaning |

The first two accept a request-local `profile`. The latter two accept `semantic: true` to explicitly request a locally configured model. No tool accepts file paths or URLs.

Example profile:

```json
{
  "knowledgeLevel": "newcomer",
  "languageLevel": "B1",
  "detailLevel": "detailed",
  "topic": "distributed systems",
  "topicLevels": {"JavaScript": "expert", "distributed systems": "beginner"},
  "knownConcepts": ["database", "API"],
  "unknownConcepts": ["vector clock"]
}
```

Knowledge levels: newcomer, beginner, intermediate, advanced, expert. Language levels: A1, A2, B1, B2, C1, C2 (targets, not certified measurements). Detail: brief, standard, detailed, comprehensive. A matching topic overrides general knowledge. Explicit known and unknown concepts override the curated terminology rules. The default profile is newcomer/B1/standard. Profiles are not persisted by the server.

## Optional local semantic review

The rule-based validator intentionally cannot assess all missing knowledge, logic or information loss. An optional small local model can provide additional evidence-linked suggestions. The adapter uses only the fixed loopback Ollama endpoint at 127.0.0.1:11434 and is disabled by default.

1. Independently install and configure a trusted Ollama instance for offline local inference. Disable cloud features and block outbound network access as appropriate to your environment.
2. Independently obtain and review a small local model, e.g. a 1–4B parameter model suitable for structured JSON output. The project does not download anything or choose a model automatically.
3. Start the server with `node src/server.mjs --local-model YOUR_INSTALLED_TAG`.
4. Call validate_text or compare_texts with `semantic: true`. The caller must explicitly opt in.

For CLI use: `node src/cli.mjs validate_text --local-model YOUR_INSTALLED_TAG`.

A localhost endpoint is not a security guarantee: the local daemon must itself be trusted and prohibited from forwarding content to cloud services. Neither the quality of a real model nor its memory/CPU requirements have been measured in this implementation environment.

## Reports and limitations

Findings contain a rule identifier, exact quotation, zero-based UTF-16 offsets, explanation and suggested action. Long quotations are clipped and retain spanEnd. All heuristic and model findings are warnings rather than established facts. Reports distinguish completed, not-run, unavailable, partial, failed and size-limited semantic coverage. A clean report does not imply the text is understandable or factually correct.

The original seed lexicons are intentionally limited. Markdown segmentation, acronym expansion, definitions, word difficulty and information density are approximate. The rules do not provide full CEFR classification, comprehensive terminology recognition, factual validation, or semantic equivalence. The detail level is applied by guidance and optional semantic review, not by a deterministic completeness guarantee. Code fences and inline code are excluded from linguistic analysis. Surface comparison can flag equivalent unit conversions and miss semantic changes.

Limits: 24,000 UTF-16 code units per text; 512 KiB per JSON-RPC frame; four concurrent requests; 200 rule findings plus up to 30 model findings; 12,000 serialized characters for the semantic request; 45-second local request deadline; 128 KiB local response cap. Larger texts can be reviewed in context-preserving sections.

## Development

- src/core.mjs: profiles, guidance, deterministic validation, comparison, model evidence filtering.
- src/service.mjs: tool definitions and semantic workflow.
- src/local-model.mjs: explicitly enabled loopback HTTP adapter.
- src/protocol.mjs: small dependency-free MCP dispatcher.
- src/server.mjs: bounded stdio transport.
- src/cli.mjs: direct JSON-in/JSON-out interface.
- test/benchmark.mjs: development examples and assertions.
- test/protocol.mjs and test/transport.mjs: protocol, process and synthetic local endpoint tests.
- benchmark/baseline.json: the latest development benchmark output.

```sh
npm run benchmark
npm test
```

The development benchmark is a small, hand-authored regression set, not an independent or representative measure of accuracy. Cases intentionally include missed problems. Precision and recall are measured per expected rule category per text, not per individual finding. The final comparison should use a separately created, held-out benchmark with real reader assessments and both positive and negative cases.

See [SECURITY.md](SECURITY.md) for security boundaries. No third-party project code was copied; the protocol implementation follows published MCP interfaces. This branch is an independent implementation and is not merged into main.
