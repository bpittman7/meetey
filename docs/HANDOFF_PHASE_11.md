# Phase 11 handoff: Delegate identity

## Implementation summary
Added `openDelegateIdentity(directory, {authorize})`, a portable trusted-host API
for a persistent AI delegate identity and meeting-specific presentation. Identity
contains distinct delegate/principal IDs, display name and disclosure. Creation
requires independently authenticated host authorization and cannot replace an
existing identity. Reads return detached snapshots; malformed storage fails closed.

`prepareAttendance(ledger, missionId, binding, actorId, meetingId)` checks current
host presentation authorization, calls Phase 10's current attendance gate, verifies
the exact mission binding and identity, and derives observer or authorized participant
presentation from the approved meeting policy. Supervised/scoped participation is
retained separately. The generated display name and disclosure explicitly identify
an AI delegate even when configured identity text is ambiguous. Presentation never
grants action, access or disclosure rights: those states are `not_evaluated`.

Before returning, the API writes a meeting-bound audit snapshot containing identity,
role, policy requirements, mission digest/revision, authority check time and audit ID.
Identity and audit publication use private temporary files, fsync, exclusive hard
link publication and directory fsync. Existing records are never replaced by this API.
Packaging includes implementation and TypeScript declarations; `test:identity` runs
the focused tests.

## Decisions and adapter usage
Use a private local host directory and a real synchronous authorization callback
returning literal true. Neither model text nor principalId authenticates a caller.
Provision once with `create(identity, authenticatedPrincipalId)`, then reuse that
identity in missions. Changing identity requires a new store and new approvals;
there is deliberately no silent identity edit or principal transfer.

Pass the actual trusted mission ledger to `prepareAttendance`; do not accept ledger
objects from models. Adapters must display the returned AI identity/disclosure and
role, obtain meeting-specific attendance disclosure/recording consent/screen opt-in,
and separately enforce access, disclosure and action policy. Recheck immediately
before attendance and periodically during it; stop on denial or revocation. A saved
snapshot records a successful preparation check, not actual attendance, disclosure
delivery, recording consent, or continuing authority. Do not reuse it as a capability.

## Intentional omissions
No meeting bot, unattended executor, platform integration, dashboard, MCP approval
tool, network service or cloud transcription. Existing manual/watcher recording
paths remain backward compatible. No raw evidence or provenance processing changes.
No mutable identity profiles, automatic role elevation or action authorization.

## Tests run
- `node --check mcp-server/index.js` — passed.
- `node daemon/watch.js --selftest` — passed.
- `node --test tests/phase11-identity.test.js` — 3 passed.
- `node --test tests/*.test.js` — 49 passed.
- `git diff --check` — passed.

Tests cover persistence/reopening, exclusive creation, detached audit/identity
snapshots, explicit AI labels, observer and supervised roles, independent permission
states, revocation, stale binding, identity mismatch, malformed storage, principal
separation and unknown/asynchronous/throwing authorization.

## Known debt and risks
Private host storage remains a trust boundary, not tamper-proof or rollback-proof.
Hard-link publication requires filesystem support. A failure after publication may
mean the record committed; inspect/reload before retrying. A crash can leave temporary
files. Audit files accumulate; no retention automation is provided. There is no
atomic transaction with future external adapters, and no automatic revocation stop
signal. Actual platform identity display and disclosure acknowledgement remain to
be implemented and tested before unattended attendance is enabled.

## Files changed
- mcp-server/delegate-identity.js
- mcp-server/delegate-identity.d.ts
- tests/phase11-identity.test.js
- package.json
- docs/HANDOFF_PHASE_11.md

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and the Phase 10
handoff before implementation. CLAUDE.md was already deleted in the working tree;
read its committed HEAD version and preserved the existing deletion.

## Next action
Connect identity preparation to a trusted meeting runtime adapter and host review
surface. Verify actual AI identity disclosure, separate consent, current authority
and revocation enforcement at execution boundaries before enabling attendance.
