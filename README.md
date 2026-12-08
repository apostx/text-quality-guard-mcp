# Text understandability benchmark

An implementation-neutral benchmark for tools that check whether an English text is understandable for a given reader (see [REQUIREMENTS.md](REQUIREMENTS.md)). It measures whether a validator finds the problems that reader would have, without reporting problems that are not there.

This branch holds only the benchmark, so that different implementations can be measured with the same cases and the same scoring. Any implementation that is an MCP server can be measured through a small adapter.

- 40 annotated cases: 20 for development (`benchmark/cases/dev/`), 20 held out for testing (`benchmark/cases/test/`).
- 26 more cases converted from another implementation's own examples (`benchmark/external/implementation-gpt/`), run with `--cases`.
- Readers with different subject knowledge (`none` to `expert`), English levels (`A1` to `C2`) and detail levels; pairs of the same text for different readers; texts that are fine for their reader; prompt-injection attempts.
- Scoring: verdict accuracy, recall of the expected issues (by problem group), passages that must not be flagged, false alarms on clean texts, speed.

## Quick start

```bash
npm ci
```

```bash
npm run build
```

```bash
node dist/benchmark/run.js --check-cases
```

```bash
node dist/benchmark/run.js --adapter path/to/your-adapter.mjs --split test
```

Case format, matching rules, metrics and how to write an adapter: [benchmark/README.md](benchmark/README.md). `benchmark/adapters/` holds complete adapters for two implementations (`text-quality-guard.mjs`, `implementation-gpt.mjs`), a starting point for others. Their comparison: [benchmark/results/2026-12-08-comparison/README.md](benchmark/results/2026-12-08-comparison/README.md).
