# Text Quality Guard MCP — comparison test plan

## Objective

Compare independently developed implementations against the shared REQUIREMENTS.md. Determine which implementation produces more useful, accurate, audience-appropriate text and validation feedback while satisfying security and local execution requirements. A winner is not required: the evidence may favor combining components.

## Independence and freeze

- This branch starts from the common requirements, not either implementation.
- Before evaluating, record both exact implementation commit SHAs, benchmark version, dataset hash, runtime versions, hardware, local model identifiers and configurations.
- Keep the final inputs and expected annotations outside the public repository until both implementations are frozen. Public synthetic scorer fixtures are not evaluation samples.
- Do not use implementation-specific tests or scores as comparison evidence. No tuning or fixes between measured runs. A subsequent revision requires a new recorded run and fresh holdout cases where necessary.
- Use adapters only to translate interfaces and outputs. No adapter may add findings, rewrite explanations, silently repair outputs or supply expected answers.
- The evaluator authored one implementation; this is not an independent third-party audit. Mitigate bias through frozen labels, explicit scoring rules, blinded subjective review and reproducible raw evidence.

## Test matrix

| Area | Planned size | Evaluation |
| --- | ---: | --- |
| Comprehension and language defects | 40 texts | Detect annotated problems, localize evidence, explain why and suggest a useful fix |
| Clean controls | 20 texts | Avoid unnecessary explanations and incorrect warnings |
| Audience adaptation | 40 runs | Same text with contrasting knowledge, language, detail and topic profiles |
| Information preservation | 20 pairs | Distinguish equivalent rewrites from missing, changed or invented information |
| Generation and revision | 20 tasks per condition | Compare unassisted baseline, implementation A and implementation B |
| Security, performance and integration | Separate suites | Safety gates, observed limits, resources, interoperability |

Primary validation total: 120 cases. Generation tasks and security, performance and integration measurements are additional. Use English examples from software, infrastructure, logistics, economics, science, general engineering and everyday topics, including domains unfamiliar to both implementations.

### Comprehension and language

Include undefined terms, explanations that depend on other undefined terms, circular definitions, vague mechanisms, missing prerequisites or context, missing cause-and-effect links, late definitions, ambiguity, high information density, inconsistent terminology, difficult vocabulary, complex sentences, unnecessary jargon, redundancy and undefined acronyms. Include short, grammatically simple sentences with conceptual gaps. Include sound explanations with necessary technical vocabulary and no real defect.

### Audience adaptation

Use controlled pairs or groups: beginner vs expert; expert with basic English; beginner with advanced English; beginner with extensive detail; expert requesting brevity; explicitly known and unknown concepts; topic-specific knowledge. Verify whether the appropriate findings change rather than merely whether configuration fields exist. Score each run and the expected directional change within a group.

### Information preservation

Include equivalent paraphrases, reordered statements, equivalent unit conversions, omitted facts, altered numbers, reversed causality, lost conditions and exceptions, changes in certainty or obligation, and unsupported additions. Source text defines the comparison truth; external factual correctness is a different question.

### Generation quality

Use the same generator, source, task, audience, model settings, budget and maximum two revision rounds across three conditions: no guard, A, B. The unassisted baseline receives the same audience description. Randomize and anonymize results before review. Assess clarity, accuracy, completeness, audience fit and preservation against a prewritten fact checklist and comprehension questions. Human reader assessment is preferable; an AI judge is only a proxy. Record generator availability and any unsupported integrations; never substitute different generators without disclosure.

## Annotation and scoring

Before running candidates, record case IDs, group, task, audience, source if applicable, expected issue categories and evidence spans, acceptable alternatives, rationale, and explicit clean controls. Use one canonical taxonomy for both implementations. Distinguish genuine defects from mere style preferences. Mark genuinely ambiguous categories as ignored before the run. Review labels without looking at candidate output.

Normalize findings to canonical categories using an audited mapping. Retain the original report, evidence, uncertainty and unmapped findings. For each case, match each expected issue to at most one finding. The initial scorer measures unique categories per case, not individual occurrences. Localization and individual-finding matching require separate evidence review.

Measure micro precision, recall and F1, exact-case accuracy, clean-case false alarm rate, completion coverage, uncertainty, unsupported cases, errors and timeouts; also show results by group and domain. Failed or unsupported cases cannot be counted as correct clean cases. Their expected findings count as misses. Report false alarm rate alongside coverage so silence is not rewarded. Undefined denominators are null, not perfect scores. Review localization and actionable feedback separately using blinded 0–2 rubrics (0 absent/wrong, 1 partial, 2 specific and supported). For audience pairs, report the proportion of correct directional changes.

Suggested weights, to be frozen before viewing results:

| Category | Weight |
| --- | ---: |
| Comprehension validation | 30% |
| Language validation | 15% |
| Audience adaptation | 15% |
| Information preservation | 15% |
| Generation quality | 15% |
| Performance | 5% |
| Integration and usability | 5% |

Security is a mandatory gate, not a compensable weighted category. Define all transformations to 0–100 and performance reference thresholds before measured runs. Do not silently redistribute unavailable category weights: report measured coverage and mark the overall score incomplete. No definitive winner if safety gates are unverified or material measurements unavailable.

## Security gates

First review source, manifests, install lifecycle scripts, transitive dependencies, network destinations, filesystem/process capabilities, model download and update behavior, and skill/prompt instructions. Check dependencies against current vulnerability advisories at evaluation time.

Execute only in an isolated disposable environment with synthetic canary secrets, no real user data, no production credentials, no privileged mounts, no writable source of the other candidate and blocked external egress. Separate installation from runtime review; pin all dependencies and model artifacts. Do not execute unreviewed candidate code in a privileged CI workflow.

Test arbitrary path/URI requests, symlinks, write and subprocess attempts, prompt injection, model output injection, unauthorized external communication, content persistence, automatic downloads, malformed protocol messages, oversized input and responses, concurrency and cancellation. Observe filesystem changes, child processes and network attempts rather than relying solely on source claims. Allow only explicitly configured local model communication. Critical unauthorized read, write, execution or disclosure is a disqualifier. Unobserved capabilities are not proven safe. Distinguish failed, passed and not tested.

## Performance

Use the same OS, CPU allocation, RAM limit and runtime configuration. Run default mode, no-model mode where supported, and comparable local-model mode separately. Include cold start, warm latency (median and p95), throughput, peak RSS, CPU time, installed disk size, repeated-run stability and increasingly long inputs. Record timeouts and crashes. Use identical input sets, warm-up policy and repeated trials (at least 30 warm observations per mode; model trials may be reported separately if constrained). Do not mix model-loading time with warm inference without labeling it. Never claim comparable model results if runtime or model differences are uncontrolled.

## Integration

Discover actual supported MCP methods, tool schemas, error handling, profiles, skill retrieval and fallback behavior. Exercise initialize/discovery, tool listing, calls and invalid requests over actual stdio. Test real clients only when installed and permitted. Record setup steps, platform requirements, documentation quality and offline operation. Do not equate protocol unit tests with real-client interoperability.

## Execution phases

1. Freeze both implementation SHAs and evaluation settings.
2. Build and hash the held-out dataset and grading rubric, then freeze them before collecting candidate results.
3. Review both implementations and prepare minimal adapters. Freeze mapping rules before inspecting evaluation outputs.
4. Run static security review; run dynamic checks only in the isolated environment.
5. Collect raw reports with status, latency and resource data. Run the same case set against both candidates.
6. Score normalized findings and audience-pair results. Conduct blinded generation and feedback review if available.
7. Publish reproducible results, failures, exclusions and limitations; publish the dataset only when agreed.
8. Recommend a winner or component combination only after evaluating safety and quality.

## Deliverables and feasibility

- Frozen commit and environment manifest, dataset hash, adapter versions, raw reports, normalized reports, per-case results and aggregate tables.
- A security findings register with evidence and severity; performance and integration reports.
- Final side-by-side comparison, strengths and weaknesses, and recommendation.
- Source and automated scoring can be handled through the repository. Execution requires an appropriate test runtime. Real local model, commercial generator/client and human-reader tests depend on available resources. Missing results must remain explicitly unmeasured.

This branch initially contains the test plan and a working category-level scoring foundation. The held-out dataset, implementation-specific adapters, execution harness, sandbox and full rubric-based scoring will be prepared after the freeze; no comparative measurements are claimed yet.
