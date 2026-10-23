# Phase 18 handoff: Voice runtime

## Implementation summary

Added a portable, provider-neutral trusted-host voice API with local synthesis,
explicit delegate/principal identity, bound output routes, turn exclusion,
speaking state, cancellation and barge-in. Speech generation receives only text,
identity and cancellation, never reasoning tools or authority. Output routes can
target a meeting microphone or local speaker without touching capture evidence.
There is no implicit microphone selection or live microphone capture.

Every delivery uses the Phase 16 operation boundary to re-evaluate action,
access and disclosure after asynchronous synthesis. Exact speech text, digest,
identity, route and request must also pass host-owned approval and current
participation checks. Recommendations are never execution tokens. Audit records
link dispatch to authority sequence/hash and generated audio digest; generation,
completion and interruption remain distinct from raw meeting evidence.
Audit failure prevents dispatch. No evidence file is rewritten.

## Decisions and intentional omissions

This is a host API, not an MCP/model tool or automatic participant. Only local
providers are accepted. No vendor SDK, network synthesis, cloud transcription,
voice cloning, bot, dashboard, device enumeration or production audio adapter is
added. Host adapters agree on audio encoding; the runtime transports nonempty
bytes and does not infer PCM format. No queue or automatic retry can speak later
under stale intent. Busy turns fail; interruption discards late synthesis results.

The trusted host must authenticate the exact meeting and acknowledged identity
in participation, and approve the exact text/route/request binding. The route ID
must refer to the intended output endpoint, including meeting microphone routing.
Host callbacks must return literal synchronous true. Speech requires explicit
recipients and an answer_question, ask_question or propose action with scoped
authority. Synthesis itself grants no permission to transmit speech.

Route write must begin output synchronously, honor AbortSignal, and resolve only
after playback drains. Route stop must synchronously mute and flush all buffered
output; failure faults the runtime and blocks future speech. A host must interrupt
on attendance loss, identity/disclosure changes, authority revocation, route loss
or turn events during playback. The runtime cannot discover these events itself.
Close permanently prevents new speech. Other-speaker state never starts capture.

## Tests run

- `node --check mcp-server/index.js` — passed.
- `node daemon/watch.js --selftest` — passed.
- `node --test tests/*.test.js` — passed (101 tests after final coverage addition).
- `node --check mcp-server/voice-runtime.js` — passed.
- `npm pack --dry-run --json` — passed; runtime and types included.
- `git diff --check` — passed.

Coverage includes independent permissions, escalation, revocation during synthesis,
nonliteral gates, exact text approval, audit failure, overlap, barge-in, late audio,
playback interruption, failed mute, identity requirements and closed runtimes.

## Known debt

No live audio device testing or production adapter is included. Trusted adapter
contracts require integration validation before actual meeting transmission.
Playback revocation depends on a host safety/event bridge. Generated audio is
transient; its digest and delivery intent are audited locally, but this phase does
not persist a replayable speech audio artifact. Local audit includes speech text
and inherits the existing ledger's access and retention policy. Existing ledger
anchoring and principal approval receipt debt remain.

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and the Phase 17
handoff before implementation. CLAUDE.md was already deleted in the worktree;
read its HEAD version and preserved the existing deletion.

## Files changed

- `mcp-server/voice-runtime.js`
- `mcp-server/voice-runtime.d.ts`
- `tests/phase18-voice.test.js`
- `package.json`
- `docs/HANDOFF_PHASE_18.md`

## Next action

Implement Phase 19 supervised participation with scoped principal approvals and
production adapters that prove disclosure, route binding, synchronous mute and
continuous revocation handling before enabling real meeting speech.
