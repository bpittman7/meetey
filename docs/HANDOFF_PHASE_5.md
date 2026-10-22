# Phase 5 handoff: manifest-first library

## Implementation summary

The library reads committed, validated meeting manifests before joining legacy
WAVs, frame directories and markdown. Existing manifest references select files;
the compatibility scan fills missing kinds when references are absent or stale.
Invalid, partial, unsupported and identity-mismatched sidecars remain visible
with diagnostics, while their legacy evidence remains discoverable. Temporary
sidecars remain inert. Scanning never writes manifests or reconstructs them on disk.

Manifest-linked markdown is associated before front matter and filename guesses.
A linked transcript no longer appears again as an orphan; genuine orphan
transcripts remain searchable. Selected notes supply title, duration, quality and
model even with a nonstandard extension. Capture manifests retain authoritative
start dates; reconstructed manifests retain front-matter/session date fallback.
Frame counts and truncation come from the selected frame directory, including
manifest-linked directories whose names differ from legacy conventions.

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and the Phase 4
handoff. Read CLAUDE.md from HEAD because its pre-existing working-tree deletion
remains outside this phase and was left untouched.

## Decisions and intentional contract changes

- List/show/search filters, timestamped search results, date disambiguation and
  orphan identifiers retain their existing interfaces. No manifest migration is
  required. All paths remain relative in manifests and resolve after relocation.
- Valid existing manifest references take precedence over conflicting legacy
  associations. Missing references permit per-kind fallback rather than hiding
  the whole meeting. Human metadata is read from the selected notes, not from an
  unrelated legacy candidate. Manifest source labels are not invented note titles.
- A surviving frame directory sets `hasVideo` even if the manifest says audio.
  This intentionally prevents stale capture metadata from concealing evidence
  through video filters. `captureMode` still reports the manifest's actual claim.
- Directory entries are sorted by filename for deterministic fallback. When
  multiple unmanifested candidates supply the same kind, the first filename wins;
  this replaces dependence on filesystem enumeration order. The singular-file
  library interface remains unchanged; ambiguity resolution is future work.
- Manifest references must resolve to regular files or actual frame directories.
  Symlinks and wrong filesystem types are ignored; nested symlinks are not counted
  or followed for frame size, and a symlinked frame index is not read. This is an
  intentional tightening of earlier reference handling.
- Two valid manifests claiming the same existing library file receive conflict
  diagnostics. Deletion is blocked for both identities, even with confirmation,
  until the conflict is resolved. Read association is deterministic by manifest
  filename order. No manifest content is treated as permission or instructions.
- Deletion remains dry-run by default and requires explicit `confirm: true`.
  `keepNotes` retains notes, transcript and the unchanged manifest for provenance.
  Full deletion removes the selected library files and manifest. No new deletion
  scope is inferred from arbitrary manifest kinds or derivation inputs.

## Tests run

Passed:

- `node --check mcp-server/index.js`
- `node daemon/watch.js --selftest`
- `node --test tests/phase1-baseline.test.js tests/phase2-manifest.test.js tests/phase3-reconstruction.test.js tests/phase4-evidence.test.js tests/phase5-library.test.js` — 28 tests
- `git diff --check`

Six new regression tests cover manifest-selected files and metadata, relocation,
search deduplication and genuine orphans, missing/stale/partial/unknown/mismatched
sidecars, inert temporary files, deletion preview and both confirmed modes,
symlinks, wrong filesystem types and conflicting manifest ownership. Existing
reconstruction date and provenance compatibility tests remain green. No native
Swift build, live capture or transcription was needed for this JavaScript change.

## Intentional omissions and known debt

No dashboard, cloud transcription, meeting bot, new capture/attendance behavior,
automatic reconstruction, evidence import, policy engine or delegated execution.
Capture identity and disclosure remain explicit and unchanged. Local raw evidence
is never modified by scanning. Retained manifests preserve provenance, including
references to raw files intentionally deleted with `keepNotes`. Access, disclosure
and action permissions remain separate; metadata supplies no authority. Unknown
delegate authority still grants nothing. Progressive delegation and portable
platform boundaries remain unchanged.

The library still exposes one selected file per kind. Alternate candidates and
arbitrary derivations are not new searchable surfaces. Whisper JSON and evidence
bundles are not added to deletion targets; this preserves existing deletion scope.
Raw sidecars alone without a recognized recording or manifest retain the existing
discovery limitation. Scans still inspect legacy entries to find evidence missing
from manifests; this is not an index cache or performance optimization.

Files can change between scan, read, preview and deletion; these operations are
not transactional snapshots against a hostile filesystem writer. The shared-file
guard detects validated manifest claims for supported library kinds, not every
possible markdown or unknown-schema claim. Manifest schema hardening, multiwriter
serialization, raw WAV repair/trimming debt and durable derivation jobs remain
outside this phase. Hash integrity verification is still provided by the evidence
module, not inferred merely from a manifest reference.

## Files changed

- mcp-server/library.js — manifest-first selection, fallback, metadata, safe file
  types, frame discovery and shared-reference deletion guard.
- tests/phase5-library.test.js — manifest-first library regressions.
- package.json — `test:library` command.
- docs/HANDOFF_PHASE_5.md — implementation and handoff.

## Next action

Continue the evidence foundation with serialized derivation/recovery jobs and
durable publication. Preserve raw evidence, record verified producer/input
lineage, and verify source bytes before consequential use of derived assertions.
