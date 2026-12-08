# implementation-gpt examples

The 26 validation examples of `test/benchmark.mjs` on the `implementation-gpt` branch (commit `62336e2`), converted to the shared case format so that every implementation can be measured on them:

```bash
node dist/benchmark/run.js --adapter <adapter.mjs> --cases benchmark/external/implementation-gpt
```

`scripts/convert-implementation-gpt-cases.py` writes these files (`python3 scripts/convert-implementation-gpt-cases.py benchmark/external/implementation-gpt`). Conversion rules:

- Texts are unchanged. Profiles are mapped to the shared audience fields: `newcomer` → `none`, defaults `newcomer`/`B1`/`standard` written out, `topic` → `subject`, a matching `topicLevels` entry → `subjectLevel`. `unknownConcepts` is kept as an extra audience field; implementations without it ignore it.
- A case with expected rule kinds is a `needs_revision` case, one without is a `pass` case.
- The anchors (where each expected problem is) were added by hand: the term, acronym or word the original rule points at, or the whole sentence for sentence-level rules. `undefined-term`, `late-definition`, `definition-dependency` and `undefined-acronym` map to `terminology`; `difficult-vocabulary` to `language` (also accepting `clarity`), `long-sentence` to `language`, `dense-sentence` to `density`, `abstract-phrase`, `unclear-reference` and `semantic-abstraction` to `clarity`.
- `mustNotFlag` anchors are the terms that the original expects not to be reported (known, defined, expert-level, or inside code).

Two examples are marked "deliberately unhandled" in the original (`flurbex`, a word outside its glossary, and a vague mechanism); they show what rules alone cannot catch. The original metric (precision and recall of rule kinds per text) is replaced by the shared metrics; the annotation notes of each case keep the original rule kinds. The examples are short sentences built around the original implementation's glossary, so they favor it, just as the main cases favor the implementation written by their author.
