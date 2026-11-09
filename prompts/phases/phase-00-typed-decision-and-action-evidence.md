# Phase 0: Typed decision and action evidence

## Objective

Add a register_typed_evidence MCP tool that reads one meeting's notes and its whisper transcript (.wav.json), derives typed decision and action_item entries, registers them in the existing evidence bundle format, and makes reason_across_meetings return them for that meeting.

Inputs are the notes Meetey already writes (skill/SKILL.md): bullets under `### Key Decisions` in the form `- **[mm:ss]** text`, and under `### Action Items` in the form `- [ ] **[mm:ss]** text — owner · due`. Matching rule, exact: an item matches the whisper segment whose [start, end) contains the item's [mm:ss] offset. An item with no timestamp, or whose timestamp no segment contains, is dropped and reported with the reason `no_timestamp` or `no_segment`; nothing is guessed. Each entry's citation is {transcript_path, transcript_sha256 (SHA-256 of the .wav.json bytes), segment_index, start, end}. Registration is explicit (the tool is called); nothing runs automatically at capture time. No model call, no network.

tests/typed-evidence.test.js must include these named tests, each with real assertions: `derives decisions and action items with segment citations`, `drops items without a timestamp or containing segment and reports why`, `citation sha256 matches the transcript bytes`, `reason_across_meetings returns the registered items as a timeline`, `meetings without typed evidence are unchanged`. The existing retrieval, reasoning and evidence tests also run as gates and this phase may not edit them.

## Implements

- **D-1**: The next roadmap writes decisions and action items as typed evidence from each meeting's notes into the existing evidence bundle format, so reason_across_meetings returns real timelines. Speaker attribution stays out of scope.

## Constraints

Read `docs/PRODUCT_THESIS.md`, `docs/ARCHITECTURE_PRINCIPLES.md` and `docs/DISCOVERY_DECISIONS.md` first. Keep every invariant in `build.yaml`. Change only these paths:

- `mcp-server/`
- `tests/typed-evidence.test.js`
- `docs/HANDOFF_PHASE_0.md`

## Acceptance

- `docs/HANDOFF_PHASE_0.md` exists.
- `tests/typed-evidence.test.js` exists.
- `node --check mcp-server/index.js` exits 0, sandboxed with no network.
- `node daemon/watch.js --selftest` exits 0, sandboxed with no network.
- `node --test tests/typed-evidence.test.js` exits 0, sandboxed with no network.
- `node --test tests/phase4-evidence.test.js` exits 0, sandboxed with no network.
- `node --test tests/phase6-retrieval.test.js` exits 0, sandboxed with no network.
- `node --test tests/phase7-reasoning.test.js` exits 0, sandboxed with no network.
- The reviewer checks these invariants: local_first_evidence, explicit_delegate_identity, immutable_raw_evidence, provenance_backed_derivations, access_disclosure_action_separation, deterministic_authority, fail_closed_unknown_authority, portable_meeting_runtime, progressive_delegation.
- `docs/HANDOFF_PHASE_0.md` records the summary, tests, decisions, known debt and the next action.
