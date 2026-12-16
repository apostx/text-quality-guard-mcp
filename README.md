# Text Quality Guard — Explanation Planning (v0.2)

This branch is a skill-only experiment, separate from the MCP validator. It prioritizes first-pass quality through progressive context construction and direct composition instructions, without mandatory validation or repair loops.

- [SKILL.md](skills/explanation-planning/SKILL.md): the main instructions.
- [Audience guidance](skills/explanation-planning/references/audience.md): independent knowledge, language, detail and abstraction dimensions.
- [Patterns](skills/explanation-planning/references/patterns.md): examples and task-specific guidance.
- [Test plan](tests/TEST_PLAN.md): controlled evaluation with 12 development cases.
- [Pilot](tests/PILOT.md): original v0.1 same-session illustrative trials and limitations.
- [v0.2 feedback](tests/FEEDBACK_V02.md): user feedback and design changes.

## Use

Copy the entire skills/explanation-planning directory into an Agent Skills-compatible client's skill directory (for example ~/.claude/skills/ for Claude Code). Alternatively paste SKILL.md into a new conversation as instructions, with the relevant reference material if needed. Ask the client to use the skill for an explanation. Activation depends on the client; no client integration test has been performed.

Example request: "Use explanation-planning to explain idempotency. Audience: beginner in messaging, advanced in software development. English: B1. Detail: standard. Abstraction: concrete behavior."

No executable code, packages, MCP server, model installation or network permissions are needed by the skill itself. The host model still processes the text according to its own data handling settings. Review this exact version before corporate use.

## Scope

This experiment intentionally does not implement all MCP requirements. It does not provide an independent validator, enforce profile settings mechanically, or guarantee comprehension. It is intended to be evaluated against ordinary writing and other skills before adding infrastructure. The main branch and prior implementations are not part of this experiment.
