# Phase 9 handoff: Mission context assembly

## Implementation summary
Added a portable local runtime API in mission-context.js with TypeScript interfaces.
Assembly binds output to mission ID, revision and a SHA-256 digest of the intent
snapshot. Each resource requires an exact knowledge-scope match and an independent
trusted host access decision before its adapter is called. Unknown, malformed or
throwing decisions deny; failures never include source contents in diagnostics.
Successful decisions retain their decision ID for audit correlation.

The Meetey adapter maps opaque host-defined resource IDs to exact meeting IDs and
uses existing verified retrieval with pagination. It retains the entire evidence
row, supporting objects, inference labels, source hashes, pointers and timing.
It writes nothing. Missing/empty history and retrieval diagnostics report partial
coverage. Explicit context snapshots retain exact text and its hash as a recoverable
explicit assertion, without implying factual verification.

## Decisions
This is an internal host API, not an MCP tool. Mission fields are requested intent,
not authenticated grants. The trusted host supplies policy and adapters; neither may
be deserialized from source/model content. Policy receives a detached mission
snapshot. Access decisions permit local reads only. Disclosure, model upload,
attendance and action require separate policy boundaries. Assembly does not execute
any of them or change consent or identity requirements.

Adapter contracts name Meetey, explicit input, calendar, email, repository and
knowledge providers. Only the first two have implementations. Unknown providers
are rejected; known providers without a registered adapter are unavailable.
Adapters must preserve evidence/revisions and perform read-only access. Generic
adapter provenance is structurally checked; provider integrity verification remains
the trusted adapter's responsibility. Context bytes remain untrusted evidence.

## Intentional omissions
No calendar/email/repository/knowledge network connectors, credential discovery,
model calls, attendance, recording changes, cloud transcription, dashboard,
automatic selection, semantic summarization, persistence or MCP endpoint.
No approval ledger, recipient validation, disclosure executor or action executor.

## Tests run
- node --check mcp-server/index.js — passed.
- node daemon/watch.js --selftest — passed.
- node --test tests/*.test.js — 42 passed.
- node --test tests/phase9-context.test.js — 4 passed after empty-history coverage adjustment.
- git diff --check — passed.

Tests cover source-content instruction isolation, explicit snapshot integrity,
independent access checks, deny defaults, provider boundaries, invalid provenance,
partial coverage, source-backed local retrieval and read-only behavior.

## Known debt
The trusted host must implement authenticated approval, expiry and revocation and
retain decision records referenced by decisionId. This API is not that ledger.
History reads are not transactional. Large authorized histories are paginated but
assembled in memory. Empty history conservatively reports partial coverage.
Explicit assertions are recoverable in output but are not persisted automatically.
No semantic relationships or truth claims are inferred from context.

## Files changed
- mcp-server/mission-context.js
- mcp-server/mission-context.d.ts
- tests/phase9-context.test.js
- package.json
- docs/HANDOFF_PHASE_9.md

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and
docs/HANDOFF_PHASE_8.md. CLAUDE.md was already deleted in the working tree;
read its committed HEAD version and preserved the deletion.

## Next action
Implement the trusted approval/policy ledger and runtime binding before exposing
assembly to model callers or introducing attendance, disclosure or actions.
Future provider adapters must enforce exact resource identity, revision integrity,
host credential policy and read-only behavior through this interface.
