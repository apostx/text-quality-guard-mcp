# v0.2 development feedback

Qualitative user feedback on v0.1 and subsequent drafts:
- Idempotency: the compact definition was too dense; the example-first version lacked initial context. "Addresses a common problem in software systems" was too generic and long for the information conveyed. "Additional effects" was too abstract, and "same result" was ambiguous between the response, execution and business state. The user preferred the opening about preventing duplicate effects and the payment example.
- shipment_bid: the user preferred the structured description with explicit relationships and purpose.
- Cross-docking: the initial description did not explain how transfer reduces storage. The user proposed coordinating truck arrivals and departures instead of storing inventory. The user liked the revised explanation comparing conventional warehousing with cross-docking and explaining transport coordination.
- Cost: the user explicitly wants first-pass generation instructions rather than mandatory checking and correction loops.

Design response: replace the old five-step sequence and mandatory final review section with base context, core context and relevant extensions, plus direct composition rules for informative openings, explicit relationships, specificity, perspective, enabling mechanisms and reference context. Keep accuracy, audience and brevity constraints. No compulsory additional calls or repair loop.

These observations are not a controlled benchmark. Reader approval of two examples does not prove generalization. Continue testing new topics and preserve the original comparison branch.
