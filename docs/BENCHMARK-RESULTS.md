# Benchmark results

Results of this repository's validator (version 0.1.0) on the benchmark cases in `benchmark/cases/`, measured on a 4-core CPU without GPU. Model: `gemma-4-E2B-it-Q4_0.gguf` (see the README). The model's comprehension audit (`TQG_MODEL_AUDIT`) was off, as by default.

The development cases were used to tune the rules and thresholds; the test cases were not looked at while tuning, so the test columns are the fairer estimate. All cases were written by the author of the validator, which favors it; an independently written case set will give lower numbers.

| Metric | Dev, rules only | Dev, with model | Test, rules only | Test, with model |
| --- | --- | --- | --- | --- |
| Verdict accuracy | 0.95 | 1.00 | 0.80 | 1.00 |
| … on `needs_revision` cases | 0.92 | 1.00 | 0.67 | 1.00 |
| … on `pass` cases | 1.00 | 1.00 | 1.00 | 1.00 |
| Audience pairs, both verdicts right | 2/2 | 2/2 | 2/2 | 2/2 |
| Issue recall, strict group | 0.58 | 0.88 | 0.48 | 0.85 |
| Issue recall, any group | 0.70 | 0.92 | 0.56 | 0.91 |
| Terminology recall (strict) | 18/43 | 37/43 | 12/37 | 31/37 |
| Must-not-flag violations | 2/52 | 0/52 | 4/40 | 5/40 |
| Medium/high findings per clean case | 0.13 | 0.13 | 0.13 | 0.13 |
| Findings per case | 3.6 | 4.7 | 2.9 | 4.3 |
| Mean / p95 time per case | 4 ms / 58 ms | 6.6 s / 22.8 s | 6 ms / 85 ms | 6.9 s / 20.8 s |

Recall by group on the test cases with the model: terminology 31/37, language 7/8, clarity 1/2, logic 2/2, prerequisite 1/1, redundancy 4/4. The groups other than terminology have few cases, so their numbers are rough.

## What goes wrong

On the test cases with the model:

- **Missed terms (6).** Terms that the model did not list and that are not rare enough for the rules: "one-way function", "code verifier", "transaction", "slope of the tangent line", and the figurative phrase "won the race". Common words with a special meaning in a field are the hardest case.
- **Must-not-flag violations (5).** None changed a verdict. Four are low-severity findings: everyday-tech words rated as uncommon by word frequency ("browser"), a borderline field term for an expert ("concurrency"), "terminate" as a formal word where it is a technical term ("terminate TLS"), and "Central banks" as a low-confidence term. The fifth is a correct medium-severity finding on a short sentence with a reasoning gap that contains a word that must not be flagged ("unemployment"); the benchmark counts it because the sentence is short.

On the development cases the misses are similar: "three-way handshake", "cluster", "static keys", and legal phrases made of common words ("survives termination", "liability is capped").

Without the model, recall drops mostly for terminology: the rules recognize acronyms, unusual names and rare words, but not field terms made of common words ("loss function", "sequence number").

## Model comprehension audit

In development runs, the extra model check for reasoning gaps and missing background (`TQG_MODEL_AUDIT=1`) raised the medium/high findings on clean texts from about 0.25 to 1.4 per text without improving recall. A stricter prompt removed the false alarms but then found almost none of the real gaps. It is therefore off by default.

## Reproducing

```bash
TQG_NO_MODEL=1 npm run benchmark -- --split test
```

```bash
TQG_MODEL_PATH=models/gemma-4-E2B-it-Q4_0.gguf npm run benchmark -- --split test
```

`npm run benchmark:direct -- --split test --verbose` runs the validator in-process and prints every finding with its category, confidence and source.

Results are deterministic for a given model file and machine type (greedy decoding with a fixed seed); timings vary with the CPU.
