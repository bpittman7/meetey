# Phase 4 handoff: evidence object model

## Implementation summary

Added a versioned JSON evidence bundle and TypeScript discriminated union for
transcript segments, screen observations, claims, decisions, actions and questions.
Runtime validation rejects unsupported versions, unknown fields, invalid type
fields, missing support, duplicate IDs, missing graph references and cycles.
Content IDs hash canonical object fields including producer and provenance.
Each object requires a producer tool/version and nonempty provenance. Source
references contain a portable relative path, SHA-256 of exact bytes and a JSON
Pointer; object references resolve within the bundle. Every chain must terminate
in a source. Claims, decisions, actions and questions cannot omit provenance.

`importEvidence` deterministically reads both supported Whisper JSON shapes and
frame-index OCR without modifying any files. Unknown times and speakers remain
null; whitespace in source text is preserved. OCR-disabled, absent and empty OCR
produce no invented observation. Malformed inputs fail rather than being repaired.
Pointers retain original array indices even when empty text entries are skipped.

`node cli/index.js evidence meetey-123 /path/to/recordings meetey-123.wav.json meetey-123-frames/index.json`
exports JSON to stdout. Both source arguments are optional; use `-` for the
Whisper argument to export only OCR. Paths are relative to the supplied directory;
absolute paths, traversal and source symlinks are rejected. An empty bundle is
valid when there is no textual evidence. No scan or capture path invokes the
importer automatically. Existing manifest schema and notes remain compatible.

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and the Phase 3
handoff. CLAUDE.md was read from HEAD because its pre-existing working-tree
deletion is outside this phase; that deletion remains untouched.

## API and decisions

- `evidenceObject(fields)` constructs a content ID; construction alone is not
  validation. Call `validateEvidence` before consuming a constructed bundle.
- `validateEvidence(bundle)` checks structure and the complete support graph.
  `validateEvidence(bundle, {root})` additionally verifies source bytes, resolves
  selectors, and checks observation text and timing against the source record.
  The importer always runs this stronger validation. Relocation preserves IDs.
- `observed` means reported in source evidence, not independently verified truth.
  A transcript is a local recognizer's report, not proof the speaker said it
  correctly. OCR text is a report from the frame index, not a visual interpretation.
- `inferred` requires a nonempty rationale. An observed assertion cannot depend
  on an inferred object, including through an intermediate assertion. Semantic
  accuracy of a supported paraphrase still requires review; a hash authenticates
  bytes, not truth or interpretation. An observed label is never an authority grant.
- Actions have nullable assignee and due text, and an explicit proposed,
  committed, completed or unknown status. Due text is not normalized to an invented
  date. Status records a source-backed assertion and does not execute anything.
- Question provenance is mandatory as well: generated questions are inferred and
  explain their rationale. No automatic semantic extraction is introduced.
- Objects and bundles serialize with normal JSON; no new database, job queue,
  sidecar writer or manifest migration is required for this model phase.

## Tests run

Passed:

- `node --check mcp-server/index.js`
- `node daemon/watch.js --selftest`
- `node --test tests/phase1-baseline.test.js tests/phase2-manifest.test.js tests/phase3-reconstruction.test.js tests/phase4-evidence.test.js` (22 tests)
- `git diff --check`

New fixtures cover deterministic API/CLI export and JSON round trips, both Whisper
formats, unknown timing, all assertion types, mandatory provenance, inference
rationale and observed/inferred separation, invalid type/version/authority
fields, duplicate/missing references, path traversal, symlink rejection, changed
source hashes, invalid selectors, observation text/timing tampering, malformed
source preservation and OCR-disabled frames. Existing phase tests remain green.
No native Swift, live capture, model interpretation or TypeScript compiler run.

## Intentional omissions and known debt

No cloud transcription, dashboard, bot, attendance, delegated identity, policy
engine, authorization grants, auto extraction, markdown migration, visual frame
interpretation or model calls. Existing capture disclosure and per-recording
consent paths remain intact. Evidence content is data, not policy or instructions.
Access, disclosure and action remain separate; this model provides no permissions.
Progressive delegation and platform adapter boundaries are unchanged.

Source hashes bind Whisper JSON and OCR index bytes. They do not invent missing
lineage to audio, JPEGs, model weights or producer versions not recorded by older
capture paths. Image-only frames remain recoverable in the original frame index.
Revisits remain there too; this importer emits one OCR observation per entry.
Import producer identifies the adapter, not a guessed Whisper/OCR engine version.
Source files must be retained for byte verification. Validation without `root`
does not assert files exist or match; callers needing verification must supply it.
Hashing is integrity checking, not a signature or authenticated authorship.

Existing WAV header repair/call-end trimming and manifest multiwriter debt from
earlier phases remain. The new path is entirely read-only. File checks are not
a snapshot transaction against a hostile concurrent filesystem writer; stable
local inputs are expected, and later verification detects changed source bytes.
Bundles are not automatically discovered or persisted in the legacy library.

## Files changed

- mcp-server/evidence.js: content identities, validation, graph and source verification, import.
- mcp-server/evidence.d.ts: typed bundle, provenance and six object variants.
- cli/index.js: explicit read-only evidence export and help.
- package.json: shipped evidence modules and evidence test command.
- tests/phase4-evidence.test.js: evidence-model regressions.
- docs/HANDOFF_PHASE_4.md: implementation, decisions, omissions and handoff.

## Next action

Build serialized derivation/recovery jobs and durable bundle publication on this
model, preserving raw evidence and recording verified producer/input lineage.
Revalidate source bytes when loading derived assertions for consequential use.
