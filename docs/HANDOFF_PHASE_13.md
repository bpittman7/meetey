# Phase 13 handoff: Local Mac meeting adapter

## Implementation summary

Added host-only `LocalMacMeetingAdapter`, implementing the Phase 12 contract.
Discovery reuses the watcher's unchanged meeting patterns, normalized titles and
window/title identity through a shared side-effect-free module. Preparation checks
the actual discovery result. Enumeration refuses while shared active capture state
or this adapter's capture is live. Existing watcher exports remain compatible.

This adapter supports supervised attachment to an already open local meeting.
A required trusted `LocalMacPresence` bridge verifies attachment under the supplied
AI identity, actual visible identity/attendance disclosure, exact recording mode
disclosure, and detachment. There is no permissive default or receipt synthesized
from a local alert. Receipts bind meeting identity, presentation audit ID and mode;
recording receipts are consumed once. Failed or partial attachment remains subject
to retryable detach. Detach does not hang up the human operator's call.

Each authorized capture step launches the existing Swift binary with app scope,
mandatory menu bar indicator, AI display label, native stop-after, and app-exit
auto-stop. Screen remains explicit per step; screen-only fails closed because the
binary also captures audio. There is no window-scoped stream and no call-end
truncation flag. Step duration defaults to 30 seconds (host configurable 1–300).
Host watchdogs send SIGTERM at step duration +15 seconds and SIGKILL at +25 seconds;
completion waits for child close. Spawn/capture failures retain artifacts, mark
interruption and clear owned active state. A successful exit without audio bytes
is an error. Adapter leave can stop an in-flight child directly.

Existing manifests are written before launch with delegate identity, runtime run ID,
platform meeting ID, presentation audit ID and recording receipt provenance.
Independent numeric session IDs keep repeat steps separate in the existing flat
recordings library. Finalization retains raw audio and frames without rewriting
them. No derived claims are fabricated. Existing local transcription/evidence
processing remains available separately. Package files include the adapter, types,
and shared detection module; install/update already copy these directories.

## Decisions and integration contract

Construct in a trusted host with absolute local paths and a real presence bridge;
pass it to `DelegateRuntime` with trusted identity/mission stores and independent
synchronous authorization. The adapter itself grants no authority. Never expose
constructor injection, bridge callbacks or receipts to model-generated arguments.
The bridge must maintain the disclosed identity until detach, verify that identity
in the actual call before confirming attach, and complete within host deadlines.
Recording disclosure explains all target app audio and app-wide screen content on
the selected display, including other tabs/windows. A local menu label alone is
not evidence of participant-visible identity or consent.

The discovery identity identifies a local observation, not a durable provider call
ID. No window re-enumeration occurs during capture. Window recreation does not
terminate an app-scoped stream. A later preparation requires fresh discovery.
The host schedules bounded steps; these are separate evidence sessions, not a
promise of gapless multi-step capture.

## Intentional omissions

No autonomous call entry, UI automation, built-in participant-visible presence
verifier, unattended scheduler, new MCP tool, speech/actions, bot infrastructure,
dashboard, cloud transcription, or automatic derivation. No changes to Swift
capture mechanics, existing manual recording policy, watcher prompts or patterns.
No unattended attendance is enabled by shipping this adapter.

## Tests run

- `node --check mcp-server/index.js` — passed.
- `node --check mcp-server/local-mac-adapter.js` — passed.
- `node daemon/watch.js --selftest` — passed.
- `node --test tests/*.test.js` — 70 passed.
- `node --test tests/phase13-local-mac.test.js` — 8 passed after final capture-size check.
- `npm pack` into a temporary directory, extraction, packaged index syntax and
  packaged watcher self-test — passed; adapter inclusion verified.
- `git diff --check` — passed.

Tests use trusted fake presence and child-process seams. They cover receipt
rejection, independent runtime consent denial, context substitution, screen-only
denial, active-recording enumeration exclusion, partial attachment/detach retry,
in-flight stop, failed capture retention, raw byte preservation through finalize,
and manifest provenance. They do not validate native WAV encoding or macOS UI.

## Known debt and risks

Real ScreenCaptureKit capture, TCC permissions, menu bar display and provider-visible
disclosure require an interactive Mac integration test; none was performed here.
A production presence bridge must be supplied and verified before real attendance.
It is a trusted boundary, not an authorization substitute.

Phase 12's runtime busy guard still prevents concurrent runtime leave while an
adapter promise is pending. Native capture is bounded by this adapter's watchdog;
hung presence callbacks still need host deadlines and runtime cancellation before
the Phase 14 unattended trust gate. OS termination latency is outside Node's control.

Existing shared active state uses a liveness file, not an atomic cross-process
capture acquisition protocol. The adapter checks it and publishes its capture,
but simultaneous manual/watcher/adapter starts retain the existing race. Hosts
must serialize starts; an atomic protocol across all entry points is follow-up
work before unattended deployment. Abrupt host death relies on native stop-after,
recoverable Swift WAV writing and stale-state reconciliation. Metadata completion
uses existing best-effort manifest updates; raw artifacts remain recoverable if
metadata persistence fails. No automatic restart/replay executor is added.

## Files changed

- `mcp-server/local-mac-adapter.js`
- `mcp-server/local-mac-adapter.d.ts`
- `mcp-server/meeting-detection.js`
- `daemon/watch.js`
- `tests/phase13-local-mac.test.js`
- `package.json`
- `docs/HANDOFF_PHASE_13.md`

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and Phase 12
handoff. CLAUDE.md was already deleted in the working tree; read its committed
HEAD version and preserved that pre-existing deletion.

## Next action

Before the Phase 14 unattended trust gate, verify a real supervised presence bridge
and native bounded capture on macOS, implement runtime cancellation for hung
adapter callbacks, and resolve cross-process start serialization. Confirm that
provider-visible AI identity and exact recording disclosures persist through window
replacement and permission failures while raw evidence remains recoverable.
