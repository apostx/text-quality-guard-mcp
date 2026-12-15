# Explanation patterns

Adapt to the requested subject; the following examples are illustrative, not facts about any specific project.

## Behavior or system property

Establish the setting and identity relationships, describe the sequence, then explain the outcome and conditions.

Example (eventual consistency):
"In a system with multiple instances of the same logical database, each instance may hold a copy of the same data. After a write to one instance completes, another instance may still return the old value. In an eventually consistent system, the copies will converge if no further writes occur and the required communication and reconciliation take place."

The database setting is an example, not the definition's full scope. Do not imply that a completed write necessarily guarantees immediate visibility on another instance.

## Database table or field

Start with what the data means from a business perspective. Explain its role in the workflow or its connection to other data. Add supported constraints and details. Do not infer business purpose solely from names or foreign keys.

Hypothetical source: each carrier_bid row links an auction to a transport company and records its offered price. The platform compares bids. Multiple bids can refer to an auction.

"Stores the prices offered by transport companies for transport auctions. Each row links an offer to the company that submitted it and the auction it belongs to. The platform uses these offers to compare prices for the same auction; an auction can have multiple offers."

Hypothetical source: accepted_at is nullable, set when an operator accepts a shipment request.

"Records when an operator accepted the shipment request. It remains empty until the request is accepted."

## Static concept

Identify what it is or measures and why the distinction matters. Explain relevant relationships without forcing a temporal sequence.

## Procedure

State the starting conditions and desired result. Name the object of each action and keep steps in execution order. Explain consequences or important limits at the point they matter.

## Comparison

Identify the common purpose or axis of comparison first. Explain the same properties for each option. Avoid comparing a specific implementation to an entire category without stating that distinction.

## Unknown context

If a field is named status_code but the source provides no meanings or usage, say "Stores a status code. The available information does not identify which statuses the code represents or how the application uses it." Do not create a plausible business explanation as a fact.
