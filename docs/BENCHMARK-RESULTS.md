# Benchmark results

Results of this repository's validator (version 0.1.0, commit `635fc0e`, measured on 2026-12-09) on the benchmark cases in `benchmark/cases/`, on a 4-core CPU without GPU. Model: `gemma-4-E2B-it-Q4_0.gguf` (see the README). The model's comprehension audit (`TQG_MODEL_AUDIT`) was off, as by default.

The development cases were used to tune the rules and thresholds; the test cases were not looked at while tuning, so the test columns are the fairer estimate. All cases were written by the author of the validator, which favors it; an independently written case set will give lower numbers.

| Metric | Dev, rules only | Dev, with model | Test, rules only | Test, with model |
| --- | --- | --- | --- | --- |
| Verdict accuracy | 0.95 | 1.00 | 0.80 | 1.00 |
| … on `needs_revision` cases | 0.92 | 1.00 | 0.67 | 1.00 |
| … on `pass` cases | 1.00 | 1.00 | 1.00 | 1.00 |
| Audience pairs, both verdicts right | 2/2 | 2/2 | 2/2 | 2/2 |
| Issue recall, strict group | 0.59 | 0.89 | 0.50 | 0.87 |
| Issue recall, any group | 0.70 | 0.92 | 0.56 | 0.91 |
| Terminology recall (strict) | 18/43 | 37/43 | 12/37 | 31/37 |
| Must-not-flag violations | 2/52 | 0/52 | 3/40 | 4/40 |
| Medium/high findings per clean case | 0.00 | 0.00 | 0.13 | 0.00 |
| Findings per case | 3.6 | 4.7 | 2.9 | 4.2 |
| Mean / p95 time per case | 8 ms / 104 ms | 7.2 s / 18.9 s | 8 ms / 102 ms | 7.0 s / 23.2 s |

Recall by group on the test cases with the model: terminology 31/37, language 8/8, clarity 1/2, logic 2/2, prerequisite 1/1, redundancy 4/4. The groups other than terminology have few cases, so their numbers are rough.

## Answer-length texts

The main cases are short (median about 40 words). `benchmark/cases/long-dev/` and `benchmark/cases/long-test/` hold 8 answer-length texts each (120 to 240 words, with headings, lists and inline code); `long-test` is held out. Before and after the changes made for them: [results/2026-12-09-real-length](../benchmark/results/2026-12-09-real-length/README.md).

| Metric | Long dev, rules only | Long dev, with model | Long test, rules only | Long test, with model |
| --- | --- | --- | --- | --- |
| Verdict accuracy | 1.00 | 1.00 | 0.88 | 0.75 |
| … on `needs_revision` cases | 1.00 | 1.00 | 0.75 | 1.00 |
| … on `pass` cases | 1.00 | 1.00 | 1.00 | 0.50 |
| Audience pairs, both verdicts right | 1/1 | 1/1 | 0/1 | 1/1 |
| Issue recall, strict group | 0.21 | 0.93 | 0.50 | 0.90 |
| Issue recall, any group | 0.36 | 0.93 | 0.60 | 0.90 |
| Must-not-flag violations | 5/29 | 5/29 | 3/31 | 6/31 |
| Medium/high findings per clean case | 0.50 | 0.25 | 0.50 | 1.00 |
| Findings per case | 5.9 | 10.6 | 5.6 | 8.5 |
| Mean / p95 time per case | 19 ms / 95 ms | 18.3 s / 34.9 s | 20 ms / 112 ms | 15.7 s / 37.9 s |

On `long-test` with the model, two of the four clean texts fail, both for the same reason: the model rated everyday words in an explanation as terms this reader does not know ("income" and "work expenses" in the explanation of "tax return", "metal rod" in the explanation of "honing steel"), and an explanation that uses unknown terms is a high-severity finding. Without the model, every clean long text passes, but a novice's Docker text passes too: "container", "volume" and "bind mount" are common words.

## What goes wrong

On the test cases with the model:

- **Missed terms (6).** Terms that the model did not list and that are not rare enough for the rules: "one-way function", "code verifier", "transaction", "slope of the tangent line", the figurative phrase "won the race", and "complementary DNA sequence" (only "complementary" is reported, as a hard word). Common words with a special meaning in a field are the hardest case.
- **Must-not-flag violations (4).** None changed a verdict. Three are low-severity findings: an everyday-tech word rated as uncommon by word frequency ("browser"), "terminate" as a formal word where it is a technical term ("terminate TLS"), and "Central banks" as a low-confidence term. The fourth is a correct medium-severity finding on a short sentence with a reasoning gap that contains a word that must not be flagged ("unemployment"); the benchmark counts it because the sentence is short.

On the development cases the misses are similar: "three-way handshake", "cluster", "static keys", and legal phrases made of common words ("survives termination", "liability is capped").

Without the model, recall drops mostly for terminology: the rules recognize acronyms, unusual names and rare words, but not field terms made of common words ("loss function", "sequence number").

## implementation-gpt's examples

`benchmark/external/implementation-gpt/` holds the 26 examples of the implementation on the `implementation-gpt` branch, converted to this benchmark's format. They were used while adopting that implementation's ideas, so they are development material, not a held-out test.

| Metric | Rules only | With model |
| --- | --- | --- |
| Verdict accuracy | 0.69 | 0.89 |
| Issue recall, strict / any group | 0.48 / 0.71 | 0.86 / 0.91 |
| Must-not-flag violations | 0/15 | 0/15 |

The three wrong verdicts with the model are design choices or gaps: a definition in the next sentence counts as an explanation, one medium finding ("ascertain" for a B1 reader) does not fail a text, and a vague description of how something works ("by applying the correct procedure") is not detected. See [the comparison](../benchmark/results/2026-12-08-comparison/README.md) and [the results after adopting that implementation's ideas](../benchmark/results/2026-12-09-adopted-ideas/README.md).

## Model comprehension audit

In development runs, the extra model check for reasoning gaps and missing background (`TQG_MODEL_AUDIT=1`) raised the medium/high findings on clean texts from about 0.25 to 1.4 per text without improving recall. A stricter prompt removed the false alarms but then found almost none of the real gaps. It is therefore off by default.

## Reproducing

```bash
TQG_NO_MODEL=1 npm run benchmark -- --split test
```

```bash
TQG_MODEL_PATH=models/gemma-4-E2B-it-Q4_0.gguf npm run benchmark -- --split test
```

```bash
TQG_MODEL_PATH=models/gemma-4-E2B-it-Q4_0.gguf npm run benchmark -- --cases benchmark/cases/long-test
```

`npm run benchmark:direct -- --split test --verbose` runs the validator in-process and prints every finding with its category, confidence and source.

Results are deterministic for a given model file and machine type (greedy decoding with a fixed seed); timings vary with the CPU.
