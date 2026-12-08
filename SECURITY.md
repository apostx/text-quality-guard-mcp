# Security and privacy

## Default behavior

- No third-party runtime dependencies, telemetry, external URLs, subprocess execution, automatic downloads, updates, or submitted-content persistence.
- Only a fixed packaged skill is read from disk by the server. No user-controlled filesystem path or URL is accepted.
- The server reads JSON-RPC from stdin and writes JSON-RPC to stdout. Submitted text and evidence may appear in client-visible reports; hosts are responsible for their own logging, permission policies and data handling.
- Text is handled as data. The optional model has no tools and receives a bounded review request. Free-form model instructions are discarded; only allowed rule identifiers and exact, uniquely locatable evidence are accepted. This does not make the model immune to prompt injection.
- Profile data is per request. No persistent personal data is required.

## Local model boundary

The optional adapter is enabled at process startup and per tool call. It uses direct HTTP to the numeric loopback address, fixed port and fixed API path, with no redirects or proxy configuration. Model names are restricted and obvious cloud/remote tags rejected. This restriction does not prove that the local daemon will keep data local: use an offline local runtime and enforce egress restrictions at the OS or container level. Model availability and provenance are the operator's responsibility. The project does not start, install or download a model.

## Resource limits

The transport rejects oversized frames before JSON parsing, caps concurrent requests and supports cancellation of pending requests. Text, profile lists, findings, semantic payload and model response sizes are bounded. Local model requests have an absolute deadline and one inference at a time. CPU and memory are not hard-sandboxed; use OS-level resource limits for untrusted or high-volume input.

## Remaining risks

This is an initial implementation, not a security-certified product. A compromised Node runtime, local model service, host, or checked-out source can bypass these assumptions. The hand-written MCP subset requires independent protocol and security review. Do not rely on text validation as a security filter or factual checker. Client-side handling of untrusted quotations and skill approval remains essential. Audit the exact commit before installation and use least privilege.
