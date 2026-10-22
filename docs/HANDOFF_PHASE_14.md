# Phase 14 handoff: Unattended observer

## Implementation summary

Added the trusted host API `runUnattendedObserver`. It drives the existing portable
runtime through discovery, exact meeting preparation, join, identity and purpose
disclosure, a bounded number of observation steps, leave and finalization. Approved
observer missions with no action grants are mandatory. Each runtime gate uses the
trusted ledger and independently authorized identity. Mission approval does not
substitute for attendance, access, recording consent or screen consent. Authority
is checked again after asynchronous safety arming before entry.

No speech or commitment API is exposed. The approved mission objective is included
in the participant-visible disclosure. Existing identity and exact recording-mode
receipts remain mandatory. Host operations have deadlines and cancellation; total
attendance has a separate bounded expiry. Pending callbacks receive an AbortSignal.
Independent safety cleanup runs even if adapter entry, capture or leave hangs.
Unconfirmed cleanup always produces an interrupted handoff.

Each invocation writes to a private unique local run directory. The existing
runtime persists replayable authority and disclosure events. The immutable,
exclusively created, fsynced handoff records mission binding, meeting, capture mode,
completion/interruption, cleanup confirmation, runtime state, journal hashes and
local evidence hashes. Capturing steps must return recoverable file references.
References outside the real local evidence root, including symlink escapes, fail
closed. Raw files are read for hashing and never rewritten. No meeting claims or
invented decisions are produced; separate evidence processing supplies those.

## Decisions and integration contract

The host supplies the existing trusted identity/mission stores, independent
synchronous authorization, a portable adapter, and an independently verified
`ObserverSafety` bridge. These are construction-time dependencies, never model
tool arguments. `arm` must establish an external expiry lease that survives host
death, serialize capture across all entry points, disable microphone/camera,
maintain disclosed identity/purpose, and fence late callbacks after cancellation
or expiry. `stop` must stop capture and detach independently of pending adapter
operations and return literal true only after confirmation. Arm can partially
succeed, so even failed arm attempts receive independent cleanup.

Adapter attend returns `{evidence: [absoluteLocalFilePaths]}` for successful
capturing steps. Include raw artifacts and provenance manifests. Preserve all
partial artifacts on rejection. Evidence references are relative to the host's
evidence root; journal references are relative to the handoff directory. Hashes
support later integrity checks; they are not a signature or filesystem write lock.

The Phase 13 LocalMac adapter remains supervised. It does not provide a production
unattended safety bridge or return capture references and cannot be used unchanged
for this API. Shipping the runner does not authorize real unattended attendance.
This deliberately preserves the fail-closed boundary instead of treating local
alerts or an in-process timer as proof of safe platform presence.

## Intentional omissions

No new MCP tool, scheduler, autonomous UI automation, provider bot infrastructure,
dashboard, cloud transcription, speech or representational action. No change to
manual capture, watcher consent, native raw evidence, or supervised runtime APIs.
No built-in production safety bridge. No automatic meeting summary or external
handoff delivery. Failed adapters can leave partial raw evidence without returned
references; the local evidence library and runtime journal remain recovery paths.

## Tests run

- `node --check mcp-server/index.js` — passed.
- `node --check mcp-server/unattended-observer.js` — passed.
- `node daemon/watch.js --selftest` — passed.
- `node --test tests/*.test.js` — 81 passed.
- `node --test tests/phase14-observer.test.js` — 11 passed after final cancellation guard.
- `npm pack --dry-run --json` — passed; new runtime and declaration included.
- `git diff --check` — passed.

Phase 14 tests cover successful purpose disclosure and evidence hashing, raw byte
preservation, hung join cancellation, independent stop, revoked mission, identity
receipt rejection, separate recording and screen consent, missing safety bridge,
unknown arm receipt, pre-cancellation, hung cleanup reporting, out-of-root evidence,
missing capture evidence, total expiry and revocation during safety arming.
They use trusted fakes, not real platform presence or native capture.

## Known debt and risks

The unattended trust gate remains dependent on a production safety bridge tested
on a real Mac/provider. Cross-process start serialization and host-death detachment
are explicit bridge obligations, not implemented by the Phase 13 adapter. Promise
cancellation alone cannot prevent side effects from an uncooperative adapter;
verified external fencing is required. Real native capture, provider-visible
disclosure persistence, muted devices and OS-level expiry need integration tests.
Evidence hashing currently reads whole files; very large artifacts can delay the
event loop. External lease expiry must remain effective during these delays.
Revocation is rechecked at step boundaries; hosts must choose suitably short steps.
Handoff persistence failure propagates while leaving raw evidence and journal intact.

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md and the Phase 13
handoff. CLAUDE.md was already deleted in the working tree; read its HEAD version
and preserved that pre-existing deletion.

## Files changed

- `mcp-server/unattended-observer.js`
- `mcp-server/unattended-observer.d.ts`
- `tests/phase14-observer.test.js`
- `package.json`
- `docs/HANDOFF_PHASE_14.md`

## Next action

Implement and independently verify a real provider-specific safety bridge and
observer evidence receipts before enabling unattended attendance on a Mac. Prove
detachment on host death, partial entry, hanging presence callbacks and permission
failure; prove exclusive capture ownership across manual, watcher and delegate
entry points. Then validate the complete lifecycle with participant-visible
identity/purpose/recording disclosures and recoverable local native evidence.
