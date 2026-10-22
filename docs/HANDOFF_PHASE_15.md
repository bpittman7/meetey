# Phase 15 handoff: Authority engine and Authority Ledger

## Implementation summary

Added a portable trusted host authority API in `mcp-server/authority-engine.js`.
`evaluateAuthority` is a pure deterministic evaluation of the existing validated
mission schema. Knowledge access, disclosure to every exact recipient, and scoped
action/commitment grants produce separate decisions. No wildcard, inferred grant,
or natural language instruction can expand policy. Missing grants deny or escalate
according to mission policy. Principal-required actions always escalate; this phase
does not implement a one-shot approval receipt. Conflicting action grants use the
conflict policy and cannot promote a supervised action to preauthorization.

`createAuthorityEngine` checks the current exact approved mission through the
existing mission ledger for every request. Its independently supplied synchronous
host callback must authenticate the participant and exact meeting, validate the
interpretation and scope, and reject ambiguity at the `request` gate. Literal true
is required; promises, missing decisions and exceptions fail closed. Access,
disclosure and action each receive an additional independent host authorization
check. Model output, meeting text and evidence must never supply these dependencies.
Pure evaluation alone is not authorization.

Every returned engine decision has already been durably appended to the private
local Authority Ledger, including participant request, interpretation, policy
snapshot, mission binding, delegate/principal identity, three decisions and evidence
references. A response is appended separately with the original decision hash and
sequence; it is explicitly not an attestation of delivery or execution. Denials are
recorded too. Malformed requests throw before evaluation. Evidence references carry
locator, SHA-256 and pointer; the engine never opens or rewrites raw evidence.

Ledger entries use exclusive numbered files, fsync for files and directory, a
cross-process writer lock and a SHA-256 chain. Existing entries are never replaced.
Corruption, gaps, partial entries, symlinks and lock contention block subsequent
writes. No automatic repair or stale-lock removal occurs. Host storage must be a
private dedicated directory. Timestamps are audit metadata; policy outcomes do not
depend on wall-clock time.

## Decisions and intentional omissions

This API evaluates and records authority only. It introduces no speech, commitments,
network calls, MCP tools, attendance or capture path, dashboard or cloud service.
Existing identity disclosure, recording consent, runtime and evidence behavior stay
in place. No permission implies the other two; execution involving multiple
dimensions requires all relevant decisions to allow. An action allow alone does
not authorize use or disclosure of knowledge.

Hosts must reevaluate immediately before consequential side effects and separately
enforce existing identity/attendance/capture gates. Decisions are not reusable
execution tokens. Response recording is an audit operation, not a dispatch API;
denied requests can have recorded refusal responses. Escalation records a required
next step and does not contact anyone or grant authority.

## Tests run

- `node --check mcp-server/index.js` — passed.
- `node daemon/watch.js --selftest` — passed.
- `node --test tests/*.test.js` — 86 passed.
- `node --test tests/phase15-authority.test.js` — 5 passed, including final stale-binding check.
- `node --check mcp-server/authority-engine.js` — passed.
- `npm pack --dry-run --json` — passed; authority implementation/types included.
- `git diff --check` — passed.

Tests cover permission separation, hostile interpretation text, unknown scope,
recipient expansion, exact commitments, principal approval escalation, conflicting
grants, deterministic replay, policy/evidence retention, detached reads, response
linkage, append preservation, revocation, stale binding, nonliteral authorization,
lock contention, journal tampering and storage failure.

## Known debt and risks

Hash chains detect accidental changes, not a filesystem owner rewriting all entries
or deleting the tail. External anchoring/signatures are omitted. Reads scan the
whole chain; indexing and retention require future design without weakening append
semantics. The directory and all ancestors are trusted host storage. A failed write
may leave an incomplete entry; preserve it for explicit recovery. Evidence hashes
are supplied provenance references, not evidence verification or proof of truth.
The authenticated host must bind interpretation to actual resources, recipients,
scope and meeting and reject unknown/ambiguous meanings. This API cannot infer
those bindings from text. No atomic transaction spans mission revocation and a
future external action; future execution adapters need fencing and authorization
at the operation boundary. Real unattended safety bridge debt from Phase 14 remains.

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and the Phase 14
handoff before implementation. Read CLAUDE.md from HEAD because its deletion was
already present; preserved that pre-existing deletion.

## Files changed

- `mcp-server/authority-engine.js`
- `mcp-server/authority-engine.d.ts`
- `tests/phase15-authority.test.js`
- `package.json`
- `docs/HANDOFF_PHASE_15.md`

## Next action

Integrate the trusted engine with a supervised participant operation boundary and
exact principal approval receipts in a subsequent phase. Preserve independent
access/disclosure/action checks, authenticated identity and meeting binding, and
reevaluation before dispatch. Implement and verify the Phase 14 production safety
bridge before enabling unattended platform presence.
