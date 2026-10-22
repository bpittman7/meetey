# Phase 10 handoff: Mission approval workflow

## Implementation summary
Added a portable trusted-host mission ledger with draft, review, approved,
rejected, revoked, active and completed states. `modify` requires the next exact
revision and returns the mission to draft, clearing approval. Full mission SHA-256
and revision bind every transition and approval, including authority, identity,
access/disclosure scopes and meeting policy. Digest encoding matches phase 9:
JSON.stringify of the validated mission snapshot. Object key reordering can
conservatively invalidate a binding; it cannot broaden approval.

The local ledger retains every accepted transition, principal, timestamp, mission
snapshot and binding. Writes use an exclusive lock, private temporary file, fsync,
atomic rename and directory fsync. Each operation reloads current disk state.
Returned records and policy inputs are detached snapshots. Unknown/throwing or
non-literal-true authorization fails closed. Invalid transitions, stale bindings,
malformed storage and lock contention fail without replacing committed records.

## Decisions and API usage
`openMissionLedger(directory, {authorize})` is an internal host API, not an MCP
authorization tool. The trusted synchronous callback independently authenticates
the principal and evaluates the exact supplied mission and operation. Model text,
context bytes, and mission principalId are not credentials. No default authorizer
exists. Replacement missions require authorization too; principal transfer is
deliberately disallowed. Only revision 1 can create a new draft.

Use create -> review -> approve -> activate -> complete. Review can instead reject;
approved or active missions can revoke. Modify is allowed before activation or
after rejection/revocation. Revoke active missions before modifying. Completed
missions are terminal. Every mutation requires the current revision and digest.

Hosts must call `requireAttendance(id, binding, authenticatedPrincipalId)` immediately
before attendance and periodically while active, stopping on denial/revocation.
It requires an approved or active exact mission and an independent current host
attendance decision. It returns explicit delegate identity for adapter disclosure.
This is a prerequisite only: the host must separately enforce meeting-specific
identity disclosure, recording consent and screen opt-in. It grants no access,
disclosure, model upload, speech or actions. No unattended executor exists yet;
the existing person-approved watcher and capture paths remain unchanged.

## Intentional omissions
No UI/dashboard, model-facing approval endpoint, platform bot, unattended capture,
network service, cloud transcription, identity impersonation, or policy bypass.
No changes to raw evidence, derivations or existing capture/consent behavior.
No automatic expiry or principal transfer; hosts can deny expired authority through
the callback and persist revocation. Attendance execution belongs to later phases.

## Tests run
- node --check mcp-server/index.js — passed.
- node daemon/watch.js --selftest — passed.
- node --test tests/phase10-approval.test.js — 4 passed.
- node --test tests/*.test.js — 46 passed.
- git diff --check — passed.

Tests cover restart persistence, detached snapshots, lifecycle/terminal boundaries,
authority edits, stale approvals, rejection, active revocation, independent host
authority, malformed and asynchronous decisions, invalid storage and lock contention.

## Known debt
The ledger directory must be private trusted host storage. Hashes detect accidental
mission corruption, not malicious ledger rewriting or rollback by the local owner.
History retains snapshots but is not cryptographically authenticated. Whole-ledger
writes grow with history. A process crash can leave a stale lock: inspect the writer
and ledger before manually removing it. An error after rename may mean a write
committed; reload rather than blindly retry. Filesystem durability depends on host
filesystem fsync/rename guarantees. No automatic recovery guesses at approval.
There is no atomic transaction with a future external attendance adapter; hosts
must recheck and enforce revocation during execution. The API does not emit a
stop signal itself. Deployment must supply real authenticated host policy.

## Files changed
- mcp-server/mission-approval.js
- mcp-server/mission-approval.d.ts
- tests/phase10-approval.test.js
- package.json
- docs/HANDOFF_PHASE_10.md

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and
docs/HANDOFF_PHASE_9.md before implementation. CLAUDE.md was already deleted;
read its committed HEAD version and preserved that existing deletion.

## Next action
Connect the trusted lifecycle to a host-authenticated review surface and later
meeting runtime adapters. Keep identity/consent checks independent and check the
ledger at execution boundaries and during active attendance. Exercise actual
platform disclosure and revocation before enabling any unattended attendance.
