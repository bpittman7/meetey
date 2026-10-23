# Phase 23 handoff: Delegate actions

## Summary and decisions

Added `openActionAdapters`, a portable trusted-host API for explicitly registered
follow-up, scheduling, task and future external-system adapters. It is not exposed
as a model tool. Each invocation snapshots an ID, adapter, JSON payload and exact
authority request. Adapters declare an existing mission action (typically `commit`
for external mutations); the request scope identifies the narrowly granted target.
No new global autonomy setting or implicit grant is introduced.

The host must supply synchronous literal-true `authorizePayload` and
`verifyEvidence` callbacks. The former authenticates the exact payload against
the request's resources, recipients, action and scope, including any outgoing
content. The latter resolves local evidence, verifies its digest and pointer,
and authenticates its meeting association. Evidence references are mandatory.
Neither participant requests nor spoken agreement authenticates either callback.
Use the existing authenticated authority engine and participation/acknowledged
identity gate. Access, disclosure and action are checked independently through
delegate operations, including policy reevaluation after participation.

The private local audit retains the exact invocation, evidence references, fresh
authority decision (including mission/delegate identity), durable intent, and
adapter receipt or denied/unknown outcome. Results link to the intent's sequence
and hash. Intent is fsynced before dispatch. A directory lock prevents overlapping
dispatch across runner instances/processes using the same directory. Previously
recorded IDs cannot dispatch again, including after restart or uncertain failure.
An orphan intent means unknown outcome and requires reconciliation.

## Omissions, risks and debt

No live calendar, mail or task service credentials, network clients, UI or model
tools were added. Hosts register service-specific adapters through the common
interface and must implement complete payload/evidence binding, authenticated
principal authority and current participation checks. Payloads and receipts must
be JSON serializable; adapters should return minimal durable external receipts.
Audit storage contains potentially sensitive payloads and must remain private.

No automatic retry or stale-lock repair: crashed/hung dispatch fails closed until
the host reconciles external state and explicitly repairs the lock. Use one
private directory per action domain and stable IDs; inventing new IDs bypasses
duplicate prevention and is a host responsibility. External side effects cannot
be atomic with local storage or policy revocation. Exceptions or lost receipts
therefore produce unknown outcomes, never proof that no mutation occurred.
An audit write failure propagates; a persisted intent still blocks replay.
The existing owner-trust and hash-chain tail-removal limitations remain.
Raw meeting evidence is never rewritten.

## Tests

- `node --check mcp-server/index.js` — passed.
- `node daemon/watch.js --selftest` — passed.
- `node --test tests/phase23-actions.test.js` — passed (5 tests).
- `node --test tests/*.test.js` — passed (118 tests).
- `git diff --check` — passed.

Coverage includes durable evidence/policy/receipt linkage, restart duplicate
prevention, principal-required and unknown authority, independent access and
disclosure, nonliteral payload authorization, evidence validation, identity gate,
revocation during participation, unknown dispatch outcomes, lock contention and
corrupt audit storage.

## Files changed

- mcp-server/action-adapters.js
- mcp-server/action-adapters.d.ts
- tests/phase23-actions.test.js
- package.json
- docs/HANDOFF_PHASE_23.md

Read the V3 architecture and phase 22 handoff before implementation. Preserved
the pre-existing deletion of CLAUDE.md.

## Next action

Integrate a service adapter into the trusted host with exact payload schemas,
local evidence resolution and a principal-facing reconciliation surface, then
exercise those boundaries in the phase 24 adaptive-delegate trust gate.
