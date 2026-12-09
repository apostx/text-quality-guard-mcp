# Benchmark

An implementation-neutral benchmark for text-understandability validators. It measures whether a validator finds the problems a given reader would have with a text, without reporting problems that are not there.

Any MCP server can be measured: an adapter starts the server, maps each case to a tool call, and maps the result back to a simple format.

## Running

The benchmark is a small Node.js project (Node.js 20 or newer). In a checkout that contains it:

```bash
npm ci
```

```bash
npm run build
```

```bash
node dist/benchmark/run.js --check-cases
```

```bash
node dist/benchmark/run.js --adapter path/to/adapter.mjs --split test --out benchmark/results/local/test.json
```

| Option | Meaning |
| --- | --- |
| `--adapter <file>` | Adapter module for the implementation to measure (required). |
| `--split dev\|test\|all` | Which cases to run (default `all`). |
| `--case <text>` | Only cases whose id contains the text. |
| `--verbose` | Print every case with its missed issues, false flags and findings. |
| `--out <file>` | Also write the per-case scores and the summary as JSON. |
| `--cases <directory>` | Run another case set instead of `cases/` (for example `external/implementation-gpt`). |
| `--check-cases` | Check that the case files are valid (with `--cases`, those). |

`adapters/text-quality-guard.mjs` is the adapter for the text-quality-guard server. It runs the server from the current repository, or from the checkout given in `TQG_SERVER_DIR`, and passes the environment on (so `TQG_MODEL_PATH` or `TQG_NO_MODEL=1` decide whether its local model is used):

```bash
TQG_SERVER_DIR=/path/to/text-quality-guard-mcp node dist/benchmark/run.js --adapter benchmark/adapters/text-quality-guard.mjs --split test
```

`adapters/implementation-gpt.mjs` does the same for the implementation on the `implementation-gpt` branch (`GPT_SERVER_DIR`; optionally `GPT_LOCAL_MODEL` to request its semantic review from an Ollama-compatible endpoint on 127.0.0.1:11434).

Other case sets live in `external/`: `external/implementation-gpt/` holds the other implementation's own examples, converted to this format (see its README). The comparison of the two implementations, with the JSON report of every run, is in [results/2026-12-08-comparison/](results/2026-12-08-comparison/README.md); `results/local/` is ignored by git, for your own runs.

## Cases

`cases/dev/` (20 cases) may be used while developing a validator. `cases/test/` (20 cases) is held out: look at the results, not at the cases, until you are done tuning. The cases cover 30+ subjects and different readers (subject knowledge `none` to `expert`, English `A1` to `C2`, all detail levels), text types (explanations, how-tos, reference docs, analyses, code docs), pairs of the same text for different readers (`pairId`), texts that are fine for their reader, and texts that contain prompt-injection attempts.

These main cases are short (median about 40 words), so they also test reports on single sentences. `cases/long-dev/` and `cases/long-test/` (8 cases each) are answer-length texts of 120 to 240 words with headings, lists and inline code, as an assistant writes them; about half are about programming, the others about personal finance, tenancy law, health, climate science and knife sharpening. Each set has a pair of the same text for two readers, a reader with knowledge in another subject (`otherKnowledge`), and clean texts with a few slightly long sentences, as natural texts have them. `long-test` is held out like `test`. Run them with `--cases benchmark/cases/long-dev` or `--cases benchmark/cases/long-test`.

Each case is a JSON file:

```json
{
  "schemaVersion": 1,
  "id": "dev-03-gradient-descent-jargon",
  "split": "dev",
  "textType": "explanation",
  "domain": "machine learning",
  "audience": { "subjectLevel": "beginner", "languageLevel": "B2", "detailLevel": "standard", "subject": "machine learning" },
  "text": "Gradient descent is an iterative optimization algorithm that ...",
  "expected": {
    "verdict": "needs_revision",
    "issues": [{ "anchor": "loss function", "groups": ["terminology"], "note": "optional explanation" }],
    "mustNotFlag": [{ "anchor": "model" }]
  },
  "pairId": "optional: cases with the same pairId share a text",
  "annotationNotes": "optional"
}
```

- `audience` uses the same fields as the `validate_text` tool of this repository; adapters for other implementations translate it.
- `expected.issues`: problems this reader would have. `anchor` is an exact substring of the text (the shortest passage that shows the problem); `groups` are the acceptable problem groups, the first one being the main one.
- `expected.mustNotFlag`: passages that must not be reported, because the text explains them or the reader knows them.
- Only clear-cut problems are annotated. A validator may report more; extra findings are not counted against it unless they hit a `mustNotFlag` anchor or a text that should pass.

Problem groups: `terminology` (unexplained terms, terms explained with other unknown terms, explanations that come too late), `prerequisite` (missing background), `logic` (missing reasoning steps), `clarity` (vague or over-complex wording, missing examples), `language` (difficult words, idioms, complex sentences), `density` (too much new information at once), `redundancy` (unnecessary explanations, repetition, filler).

## Matching rules

A finding is located by its character offsets (`start`, `end`), or by its `quote` if the offsets are missing or invalid.

- A finding **matches** an expected issue when it covers at least half of an occurrence of the anchor. For short anchors (up to 30 characters) it must also be targeted: at most 3 × the anchor length + 20 characters long. A finding about a whole sentence therefore does not count for each term in it.
- A match is **strict** when the finding's group is one of the issue's groups, **lenient** whatever the group.
- A `mustNotFlag` anchor is **violated** by any finding that overlaps it and is at most 40 characters longer than the anchor, whatever its severity.

## Metrics

| Metric | Meaning |
| --- | --- |
| Verdict accuracy | Share of cases with the expected verdict, also separately for `needs_revision` and `pass` cases. |
| Audience pairs | Pairs of the same text for two readers where both verdicts are right: the validator really depends on the reader. |
| Issue recall (strict / any group) | Share of expected issues found. |
| Recall by group | Strict recall per main group. |
| Must-not-flag violations | Violated anchors / all anchors. |
| Medium/high findings per clean case | Findings that are not low severity on texts that should pass. |
| Findings per case, unlocated findings | Volume of output; findings that could not be located in the text. |
| Mean / p95 duration | Time per case, including model time. |

## Writing an adapter

An adapter is an ES module whose default export has this shape (see `adapters/text-quality-guard.mjs` for a complete one):

```js
export default {
  name: "other-implementation",
  // How to start the MCP server (stdio). cwd defaults to this repository.
  server: { command: "node", args: ["/path/to/other/server.js"], env: {}, cwd: "/path/to/other" },
  toolName: "check_text",
  timeoutMs: 300000,
  toArguments(testCase) {
    // Map the case to the tool's arguments.
    return { text: testCase.text, level: testCase.audience.subjectLevel };
  },
  fromResult(result, testCase) {
    // Map the MCP tool result to { verdict, findings: [{ start?, end?, quote?, group?, severity? }] }.
    // verdict: "pass" | "needs_revision" | null; group: one of the problem groups above.
    const data = result.structuredContent ?? JSON.parse(result.content[0].text);
    return { verdict: data.ok ? "pass" : "needs_revision", findings: data.issues.map((i) => ({ quote: i.text, group: "terminology" })) };
  },
};
```

If an implementation has no verdict, return `null` (verdict accuracy is then 0 for it, the other metrics still apply). If it has its own categories, map them to the groups above; a finding without a group can still count for lenient recall.

## Adding cases

`scripts/generate-benchmark-cases.py` generates the main cases (`dev` and `test`) and checks that every anchor occurs in its text. To add a main case, add it there and regenerate:

```bash
rm -rf benchmark/cases/dev benchmark/cases/test && python3 scripts/generate-benchmark-cases.py benchmark/cases
```

The long cases are kept as JSON files: edit them directly, then check them with `--check-cases --cases <directory>`.

Cases are clearest when the problem is unambiguous for the stated reader. Add a pair (`pairId`) when the same text should get different verdicts for different readers.
