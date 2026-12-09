---
name: text-quality-guard
description: Write and check explanations, documentation, analyses and answers so that a specific reader can understand them, and check that a rewrite kept the facts of the original. Use when writing for a described reader (subject knowledge, English level, wanted detail), when simplifying or rewriting a text for someone, or when asked whether a text is understandable. Uses the text-quality-guard MCP tools (get_writing_guidelines, validate_text, compare_texts) when they are available, and works without them.
---

# Writing for a reader

A text is good for a reader when they can follow it without looking anything up. Experts writing for non-experts (and AI models writing for anyone) leave terms unexplained, explain terms with other terms, skip reasoning steps and write longer sentences than the reader can handle. This skill prevents that, and checks the result.

## 1. Describe the reader

Settle the reader profile before writing. Three levels are independent of each other:

| Field | Values | Meaning |
| --- | --- | --- |
| `subjectLevel` | `none`, `beginner`, `intermediate`, `advanced`, `expert` | Knowledge of this text's subject |
| `languageLevel` | `A1` … `C2` (CEFR) | English level |
| `detailLevel` | `brief`, `standard`, `detailed` | How much detail the reader wants |

Optional: `subject` (for example "computer networking"), `knownConcepts` (terms the reader already knows), `unknownConcepts` (terms the reader does not know, whatever their level), `otherKnowledge` (other subjects the reader knows, with a level).

Use the profile the user gave (for example in `CLAUDE.md`). If there is none and the reader matters, ask; otherwise assume `beginner`, `B2`, `standard` and say so. An expert in one field is often a beginner in another: set `subjectLevel` for the subject of this text.

## 2. Get the guidelines

With the text-quality-guard MCP server: call `get_writing_guidelines` with the `audience` and follow what it returns. Without it: follow [the rules below](#rules-without-the-server).

## 3. Write, then check

1. Write the text.
2. With the server: call `validate_text` with the text and the same `audience`.
3. Fix every high-severity finding. Fix medium ones unless you have a reason not to. Low ones are hints.
4. Check again after a substantial revision.
5. Tell the user about findings you decided to ignore, and why.

Fix the problem a finding describes, not its symptom: do not replace a term with a vaguer word only to silence a finding. The verdict is advice; the findings say what to change.

## 4. When you rewrite an existing text

Simplifying a text can change what it says. After rewriting, call `compare_texts` with the original as `source` and your rewrite as `revision`. It reports numbers, units and limits ("at least 12"), code and links that were lost, added or changed; negations that were lost or added; requirements that became weaker or stronger ("must" to "should", "must not" to "do not have to"); lost conditions ("if", "unless"); changed scope ("all" to "some", a dropped "only"); and source sentences with no counterpart. A finding means "check this", not "this is wrong"; no finding does not prove that the meaning is unchanged.

Without the server, check the same things yourself, sentence by sentence.

## Rules without the server

**Start.** Name the topic in the first sentence. Do not start with "This" or "It" for something the text has not named.

**Terms**, by `subjectLevel`:

- `none`: explain every term of the field at its first use, even basic ones. Prefer an everyday description when the reader does not need the term itself.
- `beginner`: explain every term beyond the most basic ideas of the field at its first use.
- `intermediate`: use the common terms freely; explain specialist terms; write out acronyms unless they are common in the field.
- `advanced`: use the terminology without definitions; explain only rare, new or ambiguous terms.
- `expert`: write as for a colleague: no definitions of standard terms, no basic background.
- Always: explain every term in `unknownConcepts`; never explain those in `knownConcepts`.

**Explanations** (`none` to `intermediate`):

- Explain a term with words the reader already knows, never with another term they do not know.
- Put the explanation where the term first appears (same sentence or the next one).
- For an acronym, write out what it stands for and say in plain words what the thing is or does.
- Unless the reader wants it brief, give a concrete example or an everyday comparison for each key idea.

**Reasoning**: when something follows from something else, say why ("because ...", "so ..."). Give the background a step depends on before the step. Do not write "obviously", "simply" or "clearly". For advanced and expert readers, keep the reasoning explicit where the conclusion is not standard in the field.

**Language**, by `languageLevel`:

| Level | Sentence length | Words |
| --- | --- | --- |
| A1 | under about 10 words | very common, everyday words; no idioms, phrasal verbs or figurative language; subject, verb, object; no passive |
| A2 | under about 14 words | as A1 |
| B1 | under about 18 words | common words, not formal ones ("use", not "utilize"; "help", not "facilitate"); no idioms |
| B2 | under about 22 words | as B1 |
| C1 | under about 30 words | plain words rather than formal ones; no rare idioms |
| C2 | under about 36 words | any vocabulary, but plain words are still easier |

One main idea per sentence. Prefer verbs to abstract nouns ("we measure", not "the measurement of").

**Density and length**: introduce at most 2 new terms in one sentence for `none` and `beginner` readers, 3 for `intermediate`. `brief`: only what the reader needs, no background sections, no repetition, no closing summary. `standard`: the main points with short explanations. `detailed`: step by step with examples, without repeating a point in other words. Leave out filler ("It is important to note that") and vague words ("holistic", "seamless", "landscape").
