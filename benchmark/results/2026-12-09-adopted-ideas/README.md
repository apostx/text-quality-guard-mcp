# After adopting implementation-gpt's ideas (2026-12-09)

The [comparison of 2026-12-08](../2026-12-08-comparison/README.md) listed what text-quality-guard could take from implementation-gpt. This snapshot measures text-quality-guard after adopting most of it, with the same runner, cases, model file and machine type. implementation-gpt was not run again: its column is copied from the 2026-12-08 snapshot.

**In short.** On implementation-gpt's examples, text-quality-guard with its model now decides 0.89 of the verdicts right (before: 0.69) and finds 0.86 of the annotated problems (before: 0.67); implementation-gpt without a model reaches 0.92 and 0.91. Nothing that must not be reported is reported any more (before: 3 of 15). These examples were used while making the changes, so these are not held-out results. On the held-out test split of the main cases, the verdicts are the same as before (0.80 without the model, 1.00 with it), one more problem is found in the right group and one passage fewer that must not be reported is reported.

## What changed

| Idea from the comparison | Change |
| --- | --- |
| `unknownConcepts` | New field of the reader profile. Each listed term is reported with high severity until the text explains it, whatever the reader's level. |
| A text that starts with "This …" | New finding `unclear_reference` (clarity group): the first sentence starts with "This", "That", "These", "Those", "It" or "They" and a verb, so it refers to something the text never names. |
| Inflected plain-language words | "facilitates", "utilized", "leveraging" now match the plain-language list. A formal word that is also rare for the reader's English level is reported as `difficult_word` (language group) instead of `unnecessary_complexity`. |
| The model's phrase around an acronym | When the model returns "Use the XYZ", the acronym "XYZ" keeps the rules' finding. An acronym that a reader with no or beginner knowledge needs explained stays high severity, whatever the model's rating. |
| The expert's own terms | For advanced and expert readers, rare nouns of their field ("the quorum") are no longer reported as hard words, even with a low English level. |
| Comparing a revision with its source | New tool `compare_texts` (see the [README](../../../README.md#compare_texts)). It is not part of this benchmark; it is tested with hand-written pairs. |
| The guidelines as an Agent Skill | [`skills/write-for-reader/SKILL.md`](../../../skills/write-for-reader/SKILL.md) (then `skills/text-quality-guard/`). |

Not adopted, on purpose:

- A definition in the next sentence still counts as an explanation ("The cache speeds up reads. A cache is …"). Many readers can follow that order.
- The verdict still weighs the findings, so one medium finding does not fail a text. implementation-gpt fails a text on any finding; with its model on, that failed most clean texts in the comparison.

## Results

Metrics as in the [2026-12-08 snapshot](../2026-12-08-comparison/README.md#results). "Before" is the 2026-12-08 run of commit `124962a`, "after" this run of commit `ca5d8d2`.

### Main cases, test split (20 cases, held out)

| Metric | Rules only, before | Rules only, after | With model, before | With model, after |
| --- | --- | --- | --- | --- |
| Verdict accuracy | 0.80 | 0.80 | 1.00 | 1.00 |
| … on needs_revision cases | 0.67 | 0.67 | 1.00 | 1.00 |
| … on pass cases | 1.00 | 1.00 | 1.00 | 1.00 |
| Issue recall, right group | 0.48 | 0.50 | 0.85 | 0.87 |
| Issue recall, any group | 0.56 | 0.56 | 0.91 | 0.91 |
| Must-not-flag violations | 4/40 | 3/40 | 5/40 | 4/40 |
| Medium/high findings per pass case | 0.13 | 0.13 | 0.13 | 0.13 |
| Findings per case | 2.90 | 2.85 | 4.25 | 4.20 |
| Mean / p95 time per case | 5 ms / 70 ms | 8 ms / 91 ms | 6.0 s / 20.0 s | 6.7 s / 22.8 s |
| Errors | 0 | 0 | 0 | 0 |
| Found: clarity | 1/2 | 1/2 | 1/2 | 1/2 |
| Found: language | 7/8 | 8/8 | 7/8 | 8/8 |
| Found: logic | 2/2 | 2/2 | 2/2 | 2/2 |
| Found: prerequisite | 0/1 | 0/1 | 1/1 | 1/1 |
| Found: redundancy | 4/4 | 4/4 | 4/4 | 4/4 |
| Found: terminology | 12/37 | 12/37 | 31/37 | 31/37 |

### Main cases, dev split (20 cases)

| Metric | Rules only, before | Rules only, after | With model, before | With model, after |
| --- | --- | --- | --- | --- |
| Verdict accuracy | 0.95 | 0.95 | 1.00 | 1.00 |
| … on needs_revision cases | 0.92 | 0.92 | 1.00 | 1.00 |
| … on pass cases | 1.00 | 1.00 | 1.00 | 1.00 |
| Issue recall, right group | 0.58 | 0.59 | 0.88 | 0.89 |
| Issue recall, any group | 0.70 | 0.70 | 0.92 | 0.92 |
| Must-not-flag violations | 2/52 | 2/52 | 0/52 | 0/52 |
| Medium/high findings per pass case | 0.13 | 0.13 | 0.13 | 0.13 |
| Findings per case | 3.60 | 3.60 | 4.65 | 4.65 |
| Mean / p95 time per case | 7 ms / 97 ms | 8 ms / 111 ms | 6.3 s / 16.0 s | 7.3 s / 16.7 s |
| Errors | 0 | 0 | 0 | 0 |
| Found: density | 1/1 | 1/1 | 1/1 | 1/1 |
| Found: language | 11/12 | 12/12 | 11/12 | 12/12 |
| Found: logic | 2/2 | 2/2 | 2/2 | 2/2 |
| Found: prerequisite | 0/1 | 0/1 | 0/1 | 0/1 |
| Found: redundancy | 5/5 | 5/5 | 5/5 | 5/5 |
| Found: terminology | 18/43 | 18/43 | 37/43 | 37/43 |

### implementation-gpt's own examples (26 cases, converted)

| Metric | Rules only, before | Rules only, after | With model, before | With model, after | implementation-gpt, rules only (2026-12-08) |
| --- | --- | --- | --- | --- | --- |
| Verdict accuracy | 0.54 | 0.69 | 0.69 | 0.89 | 0.92 |
| … on needs_revision cases | 0.20 | 0.47 | 0.47 | 0.80 | 0.87 |
| … on pass cases | 1.00 | 1.00 | 1.00 | 1.00 | 1.00 |
| Issue recall, right group | 0.29 | 0.48 | 0.67 | 0.86 | 0.91 |
| Issue recall, any group | 0.57 | 0.71 | 0.76 | 0.91 | 0.91 |
| Must-not-flag violations | 3/15 | 0/15 | 3/15 | 0/15 | 0/15 |
| Medium/high findings per pass case | 0.09 | 0.00 | 0.09 | 0.00 | 0.00 |
| Findings per case | 0.96 | 0.92 | 1.23 | 1.15 | 0.81 |
| Mean / p95 time per case | 4 ms / 5 ms | 6 ms / 5 ms | 2.6 s / 5.9 s | 2.9 s / 5.7 s | 2 ms / 9 ms |
| Errors | 0 | 0 | 0 | 0 | 0 |
| Found: clarity | 1/3 | 2/3 | 1/3 | 2/3 | 2/3 |
| Found: density | 0/1 | 0/1 | 1/1 | 1/1 | 1/1 |
| Found: language | 2/3 | 3/3 | 2/3 | 3/3 | 3/3 |
| Found: terminology | 3/14 | 5/14 | 10/14 | 12/14 | 13/14 |

## What is still missed

On implementation-gpt's examples, with the model, three of the 26 verdicts are wrong:

- `gpt-03`: "The cache speeds up reads. A cache is a place where …" for a reader with no knowledge of the subject. The definition in the next sentence counts as an explanation (see above).
- `gpt-11`: "We must ascertain the underlying cause." for an expert with B1 English. "ascertain" is reported (medium severity), but one medium finding does not fail a text (see above).
- `gpt-22`: "The service makes the data correct by applying the correct procedure." A vague description of how something works is not detected.

On the held-out test split, two findings changed: "leveraging" is now reported as a hard word (the language group the case expects), and "concurrency" is no longer reported as a hard word for the expert reader of `test-10`. The misses are the same as before; see [docs/BENCHMARK-RESULTS.md](../../../docs/BENCHMARK-RESULTS.md#what-goes-wrong).

## How it was measured

- As in the 2026-12-08 snapshot: a 4-core cloud VM, CPU only, one case at a time, each server run over MCP stdio through `benchmark/adapters/text-quality-guard.mjs`, with the Gemma 4 E2B Q4_0 model file. Times include the MCP round trip.
- Code: commit `ca5d8d2` on branch `claude/adopt-implementation-gpt-ideas`. The later commits that add these results change only the writing guidelines, the Agent Skill and the documentation, not the checks.
- The machine had just started, and the first model run (dev split) read the model file from a cold disk: its first case took 105 s, ran out of the model's time budget and lost two terms. That run was repeated with the file in memory; the table shows the repeat.
- With 20–26 cases per set, a difference of one or two cases is noise.

Reproduce (`npm ci && npm run build`):

```bash
TQG_MODEL_PATH=models/gemma-4-E2B-it-Q4_0.gguf node dist/benchmark/run.js --adapter benchmark/adapters/text-quality-guard.mjs --split test
```

```bash
TQG_MODEL_PATH=models/gemma-4-E2B-it-Q4_0.gguf node dist/benchmark/run.js --adapter benchmark/adapters/text-quality-guard.mjs --cases benchmark/external/implementation-gpt
```

`TQG_NO_MODEL=1` runs without the model. The JSON reports of every run are in this folder.
