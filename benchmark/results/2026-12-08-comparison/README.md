# Comparison: text-quality-guard and implementation-gpt (2026-12-08)

Two implementations of the same [requirements](../../../REQUIREMENTS.md), measured with this benchmark: the same runner, metrics and cases for both, each server run unchanged over MCP stdio through its adapter.

**In short.** On the main cases, text-quality-guard with its model decides every verdict right and finds 85–88% of the annotated problems; implementation-gpt finds 13–18%, mostly because it only knows the terms on its list, and with its semantic review on it fails most clean texts. On implementation-gpt's own examples it is the other way round: implementation-gpt without a model reaches 0.92 verdict accuracy and 0.91 recall, text-quality-guard with its model 0.69 and 0.67, mainly because of features it lacks (`unknownConcepts`, a check for texts that start with "This …") and its more lenient verdict. implementation-gpt is far smaller, has no dependencies and needs no model; text-quality-guard needs a 2.8 GB model file and about 6 seconds per text for its best results.

| | text-quality-guard | implementation-gpt |
| --- | --- | --- |
| Branch, commit | `claude/kind-babbage-umx9b7` @ `124962a` | `implementation-gpt` @ `62336e2` |
| Code | TypeScript, ~3,700 lines (146 KB) and a 1.2 MB word-frequency list; 3 runtime dependencies (MCP SDK, zod, node-llama-cpp) | JavaScript, ~490 lines (38 KB); no dependencies, its own subset of the MCP protocol |
| Finding unknown terms | Word-frequency list (~90,000 words), term and acronym patterns, explanation patterns; the local model rates terms and finds explanations, rules verify its answers | Fixed list of 93 terms (software, logistics, finance, statistics, biology, ML), 42 hard words, acronym and definition patterns |
| Local model | In the server process (node-llama-cpp, GGUF file); used whenever a model file is configured | Optional; a separately installed Ollama on 127.0.0.1:11434, requested per call (`semantic: true`); the model writes free-form findings, the server keeps those whose quote occurs exactly once in the text |
| Verdict | Each finding has a severity and a confidence; `needs_revision` on a confident high-severity finding or a weighted score ≥ 3 | `review` on any finding |
| Other checks | Sentence length and structure, plain-language alternatives, density, over-explanation and repetition for the reader, logic signals | Sentence and paragraph length, 7 buzzword patterns, a text that starts with "This/It/They …", comparing a revision with its source (`compare_texts`) |
| Reader profile | Subject and level, language level, detail level, known concepts, levels in other subjects | The same, plus `unknownConcepts` |
| Tests | 43 (unit, MCP, security) | 26 examples, protocol and transport tests |

## Results

Verdict accuracy: share of cases where `needs_revision` / `pass` was decided right. Issue recall: share of the annotated problems found at the right place (right group: also with the right kind of problem). Must-not-flag: passages that must not be reported (known, explained or expert-level terms), reported anyway at any severity. Most of text-quality-guard's must-not-flag violations are low-severity findings that do not affect its verdict; a correct finding on a short sentence also counts when the sentence contains such a passage. implementation-gpt findings have no severity; the adapter counts each as medium. "model" / "semantic" means the same Gemma 4 E2B Q4_0 model file for both.

### Main cases, test split (20 cases, held out)

| Metric | text-quality-guard, rules only | text-quality-guard, with model | implementation-gpt, rules only | implementation-gpt, semantic review |
| --- | --- | --- | --- | --- |
| Verdict accuracy | 0.80 | 1.00 | 0.65 | 0.75 |
| … on needs_revision cases | 0.67 | 1.00 | 0.50 | 1.00 |
| … on pass cases | 1.00 | 1.00 | 0.88 | 0.38 |
| Issue recall, right group | 0.48 | 0.85 | 0.13 | 0.18 |
| Issue recall, any group | 0.56 | 0.91 | 0.15 | 0.30 |
| Must-not-flag violations | 4/40 | 5/40 | 1/40 | 2/40 |
| Medium/high findings per pass case | 0.13 | 0.13 | 0.13 | 0.75 |
| Findings per case | 2.90 | 4.25 | 0.90 | 1.75 |
| Mean / p95 time per case | 5 ms / 70 ms | 6.0 s / 20.0 s | 2 ms / 13 ms | 4.6 s / 7.1 s |
| Errors | 0 | 0 | 0 | 0 |
| Found: clarity | 1/2 | 1/2 | 0/2 | 1/2 |
| Found: language | 7/8 | 7/8 | 2/8 | 2/8 |
| Found: logic | 2/2 | 2/2 | 0/2 | 1/2 |
| Found: prerequisite | 0/1 | 1/1 | 0/1 | 1/1 |
| Found: redundancy | 4/4 | 4/4 | 0/4 | 0/4 |
| Found: terminology | 12/37 | 31/37 | 5/37 | 5/37 |

### Main cases, dev split (20 cases)

| Metric | text-quality-guard, rules only | text-quality-guard, with model | implementation-gpt, rules only | implementation-gpt, semantic review |
| --- | --- | --- | --- | --- |
| Verdict accuracy | 0.95 | 1.00 | 0.65 | 0.65 |
| … on needs_revision cases | 0.92 | 1.00 | 0.50 | 1.00 |
| … on pass cases | 1.00 | 1.00 | 0.88 | 0.13 |
| Issue recall, right group | 0.58 | 0.88 | 0.16 | 0.17 |
| Issue recall, any group | 0.70 | 0.92 | 0.16 | 0.27 |
| Must-not-flag violations | 2/52 | 0/52 | 2/52 | 4/52 |
| Medium/high findings per pass case | 0.13 | 0.13 | 0.25 | 1.13 |
| Findings per case | 3.60 | 4.65 | 1.00 | 1.95 |
| Mean / p95 time per case | 7 ms / 97 ms | 6.3 s / 16.0 s | 2 ms / 8 ms | 4.9 s / 6.0 s |
| Errors | 0 | 0 | 0 | 0 |
| Found: density | 1/1 | 1/1 | 0/1 | 0/1 |
| Found: language | 11/12 | 11/12 | 4/12 | 4/12 |
| Found: logic | 2/2 | 2/2 | 0/2 | 0/2 |
| Found: prerequisite | 0/1 | 0/1 | 0/1 | 1/1 |
| Found: redundancy | 5/5 | 5/5 | 0/5 | 0/5 |
| Found: terminology | 18/43 | 37/43 | 6/43 | 6/43 |

### implementation-gpt's own examples (26 cases, converted)

| Metric | text-quality-guard, rules only | text-quality-guard, with model | implementation-gpt, rules only | implementation-gpt, semantic review |
| --- | --- | --- | --- | --- |
| Verdict accuracy | 0.54 | 0.69 | 0.92 | 0.77 |
| … on needs_revision cases | 0.20 | 0.47 | 0.87 | 0.87 |
| … on pass cases | 1.00 | 1.00 | 1.00 | 0.64 |
| Issue recall, right group | 0.29 | 0.67 | 0.91 | 0.91 |
| Issue recall, any group | 0.57 | 0.76 | 0.91 | 0.91 |
| Must-not-flag violations | 3/15 | 3/15 | 0/15 | 3/15 |
| Medium/high findings per pass case | 0.09 | 0.09 | 0.00 | 0.36 |
| Findings per case | 0.96 | 1.23 | 0.81 | 1.11 |
| Mean / p95 time per case | 4 ms / 5 ms | 2.6 s / 5.9 s | 2 ms / 9 ms | 2.5 s / 5.1 s |
| Errors | 0 | 0 | 0 | 0 |
| Found: clarity | 1/3 | 1/3 | 2/3 | 2/3 |
| Found: density | 0/1 | 1/1 | 1/1 | 1/1 |
| Found: language | 2/3 | 2/3 | 3/3 | 3/3 |
| Found: terminology | 3/14 | 10/14 | 13/14 | 13/14 |

## Why the results differ

1. **Terms outside a list.** The main cases are written around real subjects (medicine, law, Kubernetes, statistics, cooking …). implementation-gpt only knows the 93 terms in its list, so without its model it finds 11 of the 80 terminology problems in the main cases; text-quality-guard finds 30 with rules only and 68 with its model. On its own examples, which are built around its list, implementation-gpt finds 19 of 21 problems.
2. **What one finding means.** implementation-gpt reports `review` whenever there is a finding. That keeps it strict on its short examples, but every false finding also fails a clean text: without the model, 2 of the 16 clean main cases fail on findings about terms the text explains (in forms its patterns do not recognize, such as "API" and "MFA"); with its semantic review on, 12 of the 16 fail (pass accuracy 0.13 on dev, 0.38 on test). text-quality-guard weighs findings, so clean texts pass (1.00 everywhere); the cost is that a single medium finding, such as one hard word ("ascertain") for a B1 reader, does not fail a text, which some of implementation-gpt's examples expect.
3. **How the model is used.** text-quality-guard asks the model narrow questions (how well does this reader know the term; where is it explained) and checks the answers against the text and the reader profile: recall rises by 0.30–0.37, and clean texts get no more medium/high findings than without the model. implementation-gpt lets the model write free findings and only checks that the quote exists: with this small model it raised recall on the main cases by 0.01–0.05 and on its own examples by 0, but its findings on clean texts were about passages that were fine for the reader (the sentence with "socket" for an expert, a git command in inline code for an intermediate user, the plain explanation of "load balancer", "Idempotency and quorum" for an expert). text-quality-guard saw the same with its own free-form check (`TQG_MODEL_AUDIT`), which is why that check is off by default.
4. **Saying too much.** Only text-quality-guard checks over-explanation for the reader and repetition (9 of 9 found; implementation-gpt 0 of 9).
5. **Its own blind spots.** On implementation-gpt's examples text-quality-guard misses: `unknownConcepts` (not supported), a definition in the very next sentence (accepted by design: "The cache speeds up reads. A cache is …"), a text that starts with "This …", a vague mechanism ("applying the correct procedure"), and "facilitates" (its plain-language list matches only "facilitate"). It also reports "quorum" and "replication" as hard words for an expert reader with B1 English (low severity; the verdict stays right).

## What each could take from the other

For text-quality-guard:

- `unknownConcepts` in the reader profile (terms that always need an explanation).
- A check for a text that starts by referring to something it does not contain ("This …", "It …").
- A tool that compares a revision with its source (lost numbers, changed "must"/"may"/"not").
- Plain-language alternatives for inflected forms ("facilitates", "utilized").
- No hard-word findings for the reader's own subject terms when the reader is an expert.
- Keep the rule finding when the model returns a longer phrase around an acronym ("Use the XYZ" replaced the high-severity "XYZ" finding).
- The writing guidelines also as an Agent Skill (`SKILL.md`).

For implementation-gpt:

- A general vocabulary (word frequencies) and term patterns, so terms outside the list are found.
- Severity, or a threshold for the verdict, so one weak finding does not fail a clean text.
- Check model findings against the text and the profile before reporting them (known, explained or basic terms), or ask the model narrower questions.
- Checks for over-explanation and repetition.
- The model inside the server, if no separate Ollama installation is wanted.

## How it was measured

- A 4-core cloud VM, CPU only, one case at a time. Times include the MCP round trip.
- implementation-gpt: commit `62336e2`, unchanged. No Ollama was available here, so its semantic review was served by `tools/ollama-compatible-server.ts` from the text-quality-guard branch: the same `/api/chat` request and response fields it uses, the same model file through node-llama-cpp, its JSON schema enforced as a grammar, temperature 0. Ollama itself may behave differently, and implementation-gpt sends `keep_alive: 0`, so Ollama would load the model again for every call; its times here are therefore lower than with Ollama. Its README leaves the model choice to the user; a larger model may give better semantic findings. The endpoint is started in a text-quality-guard checkout with `node dist/tools/ollama-compatible-server.js --model models/gemma-4-E2B-it-Q4_0.gguf`.
- implementation-gpt reported its semantic review as completed in all 66 calls (every model finding quoted the text exactly); the model added 36 findings on the 40 main cases and 8 on the 26 examples.
- implementation-gpt's examples were converted as described in [their README](../../external/implementation-gpt/README.md); profiles map `newcomer` to `none`.
- Both case sets favor their author: the main cases were written together with text-quality-guard (it was tuned on dev; test was held out), the converted examples together with implementation-gpt. Read both. With 20–26 cases per set, a difference of one or two cases is noise.

Reproduce from a benchmark checkout (`npm ci && npm run build`):

```bash
TQG_SERVER_DIR=/path/to/text-quality-guard TQG_MODEL_PATH=models/gemma-4-E2B-it-Q4_0.gguf node dist/benchmark/run.js --adapter benchmark/adapters/text-quality-guard.mjs --split test
```

```bash
GPT_SERVER_DIR=/path/to/implementation-gpt node dist/benchmark/run.js --adapter benchmark/adapters/implementation-gpt.mjs --split test
```

`TQG_NO_MODEL=1` runs text-quality-guard without its model; `GPT_LOCAL_MODEL=<tag>` turns on implementation-gpt's semantic review; `--cases benchmark/external/implementation-gpt` runs the other case set. The JSON reports of every run are in this folder.
