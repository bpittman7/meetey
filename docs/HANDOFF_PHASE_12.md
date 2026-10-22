# Phase 12 handoff: Portable meeting runtime

## Implementation summary

Added the host-only `DelegateRuntime` and typed `MeetingAdapter` contract. Lifecycle:
discover → prepare → join → identify → attend (bounded, repeatable) → leave → finalize.
The runtime validates transitions, serializes calls, detaches snapshots, and supplies
the explicit Phase 11 AI identity before entry. Identification requires a receipt
bound to the actual meeting and current presentation audit, acknowledging both
identity display and attendance disclosure. No platform mechanics enter the runtime.

Phase 10/11 attendance authority is rechecked at prepare, join, identify, and before
and after each attendance step. A separate synchronous trusted-host callback must
return literal true for attendance, access, per-meeting recording consent and screen
opt-in independently. Missing, throwing, asynchronous or unknown authority denies.
No role grants external disclosure, speech or action authority. Observer and approved
progressive participation policy are passed through without automatic elevation.

Private exclusive local JSON audit records contain run/meeting identity, mission
binding, transitions, authorization verdicts, capture mode and presentation references.
Files and directory are fsynced. Audit failure prevents the next external operation.
Failure after attempted join triggers leave, including uncertain partial joins;
failed leave remains retryable. Finalization is blocked while still possibly joined.
Cleanup and evidence finalization require no renewed attendance authority.

The runtime retains the identified presentation and its acknowledged auditId.
Fresh attendance gates compare identity, display name, disclosure, role,
participation and requirements; changes fail closed and trigger leave.
Attendance authorization journals link the acknowledged presentationAuditId to
the fresh checkAuditId. Capture inputs are cloned before strict boolean validation.

Before every capturing step, optional adapter method acknowledgeRecording becomes
mandatory: it must disclose the exact audio/screen mode without capturing and
return meetingId, the acknowledged presentation auditId, recordingDisclosed:true,
and the exact capture object. Missing or mismatched receipts fail closed and leave.
This per-step handshake also requires fresh acknowledgement for mode escalation.
Authority is rechecked after this asynchronous handshake and before capture.

## Decisions and integration contract

Construct with real trusted identity/mission stores, adapter, authorization callback
and private audit directory. These objects must never come from model output. The
callback authenticates the host caller and evaluates access and run/meeting/mode
specific consent; mission approval is insufficient for those checks. Adapter methods
receive detached context and no permission to disclose meeting content or act.

Adapters must join under the supplied AI identity, never capture in prepare/join/
identify, maintain visible disclosure, and stop capture before each bounded attend
step returns or rejects. Leave must be idempotent and stop any capture after partial
failure. Finalize must retain immutable local raw artifacts and existing provenance.
The runtime writes only its audit directory, never raw evidence or derived claims.
The host schedules attendance steps, supplies operation deadlines/cancellation where
needed, and must not mistake a successful preparation for disclosure or consent.

## Intentional omissions

No production platform adapter, browser/UI automation, bot, network service, cloud
transcription, unattended scheduler, dashboard or MCP execution tool. No speech or
action execution. Existing manual capture and watcher flows are unchanged. No new
evidence format, derivation engine, or mission approval workflow.

## Tests run

- `node --check mcp-server/index.js` — passed.
- `node --check mcp-server/delegate-runtime.js` — passed.
- `node daemon/watch.js --selftest` — passed.
- `node --test tests/phase12-runtime.test.js` — 13 passed.
- `node --test tests/*.test.js` — 62 passed.
- `git diff --check` — passed.

Tests cover the lifecycle, explicit presentation, receipt binding, independent
consent/access denial, unknown authorization, revocation before join and before/
during attendance, retryable partial join cleanup, overlapping calls, malformed
capture mode, audit failure before external entry, capture disclosure receipt binding,
mode escalation, changed presentations, and getter-backed capture validation.
The vacuous raw-byte test was removed; this suite makes no raw-evidence integrity
claim because its adapter does not produce evidence.

## Known debt and risks

Trusted adapters must honor bounded capture, real disclosure acknowledgement and
local evidence persistence; the runtime cannot verify a remote UI's truthfulness.
Review finding be2a4af99508136abd82313869d6823e620ee6da476a2f4ff0c78a3baa3eda94
remains deferred debt: there is no interrupt for a hung adapter promise, and the
busy guard prevents concurrent leave. A runtime abort path must be implemented
and tested before unattended use at the Phase 14 trust gate. Authority can change during a step; checks at both
ends bound exposure only when the adapter honors its bounded-step contract.
Private host storage is not tamper-proof. A crash during audit writing can leave an
incomplete JSON record; records are never overwritten. No automatic restart/replay
executor is provided: requested-without-completed operations require host recovery
and adapter reconciliation. Audit retention is manual. Finalization and external
platform effects are not atomic with audit writes; inspect state before retrying.

## Files changed

- mcp-server/delegate-runtime.js
- mcp-server/delegate-runtime.d.ts
- tests/phase12-runtime.test.js
- package.json
- docs/HANDOFF_PHASE_12.md

Read README.md, docs/PRODUCT.md, docs/MEETEY_V3_ARCHITECTURE.md, Phase 11 handoff,
and the committed HEAD version of CLAUDE.md. Its existing working-tree deletion
was preserved.

## Next action

Implement and integration-test a trusted adapter with actual identity/disclosure
receipts, bounded capture and cancellation, local evidence/provenance persistence,
and failure reconciliation before enabling unattended attendance.
