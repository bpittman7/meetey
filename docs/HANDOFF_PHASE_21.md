# Phase 21 handoff: Adaptive mission generation

## Implementation summary

Added the portable, local `generateMissionProposal` trusted host API. It combines
an explicitly selected versioned meeting class, participants, agenda, narrowing
overrides and authorized context requests. Agenda outcomes become desired mission
outcomes; disclosure recipients are intersected with the selected participants.
Prior evidence uses the existing `meetey` context adapter; explicit, calendar,
email, repository and knowledge inputs use the existing authorized adapter boundary.
Each available context item produces a proposed evidence review step tied to the
agenda, with access decision ID and original provenance. Missing context remains
visible rather than being interpreted as absence of evidence.

The result contains a proposed mission, exact mission binding, context snapshot,
provenance basis, review plan and readable explanation of outcome, requested
access, disclosure, actions, identity, participation and consent requirements.
It performs no writes, uploads, attendance, recording, approval or actions.
The existing authenticated ledger accepts its mission as a draft and continues
to require review and exact approval. Access never implies disclosure or action.

## Usage and decisions

Trusted hosts import `generateMissionProposal` from
`mcp-server/mission-generation.js` and supply `meetingClass`, `missionId`,
`participants`, optional `agenda` and narrowing `overrides`, plus `requests`,
`adapters` and an independent `authorize` callback as used by
`assembleMissionContext`. An authorization callback is required even for empty
context requests. Resource identifiers and participant identifiers match exactly.
Participants are host selections, not authenticated identities or attendance grants.

The host presents `explanation`, `reviewPlan` and the full mission for review,
then uses `ledger.create(proposal.mission, principalId)` and the existing review
and approval transitions. The returned status is always `proposed`. Proposal
metadata is explanatory data, never an authorization token. The mission binding
covers the mission and class snapshot, not the separate context/review plan.
Hosts must retain the complete proposal when they need replay of its reasoning.

Deterministic generation avoids interpreting source text as policy. Context
contributes provenance-backed review steps, not inferred facts, commitments or
new grants. Class defaults remain the authority ceiling; host overrides must
narrow it. Consent and identity are preserved by existing mission validation.
Inputs are snapshotted before asynchronous reads; callers receive detached data.

## Intentional omissions and known debt

No model inference, automatic class assignment, template registry, persistence,
MCP mutation surface, dashboard, cloud transcription or meeting bot was added.
This phase provides deterministic evidence review proposals rather than semantic
extraction of new objectives from source text. Trusted hosts remain responsible
for adapter credentials, participant selection, local proposal retention and
displaying the review material. Local storage trust and nontransactional context
read limitations from earlier phases remain. A later model integration must
separately authorize uploads and validate all suggested policy against the class.

## Tests run

- `node --check mcp-server/index.js` — passed.
- `node daemon/watch.js --selftest` — passed.
- `node --test tests/phase21-generation.test.js` — passed (3 tests).
- `node --test tests/*.test.js` — passed (109 tests).
- `git diff --check` — passed.

Tests cover deterministic detached proposals, injection-like source text,
provenance and agenda review steps, independent grants, narrowed recipients,
unavailable/denied/unknown context, rejected broadening, malformed inputs and the
existing draft/review/approval attendance gate.

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and the phase 20
handoff. CLAUDE.md was already deleted in the working tree; read its HEAD version
and preserved that deletion.

## Files changed

- mcp-server/mission-generation.js
- mcp-server/mission-generation.d.ts
- tests/phase21-generation.test.js
- package.json
- docs/HANDOFF_PHASE_21.md

## Next action

Integrate this host API with explicit template selection and a principal review
surface, retaining the complete proposal locally alongside the approved mission.
