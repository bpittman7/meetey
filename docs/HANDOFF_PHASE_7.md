# Phase 7 handoff: cross-meeting reasoning

## Implementation summary

Added the read-only MCP tool `reason_across_meetings`, backed by a separately
testable module. Optional `topic`, `since`, `until`, and `participant` filters use
Phase 6 deterministic retrieval semantics. For example,
`{"topic":"API cutover"}` returns matching verified evidence, a decision timeline,
repeated commitments, unresolved-as-recorded actions and completion records.
All retrieval pages are consumed; invalid bundles produce diagnostics and mark
the returned scope incomplete. Completeness means no retrieval diagnostics, not
that all real-world meetings or commitments are available.

Evidence preserves source hashes, JSON selectors, transitive supporting objects,
producer, observed/inferred basis and inference rationale. Derivations reference
meeting identity plus evidence object identity and publish their exact rules and
producer version separately from the evidence. Model inference is explicitly
withheld. These references resolve into the returned evidence array.

Decision evolution is a chronology of decision records by meeting UTC date;
same-day and unknown-date ordering does not establish temporal precedence.
Repeated commitments require committed status across distinct meetings with exact
normalized text and assignee and identical due value. Unknown assignees cannot
establish identity. Unresolved actions retain proposed, committed and unknown
status observations; completed observations are separate. Neither repetition nor
an old unresolved observation establishes present noncompletion.

## Decisions and invariants

This is the existing local operator library surface. Query fields and source
content grant no delegate authority, disclosure permission or action permission.
Unknown/unsupported query fields fail closed. No attendance, impersonation,
recording disclosure, runtime adapter, or progressive delegation behavior changes.
No raw evidence or derived bundles are written by reasoning. No external service
or model is invoked. Verification proves source byte integrity, not factual truth.
Backward-compatible retrieval and legacy markdown search remain available.

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and the Phase 6
handoff. CLAUDE.md was already deleted in the working tree; read its committed
HEAD version and preserved that deletion.

## Intentional omissions and known debt

No semantic task matching, inferred supersession, automated extraction, model
invocation, embeddings, dashboard, cloud transcription, bot or authority engine.
Different wording, owners or due values remain distinct. Input inferred records
can participate in deterministic grouping while retaining their explicit basis;
the grouping does not turn them into observed facts. Filters scope records, so
filtered results must not be treated as a complete task lifecycle. Missing typed
bundles are not synthesized from markdown. No durable publication API or cache
was added; existing manifest derivation registration remains the publication path.
Full evidence results may be large and each retrieval page rescans the library.
Reads are not transactional under concurrent writes. Semantic interpretation and
current task state require a separately designed, evidence-linked inference layer.

## Tests run

- `node --check mcp-server/index.js` — passed.
- `node daemon/watch.js --selftest` — passed.
- `node --test tests/*.test.js` — 35 passed.
- `git diff --check` — passed.

New tests cover distinct-meeting commitments, completed versus unresolved records,
unknown assignees, retained inference labels, reference resolution, filters and
invalid authority fields, source tampering, portable relocation, read-only source
bytes and histories exceeding the retrieval page size. No native capture needed.

## Files changed

- mcp-server/reasoning.js — deterministic reasoning and inspectable output.
- mcp-server/index.js — MCP discovery, schema and dispatch.
- package.json — package module and reasoning test script.
- tests/phase7-reasoning.test.js — regression tests.
- docs/HANDOFF_PHASE_7.md — implementation contract and handoff.

## Next action

Before Phase 8 attendance, define the explicit delegate identity/disclosure and
deterministic authority contracts. Keep semantic inference separate from source
verification and require provenance for any future lifecycle reconciliation.
