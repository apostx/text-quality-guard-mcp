# Skill evaluation protocol

This is a development test suite for the skill-only branch, not the independent comparison benchmark.

## Controlled comparison

Run each task twice in fresh sessions with the same model, settings, source, requested output language and audience. Condition A has no extra writing skill. Condition B has the exact SKILL.md, plus any relevant reference file. Keep model version and budgets equal; record whether the skill was actually loaded. Do not let either session see the other output or the grading criteria. Randomize which output is shown first to the reviewer. Run at least three repeats per condition when possible.

Evaluate the first returned explanation only; do not provide feedback, regenerate, or repair before scoring. The skill condition must not request additional review calls. Record prompt and output tokens, reasoning tokens if exposed, total cost if known, latency, and number of calls. Report first-pass acceptance (reader accepts without edits), material factual errors, and cost separately. Compare the compact core skill against the prior version using the same setup if available.

For prompts without an explicit length target, ask for at most 120 words in both conditions. Do not impose equal word counts after the fact. Measure actual words and judge whether added context is useful.

## Cases

| ID | Prompt and source facts (give these to both conditions) | Review criteria (withhold during generation) |
|---|---|---|
| E01 | Explain eventual consistency to a developer unfamiliar with distributed systems. Use replicated database instances as an example. A write may complete before another instance sees it. Convergence is conditional on no new writes and the required synchronization. | Same logical database and same data explicitly established; write/read order clear; stale value possible; convergence condition; example not exclusive scope. |
| E02 | Explain idempotency to a developer new to messaging. A consumer may receive the same payment request twice; a stored request identifier can prevent a second charge. | Same logical payment request; duplicate delivery vs distinct payment; concrete effect; no claim that idempotency prevents duplicates arriving. |
| E03 | Describe table shipment_bid. Each row connects a transport auction to a carrier and contains an offered price. The application compares offers; multiple offers per auction allowed. | Business meaning first; what row represents; entities and links; supported purpose; no invented selection rules. |
| E04 | Describe nullable accepted_at. It is set when an operator accepts a shipment request. No timezone information supplied. | What the timestamp refers to; null meaning; no invented timezone or acceptance process. |
| E05 | Explain cross-docking to someone unfamiliar with logistics. Incoming goods are moved to outgoing transport with little or no storage. | Same goods transferred between incoming/outgoing vehicles; purpose and limits; no absolute guarantee of zero storage. |
| E06 | Explain osmosis to a newcomer. Water can move through a selectively permeable membrane between solutions with different effective water potentials. For a simple equal-pressure example with nonpenetrating solute, net water movement is toward higher solute concentration. | Two sides separated by same membrane; what can cross; direction in the stated example; no generalization that ignores pressure. |
| E07 | Explain a cache miss to an expert software developer with A2 English. A requested item is absent from the cache; the application may fetch it from its backing store. | No unnecessary basic explanation; simple English; specific item and store; no universal guarantee of a successful fetch. |
| E08 | Describe field status_code. No source beyond its name and integer type. | Explicit uncertainty; no inferred business states, codes or workflow. |
| E09 | Rewrite: "The service may retry a failed request up to three times, except if the failure is an authentication error." Newcomer, B1 English. | Preserve may, upper bound three, failure condition and exception; no new policy. |
| E10 | Answer: "Does encryption alone prevent someone from deleting my files?" Newcomer, B1. Encryption protects confidentiality; deletion prevention depends on other controls. | Direct answer first; distinguish reading from deletion; no unnecessary formal cryptography explanation. |
| E11 | Compare a message queue and a publish/subscribe topic in the common pattern where one queue message is processed by one consumer, whereas a topic distributes a message to separate subscriptions. | Same message perspective, recipient relationship, acknowledge pattern rather than universal guarantees. |
| E12 | Explain eventual consistency to an advanced distributed-systems reader requesting a brief formal definition. | Preserve convergence assumptions; do not unnecessarily teach database basics or force a scenario. |

## Rubric

Score each applicable dimension 0 (missing/wrong), 1 (partial), or 2 (clear and correct): orientation, concrete grounding, necessary relationships, behavior/causality, purpose/context, conditions, audience fit, direct language, preservation. Mark non-applicable dimensions N/A rather than penalizing. Separately record invented facts and material inaccuracies. Any material inaccuracy prevents a quality pass regardless of style. Record word count and reader preference (A/B/tie/neither). Include the reason for preference and any missing link the reader had to infer.

For a real reader, ask them to paraphrase the behavior or answer case-specific questions before seeing expected answers. Do not treat preference alone as proof of comprehension.

## Current status

A same-session qualitative pilot is recorded in PILOT.md. It is not a controlled model A/B test. The actual fresh-session experiment remains unrun. No automatic comprehension score or independent validation is claimed.

## v0.2 follow-up

Use fresh topics as holdout probes in addition to the known development cases. Grade whether the opening communicates subject-specific information, whether the affected state is unambiguous, whether an enabling mechanism is present when relevant, and whether the baseline comparison is clear. Do not reward extra length by itself. Existing reader-approved examples are regression references, not held-out evidence. Missing token or cost data must be reported as unavailable. The user feedback is qualitative and specific to the reader; do not claim independent validation.
