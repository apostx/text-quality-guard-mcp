# Same-session qualitative pilot

The two versions per case below were drafted in the same conversation by the author of the skill, using the same subject facts. One is a representative compact technical explanation; the other follows the planning skill. These are illustrative trial outputs, not independent baseline model calls, blind reviewer scores or a statistical comparison. Do not use them as a held-out test set.

## P01 — Idempotency

Compact:
Idempotency ensures that repeated processing of the same request has the same effect as processing it once. A payment consumer can use a request identifier to deduplicate requests.

Planned:
A payment service may receive the same payment request more than once, for example when a message is delivered again. Without protection, processing that request twice could charge the customer twice. The service can store the request's unique identifier and use it to recognize an already processed request, so it does not charge the customer again. This is one way to make payment processing idempotent.

Review: the planned version states the relationship between deliveries and the same logical request, plus the business consequence. It assumes identifier handling is reliable; a real implementation also needs to handle concurrent processing and failures atomically or with an equivalent guarantee. Neither version is a complete implementation guide.

## P02 — shipment_bid table (fictional)

Compact:
Stores carrier offers associated with transportation auctions, including pricing information. Supports bid comparison.

Planned:
Stores the prices that transport companies offer for transport auctions. Each row links one offer to the company that submitted it and the auction it belongs to. The application uses these rows to compare offers for the same auction. An auction can have multiple offers.

Review: the planned version states what one row means, the relationships, purpose, and multiplicity. It preserves the given source facts without adding selection behavior.

## P03 — Cross-docking

Compact:
Cross-docking is a logistics strategy that minimizes inventory storage by transferring goods directly from inbound to outbound transportation.

Planned:
Cross-docking is a way of handling goods at a logistics facility. Goods arrive on one vehicle, are sorted if needed, and are moved to another vehicle for the next part of their journey. Instead of storing the goods in a warehouse for a longer period, the facility transfers them with little or no storage in between.

Review: the planned version identifies what is transferred, between which vehicles, and when storage is avoided. It is longer but makes the physical workflow easier to picture. Sorting is explicitly optional.

## P04 — Missing source context (negative control)

Prompt: Describe an integer field named status_code. No other facts are available.

Planned:
Stores an integer status code. The available information does not identify which object the status describes, what the codes mean, or how the application uses them.

Review: no invented relationships. The structured skill must not turn missing evidence into a fictional explanation.

## Next measurement

Collect reader feedback on the examples, then run fresh-session A/B trials following TEST_PLAN.md. Revise rules based on recurring gaps, not just personal preference for a single sentence.
