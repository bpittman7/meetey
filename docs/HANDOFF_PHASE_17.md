# Phase 17 handoff: Participation engine

## Implementation summary

Added a portable trusted-host participation API that returns audited recommendations
to remain silent, answer, ask, clarify, propose, escalate or defer. It evaluates the
exact request through the existing Authority Engine, obtains a host-owned mission
progress snapshot and checks the independent runtime/identity participation gate.
Suggestions are interpretation inputs, never authority. Permission alone does not
require speech: inactive missions, completed or already addressed outcomes and
unrelated suggestions remain silent. Context/timing readiness and closed participation
gates defer useful interventions. Clarification requires ask_question authority.

Speaking recommendations require exact matching action and scope plus independent
access and disclosure allows when knowledge or recipients are involved. Unknown or
denied authority remains silent; escalation outcomes request local principal review.
Each decision retains the request and evidence references, candidate, policy,
mission progress, gate result, rationale and linked Authority Ledger sequence/hash.
The existing hash-chained local ledger stores participation decisions; append failure
throws instead of returning an unaudited recommendation.

## Decisions and intentional omissions

This is a decision-only host API, not an MCP/model authorization tool. No speech,
network contact, external escalation, automatic attendance or dashboard is added.
All decisions explicitly report delivery as not attempted. Models may suggest a
kind and mission outcome; trusted hosts own progress and runtime/identity checks.
Outcome relevance uses exact objective/desired-outcome membership. Hosts interpret
meeting evidence into ready/already-addressed/completed state; the engine does not
infer semantic usefulness from untrusted text. This conservative policy can be
extended without changing capture, evidence or authorization boundaries.

Recommendations are not execution tokens. A future participant must invoke the
Phase 16 operation boundary with the same exact request, independently checking
current attendance, identity and authorization at the actual side-effect boundary.
Local escalation recommendations do not authorize disclosure to a principal or
another recipient. Consent, capture and immutable raw evidence paths are unchanged.

## Tests run

- `node --check mcp-server/index.js` — passed.
- `node daemon/watch.js --selftest` — passed.
- `node --test tests/*.test.js` — 95 passed.
- `node --check mcp-server/participation-engine.js` — passed.
- `npm pack --dry-run --json` — passed, new module and types included.
- `git diff --check` — passed.
- Focused Phase 17 suite rerun after adding decision-append failure coverage — passed.

Tests cover all seven decisions, provenance linkage, quiet behavior despite allowed
authority, progress/relevance/timing, nonliteral identity gate results, exact action,
independent disclosure/access scope, principal-required authority, revocation,
malformed state, hostile suggestion fields and unavailable audit storage.

## Known debt and risks

Trusted hosts must faithfully bind progress and participation callbacks to the exact
meeting and current mission. Snapshot decisions can become stale; dispatch must
recheck. No production participant adapter or principal approval receipts are added.
Existing ledger owner/tail anchoring and production safety bridge debt remain.
No live macOS capture testing was needed for this portable decision-only change.
Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and Phase 16 handoff;
CLAUDE.md was already deleted, so read its HEAD version and preserved that deletion.

## Files changed

- `mcp-server/participation-engine.js`
- `mcp-server/participation-engine.d.ts`
- `tests/phase17-participation.test.js`
- `package.json`
- `docs/HANDOFF_PHASE_17.md`

## Next action

Implement scoped principal approval receipts and supervised participation adapters
in subsequent phases, preserving recommendation/authorization/delivery separation.
