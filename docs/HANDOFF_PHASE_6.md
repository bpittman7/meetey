# Phase 6 handoff: structured evidence retrieval

## Implementation summary

Added `retrieve_evidence` to MCP and a separately testable read-only retrieval
module. Filters combine with AND: meeting identity, inclusive UTC meeting dates,
evidence type, exact normalized speaker or action assignee, lexical topic phrase,
optional substring text, interpretation basis, action status, producer tool,
source path and inclusive meeting-relative millisecond ranges. Unknown dates,
participants and times do not match corresponding filters. Results retain full
evidence objects, rationale, transitive supporting objects, source hashes and JSON
selectors. Ordering is meeting identity then content identity, with bounded limit,
offset, total count and truncation. No model participates in filtering.

Manifest `derivedObjects` entries with `kind: evidence` select Phase 4 version 1
bundles. Each must be a regular local file, match the meeting identity and pass
graph, selector and current source-byte verification before any objects are
returned. Invalid bundles produce diagnostics, never unverified assertions.
Register bundles with the existing `registerDerivation` API. No bundle publication
or automatic extraction was added.

Without registered evidence bundles, retrieval imports existing selected audio's
`.json` Whisper sidecar and selected frame directory's `index.json` in memory.
No files are written. Absent sources are skipped; malformed sources produce
diagnostics. Registered but invalid bundles do not silently fall back.

Existing `search_recordings`, list/show/delete and legacy orphan discovery retain
their interfaces. Markdown-only meetings remain searchable with line references
through the original text primitive; prose is not promoted into typed decisions,
actions or attributed speech. Topic matching is explicitly a contiguous normalized
whole-word phrase in object text, not semantic topic classification. Participant
matching does not infer attendance from someone being mentioned in text.

Example: `retrieve_evidence` with
`{"type":"decision","topic":"API cutover","fromMs":1000,"toMs":60000}`
returns decisions whose supporting observations overlap that interval, with the
support and sources necessary to inspect the claim. `status` filters action
records and never executes an action.

## Decisions and invariants

Retrieval stays inside the existing local operator library boundary; metadata and
query fields grant no delegate access, disclosure or action authority. Unsupported
filters fail closed. Capture identity, explicit recording/attendance disclosure,
platform adapters and progressive delegation are unchanged. Raw evidence remains
local and immutable during retrieval. Assertions preserve observed/inferred basis
and provenance; `observed` remains a report of source content, not verified truth.
No new external transmissions or authority engine were introduced.

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and the Phase 5
handoff before implementation. CLAUDE.md was already deleted in the working tree;
read its committed HEAD version and left that deletion untouched.

## Tests run

- `node --check mcp-server/index.js` — passed.
- `node daemon/watch.js --selftest` — passed.
- `node --test tests/phase1-baseline.test.js tests/phase2-manifest.test.js tests/phase3-reconstruction.test.js tests/phase4-evidence.test.js tests/phase5-library.test.js tests/phase6-retrieval.test.js` — 32 passed.
- `git diff --check` — passed.

New regressions cover composed filters, transitive decision/action time and source
matching, inference rationale, exact participant and lexical topic matching,
unknown timing, stable pagination, invalid filters, mismatched identity, source
tampering, symlink bundles, read-only raw fallback and backward-compatible search.
No native capture or live transcription was required.

## Intentional omissions and known debt

No embeddings, vector database, semantic extraction, dashboard, cloud transcription,
meeting bot, policy engine or delegate execution. No persistent index/cache: scans
and source verification cost scales with local library size. Only manifest-linked
evidence bundles are discovered; arbitrary JSON files are not scanned for claims.
Current Whisper import preserves unknown speakers; exact participant retrieval
requires explicitly attributed validated objects or action assignees. Multiple
registered bundles can repeat source references; objects deduplicate by content ID
within a meeting. Filesystem reads are not transactional against concurrent writes.
Source verification establishes byte integrity, not producer trust or factual truth.

## Files changed

- mcp-server/retrieval.js — filters, verified bundle loading and raw fallback.
- mcp-server/index.js — MCP schema, discovery and dispatch.
- package.json — packaged module and retrieval test script.
- tests/phase6-retrieval.test.js — regression coverage.
- docs/HANDOFF_PHASE_6.md — implementation contract and handoff.

## Next action

Proceed to the Phase 7 evidence-system trust gate: validate retrieval and provenance
across recovery/relocation and define durable derivation publication before adding
delegate attendance or consequential use of retrieved claims.
