# Phase 19 handoff: Escalation ladder

## Implementation summary

Added a portable trusted-host escalation API using the existing deterministic
authority engine and local hash-chained ledger. It recommends act, ask_principal,
defer, or capture. Every recommendation records the request and evidence pointers,
policy snapshot, confidence, urgency, reachability, reason and authority row hash.
Authenticated eventual principal responses append a linked ledger entry; they
never edit evidence or grant execution authority.

## Decisions and intentional omissions

Act requires all applicable action, access and disclosure permissions to allow,
an actionable request, a participating mission and confidence at least 0.8.
This fixed threshold is a conservative host decision rule, not model authority.
Otherwise, allow/escalate decisions can recommend asking a reachable configured
contact. Routine unresolved decisions defer; urgent unresolved decisions capture
for follow-up. Denied authority, unavailable policy and observer missions capture.
Urgency and reachability cannot expand permission. All outcomes are audited.

This API performs no action, contact, speech, recording or disclosure. Hosts must
use the existing operation boundary and identity/participation gates for actual
delivery and re-evaluate current permissions. Confidence and reachability are host
inputs. The response callback must synchronously authenticate the principal and
exact response against the linked decision; only literal true is accepted.
Guidance is retained after deferral or capture and does not imply approval.
No transport, retry scheduler, production adapter, model tool or UI was added.

## Tests run

- `node --check mcp-server/index.js` — passed.
- `node daemon/watch.js --selftest` — passed.
- `node --test tests/phase19-escalation.test.js` — passed.
- `node --test tests/*.test.js` — 102 tests passed after correcting a test fixture
  that incorrectly used preauthorization in a supervised mission.
- `git diff --check` — passed.

## Known debt

No authenticated messaging transport is included. Host integrations must enforce
contact disclosure permissions and response authentication. Existing ledger
anchoring and approval receipt limitations remain. Capture means a local follow-up
record, not additional audio or screen capture. Deferred decisions need an explicit
fresh evaluation; there is no automatic execution on response or reconnection.

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and the Phase 18
handoff. CLAUDE.md was already deleted; read its HEAD version and preserved deletion.

## Files changed

- `mcp-server/escalation-ladder.js`
- `mcp-server/escalation-ladder.d.ts`
- `tests/phase19-escalation.test.js`
- `package.json`
- `docs/HANDOFF_PHASE_19.md`

## Next action

Integrate an authenticated host contact channel with independent disclosure checks
and fresh authority evaluation before any consequential operation.
