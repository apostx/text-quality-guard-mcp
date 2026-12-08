# Comparison benchmark

This branch is separate from both implementations and does not contain final evaluation cases.

- [Test plan](BENCHMARK_PLAN.md)
- [Data contract](benchmark/FORMAT.md)
- Dependency-free category-level scorer: `benchmark/score.mjs`
- Synthetic scorer self-test: `benchmark/test.mjs`

Run with Node.js 22+:

```sh
node benchmark/test.mjs
node benchmark/score.mjs /path/to/private-cases.json /path/to/normalized-results.json
```

The scorer consumes pre-annotated expected categories and normalized findings. It does not execute candidate code, infer issue categories, create the holdout dataset, or perform security tests. Do not pass real confidential text or credentials to public CI. The plan describes the remaining evaluation work.
