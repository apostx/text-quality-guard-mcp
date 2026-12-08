# Limitations

What this validator cannot do, or does only approximately. Read the results with these in mind.

## Scope

- **English only.** Other languages are recognized (the reliability drops to low), but not checked.
- **Comprehension, not correctness.** It does not check whether a text is true, complete or well structured as a document; only whether this reader can follow it.
- **Prose only.** Code blocks, inline code, URLs and HTML are skipped; their meaning is not checked.

## Estimates, not measurements

- A reader profile is a coarse description. Real readers with the same profile know different things. Findings say what a *typical* reader with this profile would probably struggle with; `confidence` says how sure the validator is. If the reader knows specific terms, list them in `knownConcepts`.
- Word familiarity comes from word frequency in large text collections, mapped to CEFR levels by thresholds. Frequency is a good but imperfect proxy: some frequent words are hard (abstract or figurative use), some rare words are easy (everyday objects, transparent compounds). An everyday-word list and rules for derived words and compounds correct the worst cases.
- The verdict is a threshold on weighted findings (a likely high-severity problem, or about two medium-severity ones). Treat it as a hint and read the findings.

## Terms

- **Without the model**, terms are recognized only by form (acronyms, unusual capitalization, digits) and rarity. Field terms made of common words ("loss function", "sequence number", "survives termination") are mostly missed.
- **With the model**, these are found much better, but a 2B-parameter model still misses terms (about 15% of the expected terminology issues in the benchmark) and sometimes lists ordinary phrases. Borderline phrases made of everyday words are reported with low severity and confidence.
- An explanation is recognized when it has a typical form (definition, apposition, parenthesis, "called X", acronym expansion, "X decides how ...") or, with the model, when the model points to explaining words that the validator can verify in the text. Unusual ways of explaining can be missed, and an explanation more than one sentence after the first use is reported as too late even if the reader could cope.
- Whether an explanation is *good* is only checked in one way: whether it uses other terms the reader does not know.

## Reasoning and background

- Missing reasoning steps are found only through simple signals: conclusions introduced with "so", "therefore", "this is why" and similar words that share no content with the sentences before them, and words like "obviously" or "simply". Gaps without such signals are missed.
- Missing background knowledge (not a single term, but an idea the text assumes) is detected only by the optional model audit, which is off by default because small models report many false alarms. The benchmark has few cases of these kinds, so the numbers for them are rough.

## Long texts and speed

- The model reads at most `TQG_MODEL_MAX_CHUNKS` parts of about 160 words each (default 8, so about 1,300 words), within `TQG_MODEL_TIME_BUDGET_SECONDS` (default 90). The rest is checked by rules only, and the reliability notes say so.
- With the model, a short text takes about 3 to 25 seconds on a 4-core CPU; model calls are processed one at a time, so parallel requests wait for each other.

## Benchmark

- The 40 benchmark cases were written by the same author as the validator, and the development half was used for tuning. The held-out test results are more honest but still likely optimistic. The annotations mark only clear-cut problems.
- Groups other than terminology have few cases, so their recall numbers are rough.
- Gaps found by comparing with another implementation (no `unknownConcepts`, no check for a text that starts with "This …", inflected forms missing from the plain-language list, and others) are listed in [the comparison](../benchmark/results/2026-12-08-comparison/README.md#what-each-could-take-from-the-other).

## Security

- The submitted text is treated as untrusted, and model answers are checked against it, but a model can in principle be influenced by text it reads. The impact is limited to the findings of that one call: the tools cannot read files, run commands or reach the network.
- Prebuilt llama.cpp binaries come from the `@node-llama-cpp/*` npm packages pinned in `package-lock.json`; their integrity depends on the npm registry and the package author.
