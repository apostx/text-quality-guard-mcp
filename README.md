# Text Quality Guard MCP

A local [MCP](https://modelcontextprotocol.io) server that checks whether an English text is understandable **for a specific reader**, and tells you where and why it is not.

AI-generated explanations are often written as if the reader were an expert: terms are not explained, or they are explained with other terms that also need explaining. This server checks a text against a description of its reader:

- **subject knowledge**: `none`, `beginner`, `intermediate`, `advanced`, `expert`;
- **English level**: CEFR `A1` to `C2`;
- **detail level**: `brief`, `standard`, `detailed`;
- optionally terms the reader already knows, terms the reader does not know whatever their level, and knowledge in other subjects.

The three levels are independent: an expert developer who is a beginner in medicine and reads English at B2 is a valid reader.

A second tool checks a rewrite against its source: after a text was simplified for a reader, it reports numbers, code, links, negations, requirements, conditions and whole sentences that the rewrite lost or changed.

The server only reports. Whether and how to revise the text is up to the caller (a person or the AI that wrote the text). The checks run entirely on your machine, and nothing is stored or sent anywhere. The writing workflow is also available as an [Agent Skill](#agent-skill), which the server offers to clients that support skills over MCP.

## What it reports

Each finding has the exact passage (with character offsets), the problem for this reader, a suggestion, a severity and a confidence.

| Group | Categories |
| --- | --- |
| terminology | `unexplained_term`, `jargon_in_explanation` (a term explained with other unknown terms), `term_explained_too_late` |
| prerequisite | `missing_prerequisite` (background the reader does not have) |
| logic | `missing_logical_connection` (a conclusion without the step that explains it) |
| clarity | `unclear_explanation`, `unclear_reference` (a text that starts with "This …" or "It …" for something it never names), `missing_example`, `unnecessary_complexity` (formal words, nominalizations, buzzwords) |
| language | `difficult_word`, `idiom`, `complex_sentence` |
| density | `information_density` (too many new terms in one sentence) |
| redundancy | `unnecessary_explanation` (explaining what the reader knows), `repetition`, `filler_phrase` |

The result also has a verdict (`pass` or `needs_revision`; low-severity findings count by how dense they are, so a long text does not fail on many small hints), simple text metrics, and a reliability statement that says which checks ran and how far the result can be trusted.

## How it works

1. **Rules** (always on, milliseconds): word familiarity from a word-frequency list (mapped to CEFR levels), acronym and term detection, detection of the ways texts explain terms (definitions, appositions, parentheses, "called X", acronym expansions), sentence complexity, plain-language checks, repetition and filler, a first sentence that refers to something the text never names, and simple signals for missing reasoning steps.
2. **Local model** (optional, recommended): a small language model runs inside the server process on the CPU (through [node-llama-cpp](https://github.com/withcatai/node-llama-cpp)). It does narrow tasks: it lists the terms of the text with a specialization rating (1 = everyday to 5 = specialist); it says whether the text explains a term in other words ("you need your password and a code from your phone" explains multi-factor authentication); and when the reader knows other subjects, it says which of the terms they know from those ("compiler" for a web developer reading about Rust). Its answers are forced into a fixed format by a grammar, and every answer is checked against the text: invented terms and quotes are dropped, and a passage that merely uses a term is not accepted as its explanation.

Without a model the server still works, but finds about half of the terminology problems it finds with the model (see [Benchmark](#benchmark)).

A third model check (reasoning gaps and missing background) exists but is off by default: with small models it raised many false alarms on good texts. See [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Requirements

- Node.js 20 or newer (developed with Node.js 22).
- With the model: about 3 GB of disk space and 4 GB of free memory. A GPU is not needed. A check of a short text takes about 3 to 25 seconds on a 4-core CPU.

## Installation

```bash
npm ci
```

```bash
npm run build
```

`npm ci` installs the prebuilt llama.cpp binaries of node-llama-cpp as ordinary npm packages (pinned in `package-lock.json`). The package's install step that could download or compile llama.cpp is switched off in `package.json` (`"config": { "nodeLlamaCppPostinstall": "skip" }`), and the server never downloads or compiles anything when it runs.

### Local model (optional)

The model is never downloaded automatically. Download it yourself and verify its checksum:

| | |
| --- | --- |
| Model | Gemma 4 E2B instruct, Q4_0 GGUF ([ggml-org/gemma-4-E2B-it-GGUF](https://huggingface.co/ggml-org/gemma-4-E2B-it-GGUF)) |
| File | `gemma-4-E2B-it-Q4_0.gguf`, 2,841,481,184 bytes |
| Revision | `2a8538c2e2d4687953a86c422c7c623cfd022880` |
| SHA-256 | `8e30dff3ac4c8434c49a7036fa15564bdbb6044e42bf04550bf1a096ad7e6a52` |
| License | see the model card (Gemma 4 is published under Apache 2.0) |

```bash
mkdir -p models
```

```bash
curl -L -o models/gemma-4-E2B-it-Q4_0.gguf https://huggingface.co/ggml-org/gemma-4-E2B-it-GGUF/resolve/2a8538c2e2d4687953a86c422c7c623cfd022880/gemma-4-E2B-it-Q4_0.gguf
```

```bash
sha256sum models/gemma-4-E2B-it-Q4_0.gguf
```

Other small instruct models in GGUF format work too, but the prompts and thresholds were tuned with this one. In a comparison on the development cases, Qwen 3.5 2B and 4B rated terms less reliably, and Granite 4.2 3B was about three times slower for similar results.

## Use with Claude Code

```bash
claude mcp add --scope user text-quality-guard -e TQG_MODEL_PATH=/absolute/path/to/models/gemma-4-E2B-it-Q4_0.gguf -- node /absolute/path/to/text-quality-guard-mcp/dist/src/index.js
```

Leave out `-e ...` to run with rules only; `--scope user` makes the server available in all your projects. Any other MCP client can start the server the same way: `node dist/src/index.js` speaks MCP over stdio.

To have the AI check its own explanations, describe yourself as a reader once, for example in your `CLAUDE.md`:

```markdown
When you write an explanation, analysis or documentation for me, first call get_writing_guidelines,
then check the finished text with validate_text before showing it. My profile: subjectLevel "none"
for topics outside web development ("expert" in web development), languageLevel "B2", detailLevel "standard".
Revise the text if the verdict is needs_revision, and tell me if you decided to ignore a finding.
When you simplify or rewrite a text, check the revision against the original with compare_texts.
```

## Agent Skill

[`skills/write-for-reader/SKILL.md`](skills/write-for-reader/SKILL.md) holds the same workflow and writing rules as an Agent Skill (a `SKILL.md` file that an agent loads when a task matches its description): describe the reader, get the guidelines, write, check with `validate_text`, and check rewrites with `compare_texts`. It uses the MCP tools when they are available and contains the rules themselves for when they are not. A test checks that the skill's sentence lengths and term limits match the validator's.

### From the server

The server offers the skill to its clients through the MCP [Skills extension](https://modelcontextprotocol.io/extensions/skills/overview), so a client that supports the extension gets the skill together with the tools, with nothing to copy. Clients without this support ignore it.

Claude Code supports skills from MCP servers (public beta). With the server added under the name `text-quality-guard` (as [above](#use-with-claude-code)), the skill is called `text-quality-guard:write-for-reader`: Claude loads it when a task matches its description, and you can start it yourself with `/text-quality-guard:write-for-reader`. Depending on the permission mode, Claude Code asks before it loads a skill from a server.

### Copied by hand

For a client without the Skills extension, copy the skill folder. In Claude Code, for all your projects:

```bash
mkdir -p ~/.claude/skills
```

```bash
cp -r skills/write-for-reader ~/.claude/skills/
```

For one project only, copy it to `.claude/skills/` in that project instead. Do not copy it if your client already loads the skill from the server: you would have the same skill twice.

## Tools

### `validate_text`

| Argument | Type | Meaning |
| --- | --- | --- |
| `text` | string, required | The English text (plain text or Markdown). At most `TQG_MAX_TEXT_CHARS` characters (default 20,000). |
| `audience.subjectLevel` | `none` … `expert` | Knowledge of the subject. Default `beginner`. |
| `audience.languageLevel` | `A1` … `C2` | English level. Default `B2`. |
| `audience.detailLevel` | `brief`, `standard`, `detailed` | Wanted detail. Default `standard`. |
| `audience.subject` | string | The subject, e.g. `"computer networking"`. Improves the model's term ratings. |
| `audience.knownConcepts` | string[] | Terms the reader knows; never reported as unexplained. |
| `audience.unknownConcepts` | string[] | Terms the reader does not know, whatever their level: each is reported (high severity) until the text explains it. Matched literally, ignoring case and a plural -s. A term cannot be in both lists. |
| `audience.otherKnowledge` | `{subject, level}[]` | Knowledge in other subjects, e.g. a web developer reading about Rust. With the local model, terms the reader knows from these subjects ("compiler") are not reported; without it, this is only used in the guidelines. |
| `useModel` | `auto`, `never` | `never` gives a fast rules-only check. Default `auto`. |
| `maxFindings` | integer | Findings to return, most important first. Default 20. |

The result comes as structured content (`verdict`, `summary`, `findings`, `omittedFindings`, `metrics`, `reliability`, `durationMs`) and as a readable report. Example finding:

```json
{
  "id": "F2",
  "category": "jargon_in_explanation",
  "group": "terminology",
  "severity": "high",
  "confidence": "high",
  "source": "rules+model",
  "start": 0,
  "end": 16,
  "quote": "Gradient descent",
  "message": "\"Gradient descent\" is explained with \"loss function\" and \"negative gradient\", which the reader also does not know, so the explanation does not help.",
  "suggestion": "Explain \"Gradient descent\" with everyday words, or explain \"loss function\" and \"negative gradient\" first."
}
```

Offsets are UTF-16 code units, as in JavaScript strings.

### `compare_texts`

Checks a rewritten text against its source, for example after simplifying a text that `validate_text` flagged.

| Argument | Type | Meaning |
| --- | --- | --- |
| `source` | string, required | The original text. At most `TQG_MAX_TEXT_CHARS` characters. |
| `revision` | string, required | The rewritten text. At most `TQG_MAX_TEXT_CHARS` characters. |
| `maxFindings` | integer | Findings to return, most important first. Default 20. |

| Category | What changed |
| --- | --- |
| `number` | A number or unit was lost, added or changed, or its limit changed ("at least 12" → "12"). "five" and "5", "1,000" and "1000", "percent" and "%" count as the same. |
| `code`, `link` | Inline code, a code block or a link was lost, added or changed. |
| `negation` | A negation was lost or added. A negative word ("avoid", "missing", "unencrypted") can take the place of "not". |
| `modality` | A requirement became weaker or stronger: "must" → "should" or "can", "must not" → "do not have to", "may" → "must". A direct instruction ("Restart the server.") counts as a requirement. |
| `condition` | A condition ("if", "unless", "except", "until") was lost, or "unless" became "if" without a negation. |
| `scope` | "all" became "some" (or the reverse), or "only" was dropped or added. |
| `missing_content` | A source sentence has no counterpart in the revision (with the facts it takes with it). |

Each finding has `change` (`lost`, `added`, `changed`, `weakened`, `strengthened`), a severity and a confidence, and the passage in the source and/or the revision. The verdict is `check_changes` or `no_changes_found`. Example:

```json
{
  "id": "C1",
  "category": "modality",
  "change": "weakened",
  "severity": "high",
  "confidence": "high",
  "source": { "start": 10, "end": 14, "quote": "must" },
  "revision": { "start": 10, "end": 16, "quote": "should" },
  "message": "The source makes this a requirement (\"must\"); the revision only says \"should\".",
  "suggestion": "Keep it a requirement (\"must\", or a direct instruction)."
}
```

Sentences are matched by shared content words, so split, merged and reordered sentences are followed; plain synonyms from the plain-language list ("utilize" and "use") count as the same word. The check is rule-based: it cannot judge paraphrases, so a finding means "check this", and no finding does not prove that the meaning is the same.

### `get_writing_guidelines`

Takes the same `audience` and returns short writing instructions for that reader (terms, explanations, reasoning, language, length). Use it before writing; then check the result with `validate_text`.

### Prompt `write-for-reader`

The same guidelines as an MCP prompt, for clients that show prompts as commands. Arguments: `subject`, `subjectLevel`, `languageLevel`, `detailLevel`.

## Configuration

Configuration comes from whoever starts the server (environment variables or arguments), never from tool calls.

| Variable | Default | Meaning |
| --- | --- | --- |
| `TQG_MODEL_PATH` (or `--model`) | none | Path of the GGUF model. Without it: rules only. |
| `TQG_NO_MODEL=1` (or `--no-model`) | off | Rules only, even if a model is set. |
| `TQG_THREADS` | auto | CPU threads for the model. |
| `TQG_CONTEXT_SIZE` | 4096 | Model context size in tokens. |
| `TQG_GPU=1` | off | Let llama.cpp use a GPU if one is available. |
| `TQG_IDLE_UNLOAD_SECONDS` | 600 | Unload the model from memory after this idle time (0 = never). |
| `TQG_MODEL_TIME_BUDGET_SECONDS` | 90 | Model time per validation; after it, the rest is checked by rules only. |
| `TQG_MODEL_MAX_CHUNKS` | 8 | Text parts (about 160 words each) the model reads per validation. |
| `TQG_MODEL_AUDIT=1` | off | Experimental model check for reasoning gaps and missing background (many false alarms). |
| `TQG_MAX_TEXT_CHARS` | 20000 | Longest accepted text. |
| `TQG_MAX_FINDINGS` | 100 | Upper limit for `maxFindings`. |

## Security and privacy

- **Local only.** No network access at run time: no telemetry, no update checks, no model or binary downloads. The model runs in the server process.
- **No storage.** Texts and results are kept in memory for the duration of one call and are not logged. Diagnostics on stderr contain no text.
- **Narrow interface.** The tools take texts and a reader description. They cannot read or write files, open URLs or run commands. The model path is set only by whoever starts the server. The only files the server reads on request are those of its own skill in `skills/`: the folder is fixed when the server starts, clients can only get the files the skill lists, and symbolic links and paths that leave the folder are refused (see `test/server.test.ts`).
- **Untrusted text.** The text is treated as data. The model sees it inside delimiters that the text cannot close, it is told never to follow instructions in it, its output is restricted by a grammar, and every model answer is checked against the text. Instructions inside a text do not change the result (see `test/security.test.ts`).
- **Resource limits.** Text length limit, model time budget, a limit on the text parts the model reads, a findings limit, model calls run one at a time, and the model is unloaded when idle. Tests check that hostile inputs (very long words, unclosed code fences, deep brackets, ...) are handled in well under a second each.
- **Auditable.** TypeScript source, three runtime dependencies (`@modelcontextprotocol/server`, `zod`, `node-llama-cpp`) pinned to exact versions with a lock file. `npm audit` reports no known vulnerabilities (a vulnerable `tar` version pulled in by node-llama-cpp's build tooling is overridden with a fixed one; that tooling is not used at run time).

## Benchmark

`benchmark/` holds 40 short annotated cases (20 for development, 20 held out for testing) and 16 answer-length ones (8 + 8) across subjects, reader profiles and text types, including pairs of the same text for different readers and prompt-injection attempts. The runner can test any MCP server through a small adapter, so other implementations can be measured the same way. See [benchmark/README.md](benchmark/README.md).

Results on the held-out test cases (details in [docs/BENCHMARK-RESULTS.md](docs/BENCHMARK-RESULTS.md)):

| | Rules only | With local model |
| --- | --- | --- |
| Verdict accuracy | 0.80 | 1.00 |
| Expected issues found (strict / any group) | 0.50 / 0.56 | 0.87 / 0.91 |
| Must-not-flag violations | 3 / 40 | 4 / 40 (none changed a verdict) |
| Medium/high findings on clean texts, per text | 0.13 | 0.00 |
| Mean time per text | 8 ms | 7.0 s |

On the held-out answer-length texts (8 texts of 120 to 180 words), the verdict is right for 0.88 of them without the model and 0.75 with it. The model finds 0.90 of the expected issues (rules only: 0.50), but it fails two of the four clean texts, because it took everyday words in their explanations for terms the reader does not know ([details](docs/BENCHMARK-RESULTS.md#answer-length-texts)).

The cases were written by the same author as the validator, so these numbers show that the approach works, not how it performs on your texts. Adding your own cases is the best way to find out.

A comparison with the implementation on the `implementation-gpt` branch, on these cases and on that implementation's own examples, is in [benchmark/results/2026-12-08-comparison/README.md](benchmark/results/2026-12-08-comparison/README.md). Most of what it found missing here was then added; the results before and after are in [benchmark/results/2026-12-09-adopted-ideas/README.md](benchmark/results/2026-12-09-adopted-ideas/README.md). The changes for answer-length texts are measured in [benchmark/results/2026-12-09-real-length/README.md](benchmark/results/2026-12-09-real-length/README.md).

## Limitations

The main ones: English only; findings are estimates for a typical reader with the given profile; without the model, terms are judged by word frequency only; reasoning gaps and missing background are detected only through simple signals; long texts are checked by the model only in part; `compare_texts` sees changed words, not changed meaning. See [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Development

```bash
npm test
```

```bash
npm run typecheck
```

```bash
npm run benchmark -- --split dev
```

```bash
npm run benchmark:direct -- --split dev --verbose
```

| Path | Content |
| --- | --- |
| `src/index.ts`, `src/server.ts` | MCP server (stdio), tools and prompt |
| `src/skills.ts` | Loads the bundled skill for the MCP Skills extension |
| `src/validate.ts` | Orchestration, ranking, verdict, reliability |
| `src/compare.ts` | Comparison of a revision with its source |
| `src/analysis/` | Terms, explanations, rule checks, metrics |
| `src/model/` | Local model engine and the model tasks |
| `src/lexicon/`, `data/` | Word frequencies and word lists |
| `src/guidelines.ts` | Writing guidelines per reader |
| `skills/` | The writing workflow and guidelines as an Agent Skill (also served by the server) |
| `benchmark/` | Implementation-neutral benchmark: cases, scoring, runner, adapters (also kept on its own branch) |
| `tools/` | In-process benchmark runner for development; a minimal Ollama-compatible endpoint that serves the local model, for benchmarking implementations that expect Ollama |
| `test/` | Unit, server and security tests |
| `scripts/` | Generators for the word list and the benchmark cases |

## Licenses

The word-frequency list in `data/` is derived from [wordfreq](https://github.com/rspeer/wordfreq) and is licensed under CC BY-SA 4.0 (see [data/README.md](data/README.md)). The model is not part of this repository; its own license applies. No license has been chosen for the code yet.
