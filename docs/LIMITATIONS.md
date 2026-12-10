# Limitations

What this validator cannot do, or does only approximately. Read the results with these in mind.

## Scope

- **English only.** Other languages are recognized (the reliability drops to low), but not checked.
- **Comprehension, not correctness.** It does not check whether a text is true, complete or well structured as a document; only whether this reader can follow it.
- **Prose only.** Code blocks, inline code, URLs and HTML are skipped; their meaning is not checked.

## Estimates, not measurements

- A reader profile is a coarse description. Real readers with the same profile know different things. Findings say what a *typical* reader with this profile would probably struggle with; `confidence` says how sure the validator is. If the reader knows specific terms, list them in `knownConcepts`.
- Word familiarity comes from word frequency in large text collections, mapped to CEFR levels by thresholds. Frequency is a good but imperfect proxy: some frequent words are hard (abstract or figurative use), some rare words are easy (everyday objects, transparent compounds). An everyday-word list and rules for derived words, compounds and metric prefixes ("milliseconds") correct the worst cases. Words just below a level's threshold are still reported with low severity, also when they are common in the reader's field ("repository" or "abort" for a B2 reader).
- The verdict is a threshold on weighted findings (a likely high-severity problem, or about two medium-severity ones). Low-severity findings count by how dense they are: in a text of more than 100 words their weight shrinks in proportion, so many small hints spread over a long text do not fail it, while medium and high-severity problems count in full at any length. Treat the verdict as a hint and read the findings.

## Terms

- **Without the model**, terms are recognized only by form (acronyms, unusual capitalization, digits) and rarity. Field terms made of common words ("loss function", "sequence number", "survives termination") are mostly missed.
- **With the model**, these are found much better, but a 2B-parameter model still misses terms (about 15% of the expected terminology issues in the benchmark) and sometimes lists ordinary phrases. Borderline phrases made of everyday words are reported with low severity and confidence. When such a phrase is part of an explanation ("a honing steel, a long metal rod"), the explanation is reported as using jargon, with high severity: this failed two of the four clean answer-length texts in the held-out benchmark set.
- An explanation is recognized when it has a typical form (definition, apposition, parenthesis, "called X", acronym expansion, "X decides how ...") or, with the model, when the model points to explaining words that the validator can verify in the text. Unusual ways of explaining can be missed, and an explanation more than one sentence after the first use is reported as too late even if the reader could cope.
- Whether an explanation is *good* is only checked in one way: whether it uses other terms the reader does not know.
- Terms in `unknownConcepts` are matched literally, ignoring case and a plural -s. Other forms ("caching" for "cache", "vector-clock" for "vector clock") and synonyms are not matched.
- For advanced and expert readers, rare words used as nouns ("the quorum", "each node") are taken as terms of their field and not reported as hard words, even when their English level is low. A general hard noun ("the ramifications") is then not reported either; hard verbs and adjectives still are.
- With the model, a term of the field that the reader is expected to know (rated 3 or higher, below the reader's level) is not reported as a hard word either, but only for readers with B2 English or better: below B2, a reader may know the field in their own language without knowing its English words ("ambient temperature" for a baker with basic English).
- `otherKnowledge` is used only with the model. For each term that would need explaining, the model is asked whether the reader knows it from their other subjects, with the same meaning (one call per subject, at most 3 subjects). In tests it answered "known" rarely and mostly correctly ("compiler" and "variable" for a web developer reading about Rust, "pH" for a chemist reading about cooking), but it also calls some shared terms new ("garbage collector" for the web developer, "Maillard reaction" for the chemist); those are still reported. Without the model, `otherKnowledge` is only used in the guidelines.

## Text structure

- The check for a text that starts by referring to something it never names looks only at the first sentence: "This", "That", "These", "Those", "It" or "They" followed by a verb ("This enables ...", "It stores ..."). A reply to a question may start this way on purpose; ignore the finding then. Openings with a noun ("This change ...") or an impersonal "It" ("It is easy to ...", "It seems ...") are not reported, and neither is "It is ..." in general, because it is too often impersonal.

## Reasoning and background

- Missing reasoning steps are found only through simple signals: conclusions introduced with "so", "therefore", "this is why" and similar words that share no content with the sentences before them, and words like "obviously" or "simply". Gaps without such signals are missed.
- Missing background knowledge (not a single term, but an idea the text assumes) is detected only by the optional model audit, which is off by default because small models report many false alarms. The benchmark has few cases of these kinds, so the numbers for them are rough.

## Long texts and speed

- The model reads at most `TQG_MODEL_MAX_CHUNKS` parts of about 160 words each (default 8, so about 1,300 words), within `TQG_MODEL_TIME_BUDGET_SECONDS` (default 90). The rest is checked by rules only, and the reliability notes say so.
- With the model, a short text takes about 3 to 25 seconds on a 4-core CPU, and an answer-length text of 120 to 240 words about 8 to 40 seconds; model calls are processed one at a time, so parallel requests wait for each other. `otherKnowledge` adds one call (about 3 to 4 seconds) per subject. The model is loaded before the time budget starts, so a slow first load does not cut the first check short.

## Comparing a revision with its source

- `compare_texts` sees words, not meaning. It reports changed numbers, code and links, and changes of a fixed set of signal words (negations, "must", "should", "may", "if", "unless", "all", "some", "only" and similar). A changed meaning without such a change is missed ("A calls B" → "B calls A"), and a paraphrase that keeps the meaning in other words can be reported ("Never share it" → "Keep it secret" looks like a lost negation).
- Sentences are matched by shared content words. Heavy rewording can match a sentence with the wrong counterpart or with none: then a sentence is reported as missing, or a signal word as lost. When the missing word is in a neighbouring sentence, the finding gets low confidence.
- Unit conversions ("5 minutes" → "300 seconds") are reported as changes. Number words are recognized from "two" to "ninety-nine", with "hundred", "thousand", "million" or "billion" after a number; "one" is not counted, because it is usually a pronoun.
- Added numbers, code and links have medium severity, so one alone does not change the verdict: rewrites for a reader often add examples, but an added fact can also be invented.
- There is no benchmark for this tool yet; it is tested with hand-written pairs (`test/compare.test.ts`).

## The skill over MCP

- Only clients that support the MCP Skills extension get the skill from the server. Other clients need the copy described in the README.
- The skill is guidance for the AI that writes the text. Whether a client loads it, and whether the AI follows it, is up to them; the validator checks the result either way.
- The SDK marks the way an extension is attached to a server as experimental, so a later SDK version may need a change in `src/server.ts`.

## Benchmark

- The 40 main benchmark cases and the 16 long cases were written by the same author as the validator, and the development halves were used for tuning. The held-out test results are more honest but still likely optimistic. The annotations mark only clear-cut problems.
- The long sets have 8 cases each, so one case moves their verdict accuracy by 0.125.
- Groups other than terminology have few cases, so their recall numbers are rough.
- Gaps found by comparing with another implementation are listed in [the comparison](../benchmark/results/2026-12-08-comparison/README.md#what-each-could-take-from-the-other). Most of them were then fixed ([results](../benchmark/results/2026-12-09-adopted-ideas/README.md)); that implementation's examples were used while fixing them, so the results on those examples are not held-out results.

## Security

- The submitted text is treated as untrusted, and model answers are checked against it, but a model can in principle be influenced by text it reads. The impact is limited to the findings of that one call: the tools cannot read files, run commands or reach the network.
- Prebuilt llama.cpp binaries come from the `@node-llama-cpp/*` npm packages pinned in `package-lock.json`; their integrity depends on the npm registry and the package author.
