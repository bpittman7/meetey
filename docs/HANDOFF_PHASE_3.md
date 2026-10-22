# Phase 3 handoff: legacy reconstruction

## Implementation summary

`node cli/index.js reconstruct [directory]` previews deterministic reconstruction;
`--write` publishes missing sidecars. The default directory is ~/.meetey/recordings.
Library scans remain read-only. Existing manifests, including invalid versions,
are preserved. Publication uses a flushed private temporary file and exclusive
hard link, then directory fsync; concurrent creation cannot overwrite a sidecar.
Temporary files are never promoted by discovery.

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and
docs/HANDOFF_PHASE_2.md before implementation. CLAUDE.md was read from HEAD
because its pre-existing working-tree deletion is outside this phase.

## Decisions

Schema 1 now explicitly recognizes reconstruction method legacy-v1. Capture
times, lifecycle, mode and source remain unknown instead of being inferred from
filesystem dates or session numbers. Library dates retain the existing front matter
and session-ID fallback, labeled by `dateBasis` as `front_matter_claim` or
`session_id`; capture manifests use `manifest`. These library dates do not assert
verified capture times. Frame presence remains visible without asserting capture consent.
Session filenames, flat front matter session claims, and notes/transcript sibling
names supply associations. Conflicting identities or multiple files of the same
kind block reconstruction for that identity. Unresolved markdown and symlinks
are reported. Session-bound WAV, Whisper JSON, frames, notes and transcripts can
each establish an incomplete record independently.

Front matter is retained as an unverified claim with its source filename.
Association provenance records its mechanism. Derivative inputs and producers
remain unknown for reconstructed associations; association does not assert a verified derivation chain.
Later registered derivations may supply validated sibling input references and a
producer, and update `updatedAt`. Original capture timestamps, lifecycle and source
remain unknown. Capture lifecycle updates remain rejected for reconstructed records.
Deletion with `keepNotes` preserves the manifest and its provenance, including
references to removed artifacts; library scans only expose files still present.
Manifest-backed frame entries retain their file count.
No evidence file, frame index or markdown is rewritten, renamed or deleted.
Repeated previews are equivalent; repeated writes preserve the committed bytes.
Identity remains Meetey local recorder, with no delegate or authority grant.
Access, disclosure and action remain separate and no new permission is inferred.

## Tests run

Passed: `node --check mcp-server/index.js`; `node daemon/watch.js --selftest`;
`node --test tests/phase3-reconstruction.test.js tests/phase2-manifest.test.js tests/phase1-baseline.test.js`
(17 tests); `git diff --check`.
Fixtures cover repeatability, raw-byte preservation, missing audio, malformed
Whisper/frame index preservation, renamed markdown, conflicts, orphans, unsupported
sidecars, filename-only transcripts, equivalent fresh directories, symlink reporting,
duplicate kinds, a sidecar created immediately before exclusive publication,
verified derivation registration, keep-notes provenance retention, frame counts,
and date-scoped list/get parity before and after publication.
No live capture or native Swift testing.

## Intentional omissions and known debt

No automatic backfill during scans, arbitrary identity invention for orphan
markdown, content interpretation, full YAML parser, WAV repair, cloud service,
dashboard, bot or delegated attendance. Frame directories are referenced intact;
their contents are not interpreted or validated. Existing flat front matter
parser limitations remain. No hashes or verified claim-level provenance are added.
Existing sidecars are never refreshed when more legacy evidence arrives; review
the preview and evidence manually. Hard-link publication requires local filesystem
support; failures are reported per meeting. Directory fsync can fail after a
manifest is already visible. Existing capture mutation and multiwriter update
debt from Phase 2 remains. Portable references do not make macOS capture portable.

## Files changed

- mcp-server/legacy-reconstruction.js: discovery, provenance, preview and publication.
- mcp-server/meeting-manifest.js: explicit unknown reconstruction schema form.
- mcp-server/library.js: labeled legacy dates, independent frame availability/counts, and keep-notes manifest retention.
- cli/index.js: reconstruct command and help.
- package.json: shipped module and reconstruction test script.
- tests/phase3-reconstruction.test.js: reconstruction regression fixtures.
- docs/HANDOFF_PHASE_3.md: this handoff.

## Next action

Build content-bound provenance and serialized derivation/recovery jobs on these
explicit associations; retain uncertainty until evidence supports stronger claims.
