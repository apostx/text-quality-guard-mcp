# Answer-length texts (2026-12-09)

The main benchmark cases are short (median about 40 words), but the answers this validator is meant to check are usually several times longer, with headings, lists and inline code. This snapshot adds two sets of answer-length cases and measures the changes made for them. "Before" is commit `4018348` (the code measured in the [adopted-ideas snapshot](../2026-12-09-adopted-ideas/README.md), with the long cases added), "after" is commit `635fc0e`. Runner, model file and machine type are the same as in the earlier snapshots.

**In short.** On answer-length texts, the old version failed most texts that are fine for their reader, because small findings added up with length. On the development set (`long-dev`) it failed all four clean texts, with and without the model; now it passes them and still fails the four texts that need revision. On the held-out set (`long-test`), rules-only verdicts went from 0.63 to 0.88, and every clean text now passes. With the model, the held-out verdicts did not change (0.75): the two clean texts it fails, it fails for reasons the development set did not show ([below](#what-still-goes-wrong)). On the short main cases and on implementation-gpt's examples, verdicts and recall are the same as before, with fewer medium or high-severity findings on clean texts.

## The long cases

| Set | Cases | Words | Texts |
| --- | --- | --- | --- |
| `long-dev` | 4 pass, 4 needs revision | 142 to 238 | React effects (expert and novice), Rust ownership for a web developer, a Postgres expression index, refinancing a mortgage, sleep tips (A2 English), renewing a lease, caching in CI |
| `long-test` (held out) | 4 pass, 4 needs revision | 122 to 180 | Docker volumes (intermediate and novice), OAuth with PKCE for a web developer, interactive rebase (expert), blood pressure for a patient (B1 English), a tax refund, climate feedback, sharpening a knife (B1 English) |

Both sets were written before the changes. Only `long-dev` was used to find and fix problems; of `long-test`, only the summary of the first baseline run was seen before this final run.

After that baseline run, eight anchors were shortened to the term itself, one in `long-dev` and seven in `long-test` ("held in escrow" to "escrow", "sodium intake" to "sodium", "ACE inhibitor" to "ACE"): a finding must cover half of an anchor, and a finding on the term itself should count. The "before" columns were measured again with the shortened anchors.

## What changed

| Problem on the long development texts | Change |
| --- | --- |
| Many small findings failed a clean text: 6 to 8 low-severity hints on 200 words added up to the threshold of two medium problems. | Low-severity findings count by how dense they are: in a text of more than 100 words their weight shrinks in proportion. Medium and high-severity findings count in full. |
| A sentence of 24 words was a medium problem for a B2 reader (limit about 22). | Sentence length is graded: over the limit is low severity, 25% over is medium, 50% over is high. |
| Commas inside a parenthesis ("Subscriptions (WebSocket, listeners, intervals) need ...") counted as more clauses. | A parenthesis counts as one clause, however many items it lists. |
| "... ignored `node_modules`. `npm ci` then ..." was read as one long sentence. | A sentence that starts with inline code is split from the one before. |
| "Aborting the request means that ..." was taken for a definition, so an expert was told the explanation is unnecessary. | An action with its object ("Aborting the request") or a comparison ("More memory") before "means" is a cause, not a term. |
| "sequential" (in "sequential scan") and "npm" were hard English words for a database or software developer with B2 English. | With the model, a term of the field that the reader is expected to know is not reported as a hard word, for readers with B2 English or better. Below B2 it still is: a reader may know the field in their own language but not its English words. |
| "milliseconds" was a hard word. | A metric prefix on a common word is not a hard word. |
| `otherKnowledge` was ignored: a web developer reading about Rust was told to look up "compiler". | With the model, the terms that would need explaining are checked against the reader's other subjects (one more call per subject). The reliability notes list the terms taken as known. |
| After a cold start, loading the model counted against the 90-second budget, and the first check lost terms. | The model is loaded before the budget starts. |

## Results

Metrics as in the [2026-12-08 snapshot](../2026-12-08-comparison/README.md#results).

### Long cases, held-out set (`long-test`, 8 cases)

| Metric | Rules only, before | Rules only, after | With model, before | With model, after |
| --- | --- | --- | --- | --- |
| Verdict accuracy | 0.63 | 0.88 | 0.75 | 0.75 |
| … on needs_revision cases | 0.75 | 0.75 | 1.00 | 1.00 |
| … on pass cases | 0.50 | 1.00 | 0.50 | 0.50 |
| Issue recall, right group | 0.50 | 0.50 | 0.90 | 0.90 |
| Issue recall, any group | 0.60 | 0.60 | 0.90 | 0.90 |
| Must-not-flag violations | 3/31 | 3/31 | 6/31 | 6/31 |
| Medium/high findings per pass case | 1.50 | 0.50 | 2.00 | 1.00 |
| Findings per case | 5.63 | 5.63 | 8.50 | 8.50 |
| Mean / p95 time per case | 20 ms / 109 ms | 20 ms / 112 ms | 14.2 s / 31.1 s | 15.7 s / 37.9 s |
| Errors | 0 | 0 | 0 | 0 |
| Found: language | 1/1 | 1/1 | 1/1 | 1/1 |
| Found: terminology | 9/19 | 9/19 | 17/19 | 17/19 |

### Long cases, development set (`long-dev`, 8 cases)

| Metric | Rules only, before | Rules only, after | With model, before | With model, after |
| --- | --- | --- | --- | --- |
| Verdict accuracy | 0.50 | 1.00 | 0.50 | 1.00 |
| … on needs_revision cases | 1.00 | 1.00 | 1.00 | 1.00 |
| … on pass cases | 0.00 | 1.00 | 0.00 | 1.00 |
| Issue recall, right group | 0.21 | 0.21 | 0.93 | 0.93 |
| Issue recall, any group | 0.36 | 0.36 | 0.93 | 0.93 |
| Must-not-flag violations | 5/29 | 5/29 | 7/29 | 5/29 |
| Medium/high findings per pass case | 2.75 | 0.50 | 2.50 | 0.25 |
| Findings per case | 6.25 | 5.88 | 11.75 | 10.63 |
| Mean / p95 time per case | 16 ms / 90 ms | 19 ms / 95 ms | 18.2 s / 32.2 s | 18.3 s / 34.9 s |
| Errors | 0 | 0 | 0 | 0 |
| Found: terminology | 3/14 | 3/14 | 13/14 | 13/14 |

### Main cases, test split (20 cases, held out)

"Before" for the main cases and implementation-gpt's examples is the [adopted-ideas snapshot](../2026-12-09-adopted-ideas/README.md), which measured the same code.

| Metric | Rules only, before | Rules only, after | With model, before | With model, after |
| --- | --- | --- | --- | --- |
| Verdict accuracy | 0.80 | 0.80 | 1.00 | 1.00 |
| … on needs_revision cases | 0.67 | 0.67 | 1.00 | 1.00 |
| … on pass cases | 1.00 | 1.00 | 1.00 | 1.00 |
| Issue recall, right group | 0.50 | 0.50 | 0.87 | 0.87 |
| Issue recall, any group | 0.56 | 0.56 | 0.91 | 0.91 |
| Must-not-flag violations | 3/40 | 3/40 | 4/40 | 4/40 |
| Medium/high findings per pass case | 0.13 | 0.13 | 0.13 | 0.00 |
| Findings per case | 2.85 | 2.85 | 4.20 | 4.15 |
| Mean / p95 time per case | 8 ms / 91 ms | 8 ms / 102 ms | 6.7 s / 22.8 s | 7.0 s / 23.2 s |
| Errors | 0 | 0 | 0 | 0 |
| Found: clarity | 1/2 | 1/2 | 1/2 | 1/2 |
| Found: language | 8/8 | 8/8 | 8/8 | 8/8 |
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
| Issue recall, right group | 0.59 | 0.59 | 0.89 | 0.89 |
| Issue recall, any group | 0.70 | 0.70 | 0.92 | 0.92 |
| Must-not-flag violations | 2/52 | 2/52 | 0/52 | 0/52 |
| Medium/high findings per pass case | 0.13 | 0.00 | 0.13 | 0.00 |
| Findings per case | 3.60 | 3.60 | 4.65 | 4.65 |
| Mean / p95 time per case | 8 ms / 111 ms | 8 ms / 104 ms | 7.3 s / 16.7 s | 7.2 s / 18.9 s |
| Errors | 0 | 0 | 0 | 0 |
| Found: density | 1/1 | 1/1 | 1/1 | 1/1 |
| Found: language | 12/12 | 12/12 | 12/12 | 12/12 |
| Found: logic | 2/2 | 2/2 | 2/2 | 2/2 |
| Found: prerequisite | 0/1 | 0/1 | 0/1 | 0/1 |
| Found: redundancy | 5/5 | 5/5 | 5/5 | 5/5 |
| Found: terminology | 18/43 | 18/43 | 37/43 | 37/43 |

### implementation-gpt's own examples (26 cases, converted)

| Metric | Rules only, before | Rules only, after | With model, before | With model, after |
| --- | --- | --- | --- | --- |
| Verdict accuracy | 0.69 | 0.69 | 0.89 | 0.89 |
| … on needs_revision cases | 0.47 | 0.47 | 0.80 | 0.80 |
| … on pass cases | 1.00 | 1.00 | 1.00 | 1.00 |
| Issue recall, right group | 0.48 | 0.48 | 0.86 | 0.86 |
| Issue recall, any group | 0.71 | 0.71 | 0.91 | 0.91 |
| Must-not-flag violations | 0/15 | 0/15 | 0/15 | 0/15 |
| Medium/high findings per pass case | 0.00 | 0.00 | 0.00 | 0.00 |
| Findings per case | 0.92 | 0.92 | 1.15 | 1.15 |
| Mean / p95 time per case | 6 ms / 5 ms | 5 ms / 6 ms | 2.9 s / 5.7 s | 3.0 s / 6.0 s |
| Errors | 0 | 0 | 0 | 0 |
| Found: clarity | 2/3 | 2/3 | 2/3 | 2/3 |
| Found: density | 0/1 | 0/1 | 1/1 | 1/1 |
| Found: language | 3/3 | 3/3 | 3/3 | 3/3 |
| Found: terminology | 5/14 | 5/14 | 12/14 | 12/14 |

## What still goes wrong

On `long-test` with the model, two clean texts fail, each on one high-severity finding:

- **"tax return"**, for a reader who knows nothing about personal finance. The text explains it in the next sentence ("This is a form where you list all your income and the costs you are allowed to subtract, for example some work expenses or donations"), and the explanation is found. But the model rated "income" and "work expenses" as terms this reader does not know, so the explanation is reported as using jargon (`jargon_in_explanation`, high severity).
- **"honing steel"**, for a B1 reader. The text explains it with an apposition ("a honing steel, a long metal rod,"), but the model rated "metal rod" as such a term, with the same result.

Both come from the same weakness: the small model sometimes rates everyday words as terms of the field, and an explanation that contains one is then reported with high severity.

Must-not-flag violations that did not change a verdict: "code verifier" and "code challenge" in "a random string, the code verifier," (the explanation comes before the term, a form the rules do not know); "greenhouse gas" for a reader with no knowledge of climate science, which the text uses as common knowledge. Missed: "volume" for a Docker novice, and "optical thickness".

On `long-dev`: the model does not list "component" for a React novice; low-severity hints remain on words just below the B2 frequency threshold ("abort", "compute", "repository"), and on "planner" and "expression index" as low-confidence terms for an intermediate reader.

Without the model, terms made of common words are still missed ("container", "volume" and "bind mount" for a Docker novice), as on the short cases.

## How it was measured

- A 4-core cloud VM, CPU only, one case at a time, each server run over MCP stdio through `benchmark/adapters/text-quality-guard.mjs`, with the Gemma 4 E2B Q4_0 model file. Times include the MCP round trip and, for the first case of each run, loading the model.
- Code: commit `635fc0e` on branch `claude/real-length-quality`; "before" ran from a build of commit `4018348` with `TQG_SERVER_DIR`.
- With 8 cases per long set, one case moves the verdict accuracy by 0.125; with 20 to 26 cases per main set, a difference of one or two cases is noise.

Reproduce (`npm ci && npm run build`):

```bash
TQG_MODEL_PATH=models/gemma-4-E2B-it-Q4_0.gguf node dist/benchmark/run.js --adapter benchmark/adapters/text-quality-guard.mjs --cases benchmark/cases/long-test
```

`TQG_NO_MODEL=1` runs without the model; `--split test` and `--cases benchmark/external/implementation-gpt` run the other sets. The JSON reports of every run are in this folder; the `before-` files are the runs of commit `4018348`.
