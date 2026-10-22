# Phase 2 handoff: meeting manifest

## Implementation summary

Added schema version 1 at `recordings/meetey-<epoch>.meeting.json`. Both
production Node recording entry points (MCP and watcher) commit this sidecar
before spawning capture. Failure to commit refuses that start. Once capture is
running, metadata failures are logged and cannot stop capture or transcription.
WAV, frame index/JPEG, Whisper JSON and markdown remain usable independently.

Reviewed README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and
docs/HANDOFF_PHASE_1.md. Read CLAUDE.md with `git show HEAD:CLAUDE.md` because
its pre-existing working-tree deletion remains outside this change.

## Schema and decisions

- `schemaVersion: 1` is explicit. Unsupported versions, malformed JSON and
  mismatched filename identities are reported by library discovery and preserved;
  no implicit migration or destructive repair takes place.
- `meetingId` retains existing numeric session IDs and flat filenames.
  `identity` identifies Meetey as a local recorder with no delegated attendee.
- `lifecycle` holds starting, recording, completed, interrupted or failed plus a
  reason. Recording is set on the capture binary's start message. Exit status
  determines completion/interruption; spawn errors set failed.
- `source` holds entry point, app bundle ID, optional label, display and window
  hints. Scope accurately says app on selected display; a window hint is not
  isolation. It describes the request, not proof of actual resolved display.
- `captureMode` separates audio and audio_screen. `timestamps` holds created,
  updated, requested start and stop times as ISO strings. Requested start is not
  the first sample time. Unknown interruption end times stay null.
- `artifacts` holds raw audio and optional frames-directory references.
  `derivedObjects` holds local Whisper JSON and generated transcript references,
  their input filenames and producer/model information. Frame-level offsets and
  OCR provenance continue to live in the independently readable frame index.
- `provenance` records capture request mechanism, completion and observed
  interruption. It is descriptive metadata, never an authority or consent receipt.
  No manifest field grants access, disclosure or action permission.
- References are sibling-relative, validated against path traversal. Manifests
  travel with their recordings directory without machine-specific absolute paths.
- Writers create an exclusive, private 0600 temporary sibling, fsync its content,
  rename it over the destination, and fsync the directory. Readers see committed
  old or new JSON. Inert leftover temporary files are ignored, never promoted.
  A directory-sync failure after rename may report failure with new JSON already
  visible; raw evidence remains untouched.
- The library exposes manifest metadata and referenced available files while
  retaining existing filename/front-matter matching for old or missing references.
  Manifest timestamps and capture mode take precedence. Missing files do not
  remove the meeting. Normal deletion previews include the manifest sidecar.
- Reading stale PID state marks a starting/recording manifest interrupted, without
  inventing a stop time or overwriting a terminal state. It does not repair WAVs.

## Tests run

All passed:

- `node --check mcp-server/index.js`
- `node daemon/watch.js --selftest`
- `npm run test:baseline` (six tests)
- `npm run test:manifest` (four tests)
- `git diff --check`

New tests use synthetic evidence in temporary directories. They cover both entry
point source values, fresh-process manifest reads, canonical library metadata,
duplicate identity rejection, failed replacement cleanup, orphaned temporary
JSON, invalid paths, unknown and malformed schema preservation, legacy fallback,
completion, stale PID recovery, derivation input chains and unchanged WAV/JSON.
Expected invalid-schema update failures emit diagnostics. No live capture,
TCC, launchd, power-loss simulation or native Swift test was run.

## Intentional omissions

No backfill of legacy meetings, cloud transcription, bot, dashboard, policy engine,
delegate participation or capture algorithm changes. Raw Swift command-line
capture and diagnostic --verify remain standalone evidence producers; this phase
integrates managed meeting recordings through MCP and watcher. No claim-level
provenance validator, cryptographic content identity, or schema-v2 migration.

Model-written notes and transcript renames remain discovered through legacy
front matter/filename joins; they are not automatically registered in the manifest.
Do not treat those references as an immutable derivation graph yet.

## Invariants and known debt

Local capture/transcription, explicit per-recording screen choice, recording
indicator behavior and deterministic dialog interpretation remain unchanged.
No identity impersonation, attendance, authority escalation, global autonomy,
or new network path was added. New metadata processing does not modify evidence.
Existing WAV header repair and call-end trimming still mean raw audio is not
strictly byte-immutable; this phase does not claim to fix that Phase 1 debt.

Existing PID reuse, nonexclusive cross-process start checks and timestamp-based ID
collisions remain debt. Manifest replacement is atomic, not a multiwriter
transaction: concurrent updates can lose metadata additions, although raw evidence
remains intact. No cross-process job queue was added. Missing active metadata can
leave lifecycle starting/recording until explicit reconciliation; scan is read-only.
Abrupt capture ending is recovered when the persisted active record is next read.
The single pending slot remains a compatibility convenience, not durable meeting
identity. Referenced model filenames are recorded without content hashes; cache
freshness still follows existing mtime behavior.

The portable JSON format does not make macOS capture a portable runtime.
Progressive delegation and access/disclosure/action boundaries remain future
architecture work; manifests do not implement or weaken those boundaries.
Existing misleading window-scope copy identified in Phase 1 remains a separate
correction task.

## Files changed

- mcp-server/meeting-manifest.js: schema validation, atomic writer, lifecycle and derivation operations.
- mcp-server/index.js: pre-start persistence, capture lifecycle, local ASR references.
- daemon/watch.js: same recording integration plus local ASR references.
- mcp-server/session-state.js: stale capture interruption metadata.
- mcp-server/transcript.js: derived transcript input reference.
- mcp-server/library.js: canonical manifest metadata with legacy fallback.
- package.json: shipped module and test:manifest command.
- tests/phase2-manifest.test.js: synthetic durability/compatibility fixtures.
- docs/HANDOFF_PHASE_2.md: implementation contract and handoff.

## Next action

Build on this versioned sidecar for the next evidence phase. Resolve immutable
original versus repaired/trimmed playback semantics, then add content-bound
provenance, serialized metadata updates and deterministic recovery/derivation jobs.
