# Phase 22 handoff: Bounded autonomous participation

## Implementation summary

Extended the authenticated local mission ledger with exact, versioned meeting
class trust. A principal can authorize a class snapshot once; a trusted host can
then delegate narrowed missions from that snapshot without individual review and
approval transitions. There is no global autonomy switch. Mission validation
continues to compute the effective restrictions from the class and mission:
identity, knowledge access, resource/recipient disclosure, action/scope/approval,
participation level and escalation policy cannot broaden the class ceiling.

Class trust and mission approval live in the same locked, atomically replaced,
fsynced local ledger. Trust records retain the complete policy, exact binding,
unique grant generation and trust/revocation history. Delegated mission history
retains its exact mission, binding and approval basis. Existing ledgers without
class trust load with an empty trust list. Existing principal approvals retain
their behavior.

## Usage and decisions

Trusted hosts use `ledger.trustClass(policy, principalId)` after independently
authenticating the principal's explicit class delegation. Retain the returned
`generation`. Create a class mission through the existing instantiation/generation
and `ledger.create` APIs, then call
`ledger.delegate(missionId, binding, principalId, generation)` from draft or review.
This produces an approved mission through standing class authority. The existing
activation, identity, runtime, authority, participation and escalation APIs consume
that mission without a separate autonomous execution path.

The synchronous `authorize` callback must return literal true for `trust_class`,
`revoke_class` and `delegate`, as well as the existing operations. Class operations
include the complete `classTrust` in the callback for exact review; ordinary
mission content and class metadata never authenticate a principal. A host may
authorize `delegate` using standing class authority without prompting for each
meeting. Template selection remains an explicit trusted host responsibility.

Use `ledger.revokeClass(generation, principalId)` to withdraw a grant. Attendance
and activation recheck the original generation against the current local ledger.
Regranting an identical class creates a different generation and never revives
old delegated approvals. Individual mission revocation still works. Modification
clears approval and requires a fresh delegation or explicit review and approval.
Rejected, revoked, completed and active missions cannot be directly redelegated.
Explicit principal review and approval remains a separate authorization basis.

Class trust grants attendance eligibility only. Recording and screen consent stay
per meeting, and explicit delegate identity and attendance/recording disclosure
receipts remain required. Access does not imply disclosure or action. Actions
marked principal-required still escalate. Runtime and authority engines recheck
attendance eligibility at their existing bounded operation gates; class revocation
therefore prevents subsequent steps and triggers runtime cleanup on gate failure.
Raw evidence, provenance and local capture/transcription paths are unchanged.

## Intentional omissions and known debt

No watcher auto-recording, automatic class classification, new model tools,
dashboard, cloud transcription, meeting bot or UI was added. Hosts must expose
explicit class trust/revocation review and retain grant generations. This phase
provides the portable host API and integrates its checks with existing consumers.
No expiry scheduler was added. Revocation is checked at bounded runtime gates;
it does not interrupt an arbitrary in-flight adapter call. Hosts should retain
the existing bounded observer and cancellation controls. Local ledger owner trust,
stale-lock fail-closed behavior and adapter side-effect race limitations remain.

## Tests run

- `node --check mcp-server/index.js` — passed.
- `node daemon/watch.js --selftest` — passed.
- `node --test tests/*.test.js` — passed (112 tests, before the final additional
  narrowing/modification regression).
- `node --test tests/phase22-delegation.test.js` — passed (all 4 final phase tests).
- `git diff --check` — passed.

Coverage includes persistent standing delegation without meeting approval,
revocation and non-resurrection, exact class revisions and bindings, authenticated
principal checks, unknown/nonliteral authority, broadening rejection, independent
access/disclosure/action decisions, principal-required action escalation, portable
runtime identity and recording consent gates, narrowed missions, modification
invalidation and the separate explicit approval path.

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and the phase 21
handoff. CLAUDE.md was already deleted in the working tree; read its HEAD version
and preserved that deletion.

## Files changed

- mcp-server/mission-approval.js
- mcp-server/mission-approval.d.ts
- tests/phase22-delegation.test.js
- package.json
- docs/HANDOFF_PHASE_22.md

## Next action

Integrate explicit class trust and revocation into the trusted host's principal
review surface, using bounded runtime steps and retaining the full mission and
class generation for replay.
