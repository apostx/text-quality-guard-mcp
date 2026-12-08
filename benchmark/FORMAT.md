# Initial scoring data contract

Both files contain JSON arrays. Keep final annotations separate from the input delivered to candidates. IDs and labels are case-sensitive. These examples are synthetic and are not benchmark cases.

Cases:
```json
[{"id":"fixture-1","group":"example","expected":["X"],"ignore":[]}]
```

Normalized results:
```json
[{"id":"fixture-1","status":"completed","labels":["X"]}]
```

Allowed statuses: completed, unsupported, error, timeout, uncertain. Non-completed records have empty labels. Omitted result IDs are treated as missing. Unknown or duplicate result IDs and duplicate expected labels are rejected. Duplicate predicted labels are deduplicated; ignored labels do not count as findings. Unmapped findings must be represented by a distinct label, not silently discarded. Partial raw findings may be kept in the evidence archive, but do not count as completed unless the adapter can justify a completed evaluation.

The aggregate reports category-per-case micro precision/recall/F1, exact-case rate, completion coverage, negative-case false alarms and raw counts. An unsupported or failed case cannot be exact even if no issue is expected. Missed expected categories count as false negatives. A negative case false alarm rate of zero with low coverage is not evidence of quality. All rates are 0–1 or null when undefined.

This is the initial scoring interface only. The final manifest, dataset and evidence/annotation schema must include the audience, input, domain, expected evidence and acceptable alternatives; security, generation, localization, performance and profile-pair metrics need separate evaluation.
