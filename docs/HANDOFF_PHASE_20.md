# Phase 20 handoff: Meeting class policies

## Implementation summary

Added reusable, versioned meeting class templates with mission defaults for intent,
knowledge, disclosure, actions, escalation and participation. Instantiation returns
a mission candidate containing a cloned class snapshot. Existing mission validation
enforces narrowing on every validation, including authority evaluation and ledger
reads. Mission approval hashes include the complete snapshot. Ledger modification
cannot remove or replace a bound class; changing classes requires a new mission
and the normal authenticated review and approval lifecycle.

## Decisions

Resource, recipient, action and scope identifiers use exact matching. Meetings may
remove grants, require principal approval instead of preauthorization, reduce
participation, or change escalation to deny. Identity stays fixed to the template;
consent and attendance disclosure retain existing required values. Contacts may
only stay the same or be removed when the resulting mission remains valid.
Conflicting overlapping approval grants are rejected in classes, preventing grant
removal from accidentally changing conflict denial into permission or escalation.
Intent, agenda and outcomes may be customized but never grant authority.

The class snapshot is immutable within a mission lineage. Later template changes
do not retroactively alter meetings. Existing missions without classes remain valid.
Templates and snapshots are policy data, not authenticated approval or execution
tokens. Access, disclosure and actions remain independently authorized.

## Intentional omissions and known debt

No dashboard, automatic class assignment, template registry, MCP mutation tool,
transport, adapter, recording defaults or model authority was added. Trusted hosts
persist and select templates; current local storage trust limitations still apply.
Template revisions and migrations require host management. Class snapshots increase
mission storage size. Raw evidence, provenance and capture behavior are unchanged.

## Tests run

- `node --check mcp-server/index.js` — passed.
- `node daemon/watch.js --selftest` — passed.
- `node --test tests/phase20-classes.test.js` — passed (4 tests).
- `node --test tests/*.test.js` — passed (106 tests).
- `git diff --check` — passed.

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and the phase 19
handoff. CLAUDE.md was already deleted in the working tree; read its HEAD version
and preserved the deletion.

## Files changed

- mcp-server/meeting-class.js
- mcp-server/meeting-class.d.ts
- mcp-server/meeting-mission.js
- mcp-server/meeting-mission.d.ts
- mcp-server/mission-approval.js
- tests/phase20-classes.test.js
- package.json
- docs/HANDOFF_PHASE_20.md

## Next action

Integrate trusted host template selection and storage using explicit class revisions,
then submit instantiated missions through existing principal review and approval.
