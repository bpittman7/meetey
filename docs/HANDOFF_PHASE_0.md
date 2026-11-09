# Phase 0 handoff

Implemented explicit MCP tool `register_typed_evidence`. Supply `meetingId`, with optional recordings-relative `notesPath` and `transcriptPath`; defaults select library notes and `<meetingId>.wav.json`. An existing meeting manifest is required. Registration writes an atomic `<meetingId>.typed-evidence.json` bundle and registers it as evidence in the existing manifest. It never runs during capture.

Only bullets in the exact Key Decisions and Action Items sections are considered. Timestamp matching uses start <= offset < end, with the first containing segment in source order selected for overlaps. Missing timestamps and unmatched offsets are reported as `no_timestamp` and `no_segment`. No semantic matching, speaker attribution, model calls or network requests occur.

Action items map to the existing bundle `action` type, retaining assignee, due text and recorded status; unchecked items are committed records, not authorization to execute. Decisions use `decision`. Every typed object has a citation containing the portable transcript path, SHA-256 of exact transcript bytes, segment index and start/end in seconds. Whisper.cpp millisecond offsets and Whisper seconds-based start/end are supported. Notes and transcript source hashes are retained in provenance; later changes fail verification. Raw sources are not rewritten.

Reasoning's existing decision timeline and unresolved-action records consume these entries through verified retrieval. Transcript observations remain in the bundle so registering typed evidence preserves transcript retrieval. Other registered bundles remain registered. Existing meetings without registration retain their previous behavior.

## Validation

All six requested commands exited 0 in the provided execution environment:

- `node --check mcp-server/index.js`
- `node daemon/watch.js --selftest`
- `node --test tests/typed-evidence.test.js` (7 tests)
- `node --test tests/phase4-evidence.test.js` (5 tests)
- `node --test tests/phase6-retrieval.test.js` (4 tests)
- `node --test tests/phase7-reasoning.test.js` (3 tests)

Temporary test files used a workspace-local TMPDIR because the host restricts temporary-file creation elsewhere. An attempted explicit macOS network-denying sandbox run failed before execution with `sandbox_apply: Operation not permitted`. Therefore an additional OS-level no-network sandbox could not be verified here. The implementation and checks do not require network.

## Decisions and invariants

Local-only explicit derivation preserves local_first_evidence and immutable_raw_evidence. Content-addressed objects, source verification and validated segment citations preserve provenance_backed_derivations. Paths remain relative and symlinks/traversal are rejected, preserving portable_meeting_runtime. Registration changes no delegate identity, authority policy, participation runtime or action adapter. explicit_delegate_identity, access_disclosure_action_separation, deterministic_authority, fail_closed_unknown_authority and progressive_delegation therefore retain their existing boundaries; evidence grants no authority.

## Known debt and next action

Timestamp citations establish byte integrity and segment containment, not semantic truth of a note. Speaker attribution and semantic interpretation remain out of scope. Exact duplicate objects are deduplicated. Empty timestamped bullet bodies yield no evidence. Bundle publication and manifest registration are separate filesystem operations; a registration failure is reported and can leave an unregistered derived file, which an explicit retry repairs. Registration requires a manifest; legacy reconstruction is a separate existing workflow. As with existing retrieval, reads are not transactional snapshots.

Next action: rerun the listed gates in a host permitting an explicit network-denying sandbox, then review the MCP tool against a real meeting's local notes and transcript.
