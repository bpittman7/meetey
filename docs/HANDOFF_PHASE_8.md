# Phase 8 handoff: Meeting Mission schema

## Implementation summary

Added the portable version 1 `MeetingMission` model, TypeScript declarations,
strict runtime validation and a safe observer constructor in
`mcp-server/meeting-mission.js`. It covers objective, desired outcomes, ordered
agenda, delegate identity, knowledge scope, disclosure scope, authority envelope,
escalation policy and meeting policy. Package distribution includes both files.

Mission describes why Meetey attends; the existing manifest describes what
happened. Neither existing manifests nor raw evidence are changed. Legacy
recordings do not require a mission. This module performs no I/O or model calls.

## Decisions

`schemaVersion` selects the contract; positive integer `revision` identifies
intent revisions under a caller-supplied `missionId`. Unknown versions, fields,
policy values and action types are rejected. Lists of scope strings are exact
opaque identifiers, with no glob expansion; the wildcard `*` is rejected.
Empty lists mean no grants. Desired outcomes and agenda text never grant rights.

Delegate identity includes separate delegate/principal identifiers, a display
name and explicit disclosure text. Attendance disclosure is mandatory; recording
still requires per-meeting consent and screen capture per-meeting opt-in.
These are requirements, never evidence that disclosure or consent occurred.

Knowledge resources grant no disclosure or action. Disclosure grants name one
known resource and explicit recipients. Actions independently name a supported
action, exact scope identifiers and approval requirement. Default authority is
always deny. Observer missions cannot contain actions; supervised missions
require principal approval; scoped delegates can describe preauthorized actions.
Unknown authority and conflicts can only deny or escalate; escalation requires
a contact and is never an approval. These structures describe requested intent,
not authenticated grants. A future deterministic policy boundary must bind them
to trusted principal approval, runtime context and evidence before execution.

## Intentional omissions and known debt

No attendance, bot, platform adapter, cloud service, dashboard, recording changes,
mission persistence, MCP mutation tool, authorization executor or automatic
migration. No resource resolver, recipient authentication, expiry, revocation or
approval ledger. Human-readable disclosure cannot prove truthful delivery.
No global autonomy switch. Progressive delegation is described per mission and
must be enforced by a future runtime. Existing evidence integrity and provenance
paths remain unchanged; mission intent is not a derived factual claim.

## Tests run

- `node --check mcp-server/index.js` — passed.
- `node daemon/watch.js --selftest` — passed.
- `node --test tests/*.test.js` — 38 passed.
- `git diff --check` — passed.

New tests exercise portable JSON round trips, deny defaults, version rejection,
unknown fields and authority, identity separation, mandatory disclosure/consent,
independent permission dimensions, escalation contact requirements and progressive
participation constraints.

## Files changed

- `mcp-server/meeting-mission.js`
- `mcp-server/meeting-mission.d.ts`
- `tests/phase8-mission.test.js`
- `package.json`
- `docs/HANDOFF_PHASE_8.md`

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and the Phase 7
handoff. CLAUDE.md was already deleted in the working tree; read its committed
HEAD version and preserved that deletion.

## Next action

Design trusted mission approval and runtime policy evaluation before introducing
attendance or action execution. Bind requests to immutable mission revisions,
principal approvals, explicit disclosure/consent evidence and replayable policy
decisions. Validation alone must never authorize participation.
