# Phase 16 handoff: Access, disclosure and action separation

## Implementation summary

Authority engine decisions now independently evaluate access, disclosure and action.
A denied host access check no longer rewrites the independent disclosure decision.
This deliberately changes decision reporting, not permission to send: operations
that disclose knowledge must still receive both access and disclosure allows.
The existing mission schema remains compatible, including its requirement that
disclosure grants name resources within the mission knowledge scope.

Added `createDelegateOperations`, a portable trusted host boundary with fixed
requirements. `context` requires access and accepts no recipients or action;
`disclose` requires access and disclosure and accepts no action; `act` requires
action, plus access when resources are used and disclosure when recipients are
named. Recipient-bearing actions without resources fail closed because no exact
disclosure grant can be established. Unknown operations and mismatched requests
throw. Neither interpretation text nor caller-supplied requirements can expand
permissions. An action without knowledge use or disclosure can be independently
authorized. No global autonomy mode is introduced.

Each invocation evaluates through the Authority Ledger, requires literal true
from an independent participation gate for disclosure and actions, then evaluates
again immediately before dispatch. Deny, escalation, stale/revoked policy and
ledger failure prevent the handler call. The host gate must authenticate the exact
meeting and check current runtime state, attendance and acknowledged delegate
identity. Attendance alone cannot authorize disclosure or action. Context reads
remain local; they do not require meeting participation. Existing capture consent,
identity receipts and raw evidence storage paths are unchanged.

## Decisions and intentional omissions

This is a trusted host API, not an MCP/model authorization tool. Hosts supply the
real authority engine, participation gate and exact handlers independently of
model output and source evidence. Handlers must bind all actual knowledge inputs,
recipients, action and scope to the checked request. A context handler performs
local reads only, never uploads. Existing `assembleMissionContext` retains its
independent access checks and provenance; the new boundary can wrap such reads.

No speech adapter, external action, principal approval receipt, network service,
dashboard or automatic attendance integration is enabled. Existing refusal-response
audit recording remains distinct from authorized delivery. The operation API
does not attest execution or delivery; Authority Ledger entries attest decisions.

## Tests run

- `node --check mcp-server/index.js` — passed.
- `node daemon/watch.js --selftest` — passed.
- `node --test tests/*.test.js` — 91 passed, including 5 Phase 16 tests.
- `node --check mcp-server/delegate-operations.js` — passed.
- `npm pack --dry-run --json` — passed.
- `git diff --check` — passed.

Adversarial coverage enumerates all eight host permission combinations, checks
required conjunctions before handler calls, exact recipients and action scopes,
hostile accessible context, operation substitution, action-only authority,
nonliteral participation authorization, revocation during participation checks,
unavailable audit storage and escalation. Existing runtime, evidence, authority
ledger, consent and identity regression tests also pass.

## Known debt and risks

Trusted handlers remain responsible for faithfully implementing the exact request.
This API cannot inspect arbitrary closures or infer omitted dependencies from
natural language. Async handlers must recheck/fence authorization at their actual
side-effect boundary after any await; there is no atomic transaction between
mission revocation and external effects. The participation callback is synchronous
and must return literal true; promises fail closed. Prior ledger anchoring and
Phase 14 production safety bridge debt remain. No live meeting or macOS capture
test was needed for these portable policy changes.

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and the Phase 15
handoff. CLAUDE.md was already deleted in the working tree; read its HEAD version
and preserved the pre-existing deletion.

## Files changed

- `mcp-server/authority-engine.js`
- `mcp-server/delegate-operations.js`
- `mcp-server/delegate-operations.d.ts`
- `tests/phase16-separation.test.js`
- `package.json`
- `docs/HANDOFF_PHASE_16.md`

## Next action

Implement scoped principal approval receipts and integrate actual supervised
participation adapters in the subsequent phase. Preserve independent permission
decisions, required conjunctions, identity/attendance gates and authorization at
the actual side-effect boundary.
