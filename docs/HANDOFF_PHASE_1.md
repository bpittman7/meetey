# Phase 1 handoff: architecture baseline and behavioral contract

## Implementation summary

Phase 1 characterizes the existing recorder without changing capture, storage,
consent, transcription or writeup behavior. Added deterministic synthetic fixtures
in `tests/phase1-baseline.test.js`, runnable with `npm run test:baseline`.
Production source changes export the existing watcher `loadHandled` function and
guard the watcher/selftest entry point with a main-module check, so fresh-process
tests can import the actual persisted-state reader without starting the agent or
exiting through its selftest. Direct CLI execution retains its existing behavior.
No new runtime module, dependency, service or migration was introduced.

Before implementation, reviewed README.md, docs/PRODUCT.md,
docs/MEETEY_V3_ARCHITECTURE.md and the committed CLAUDE.md using
`git show HEAD:CLAUDE.md`. CLAUDE.md was already deleted in the working tree;
that deletion is outside this change and has been left untouched.

## Executable baseline

| Surface | Current behavior and source |
| --- | --- |
| Capture | `meetey-capture/Sources/meetey-capture/main.swift`, `record()`: one ScreenCaptureKit stream, app filter on one selected display, 16 kHz mono 16-bit PCM. Chrome audio is process-wide, not meeting-tab audio. `--window` is a display-selection hint, never a privacy boundary. Explicit display wins; otherwise use the hinted window, largest onscreen app window, then first available display. A vanished hinted window falls back. |
| Start and disclosure | `mcp-server/index.js`, `startRecording`: explicit tool call starts capture; screen requires `captureVideo: true`. Skill asks per meeting and defaults to audio. Menu bar normally identifies capture mode and elapsed time; missing GUI must not kill capture. The MCP tool does not verify a consent receipt or that other participants were notified. |
| End | Swift auto-stop checks app liveness after grace, not window closure. Separate call-end detection arms after microphone use, records a candidate on release, waits 600 seconds by default, cancels on resumed microphone use or audible audio, then truncates WAV to the candidate. Keep Recording resets the candidate. Explicit stop signals capture. |
| WAV durability | Swift WAVWriter refreshes size fields every 64,000 audio bytes (about two seconds), then finalizes on normal stop. Interruption can leave a zero header or a stale nonzero size. `quality.js:repairWavHeader` changes RIFF/data sizes in place only when declared data size is zero. Samples remain unchanged. Nonzero stale sizes are not repaired, so on-disk trailing samples may be absent from header-based duration/playback. Repair validates RIFF but is not a general WAV parser. |
| Transcription | Local `whisper-cli`, English, model from local path; resolver uses override, known absolute Homebrew paths, then PATH. MCP repairs legacy zero headers, reuses WAV JSON when its mtime is at least the WAV mtime, then computes deterministic quality. Cache has no model/content hash. Watcher spawns whisper asynchronously after capture exits and writes a readable timestamped session transcript; missing binary/model leaves WAV recoverable. |
| Watcher | `daemon/watch.js`: opt-in LaunchAgent, loose supported-app title detection, exact dialog choices. Skip, timeout, dismissal and unknown choice authorize no capture. Handled identity is bundle + window ID + normalized title; audio emoji and whitespace are normalized. Both accepted and skipped meetings are remembered on disk and pruned when absent. New title in the same window can be offered again. Identical reused titles are not guaranteed distinct meetings. |
| Watcher recovery | `loadHandled` reloads persisted identities, falling back to empty on unreadable/invalid JSON. While a PID-backed active record exists, polling skips window enumeration. SIGTERM asks owned capture to finish and waits up to 15 seconds; abrupt termination can strand audio without pending/transcription work. Async transcription avoids blocking the next poll, but a restart does not automatically replay a durable transcription queue. |
| Session state | `session-state.js`: active.json is liveness by PID, including EPERM; missing/dead PID or malformed JSON clears active metadata, not WAV. No process identity/start-time validation, atomic locking or exclusive cross-process transaction exists. PID reuse and simultaneous starts remain debt. |
| Pending and stop | pending.json holds one most recent finished recording, validated by audio existence. A newer write replaces the prior record. MCP stop checks cross-process active/pending and in-memory finished state; pending is consumed on collection, not after successful notes generation. Older audio remains discoverable through the library's unwritten-recording fallback. |
| Library | `library.js`: rebuilds from files each scan. WAVs and frames use meetey-numeric IDs; modern notes link through flat front matter; legacy session-named notes still join. Transcripts join through session front matter or notes filename convention; unclaimed transcripts become searchable orphan records. Notes alone and frame-only sessions can be visible. No database or general arbitrary-WAV import exists. |
| Library operations | Newest first; inclusive date, video, quality and notes filters. `hasNotes:false` means audio exists and notes do not. Search is case-insensitive literal substring over notes/transcripts, with line-local timestamps and a result cap. Date lookup can require disambiguation. Default delete is a preview; `confirm:true` deletes immediately, with keepNotes retaining notes and transcript. The function does not enforce that a prior preview actually occurred. Whisper JSON is not indexed or deleted with a session and is excluded from indexed size totals. |
| Screen evidence | Swift keyframe pipeline samples at 1 fps by default; 32x32 luma grid, settling, volatility mask, revisit deduplication, maximum-unsettled fallback and 200-frame default cap. JPEGs and index.json include offsets, fingerprints, OCR and revisits; truncation is exposed. Vision OCR runs locally; text is preferred for writeup, with selected images read when necessary. No automatic frame deletion. |
| Writeup | `skill/SKILL.md` orchestrates model-written notes, separate timestamped transcript and session-linked front matter. `writeup` lists audio without notes, reuses local transcripts and renames the session transcript to the notes stem. Timestamped claims are a skill convention, not a deterministic provenance validator. Notes generation sends transcript/OCR text and potentially selected keyframe images to Claude. No bot joins or impersonates anyone. |

## Documentation reconciliation

Executable behavior is the baseline; contradictory promises are not requirements
to restore. No privacy or end-of-call behavior was changed in this phase.

| Evidence | Discrepancy / interpretation |
| --- | --- |
| README Supported apps table, Chrome note, troubleshooting and watcher dialog example | Promise chosen-window isolation. Actual Swift filter is app-scoped on the selected display. README Screen capture section correctly says window scoping was removed. |
| Watcher `askToRecord` and startRecording comments | Actual prompt still says “captures only this window” and comments repeat it, even though passing --window only chooses the display. This is an existing consent-copy defect; flag for explicit correction, not a reason to reintroduce fragile window capture. |
| README What stays local | Says watcher never requests screen capture, contradicting its three-choice dialog. “Audio and images never leave” needs the stated selected-image exception; generated text goes to Claude. |
| CLAUDE.md committed version | Later “One stream, app-scoped” matches code; earlier watcher, Screen Capture and Known Limitations sections promise window isolation. Auto-stop sections also contradict each other on window closure. |
| Skill start step 8, post-start explanation and troubleshooting | Some passages imply named-window isolation/window-close stop or no call-end detection, despite other skill sections correctly explaining app scope and the delayed call-end mechanism. |
| README WAV “valid at every moment/up to that second” | Periodic headers bound ordinary staleness to about two seconds of received audio; zero headers before first refresh need repair. Nonzero stale sizes are left alone. It is not a guarantee that every persisted sample is playable after every interruption. |
| PRODUCT | Local capture/transcription and honest visible capture mode are the intended posture. Visibility cannot establish that remote participants were informed, and current scope wording falls short of its honesty principle. |
| V3 architecture | Describes future evidence/authority/delegation contracts; it does not establish their implementation in today's recorder. |

## Invariant assessment and decisions

These labels describe the requested architectural constraints, not certifications
that the existing implementation already satisfies future V3 guarantees.

| Invariant | Baseline / decision |
| --- | --- |
| local_first_evidence | Capture, whisper and OCR remain local; interpretation can send text/images to Claude. No new network path added. |
| explicit_delegate_identity | Current recorder has no delegated attendee. No impersonation or attendance capability added. Recording UI identifies Meetey; participant-wide recording disclosure is not enforced. |
| immutable_raw_evidence | Derivation fixture verifies unchanged raw JSON and unchanged WAV samples during repair. Strict byte immutability is not present: legacy repair rewrites headers and call-end stop truncates captured audio. Preserve behavior now, design immutable originals/recovery copies later. |
| provenance_backed_derivations | Session links, timestamps, OCR offsets and frame revisits provide inspectable references; no cryptographic evidence identity or claim validator exists. |
| access_disclosure_action_separation | Recording opt-in and screen choice are distinct from writeup; filesystem/MCP access is not a three-dimensional policy engine. Do not infer future disclosure/action authority from access. |
| deterministic_authority | Detection, dialog parsing, liveness, library matching and quality grading are deterministic code. Models write interpretations; they cannot grant future delegate authority. Current tool authorization relies on the host/user workflow. |
| fail_closed_unknown_authority | Watcher unknown/time-out replies fail closed. No general mission/authority policy exists; malformed state cleanup must not be mistaken for authorization verification. |
| portable_meeting_runtime | Current capture is macOS-specific and app IDs are embedded in detection. No platform adapters/runtime abstraction implemented in this baseline. |
| progressive_delegation | Recorder only. No global autonomy mode, unattended attendance or delegated action introduced. |

Fixtures encode observations, including known limitations, to make later intentional
changes reviewable. They do not turn existing shortcomings into desired guarantees.

## Tests run

- `node --check mcp-server/index.js`: passed.
- `node daemon/watch.js --selftest`: passed.
- `npm run test:baseline`: passed, six tests covering stale/malformed PID metadata,
  interrupted WAV header recovery and stale nonzero size, fresh-process watcher
  handled-state reload and back-to-back identity, newest-only pending plus durable
  library discovery, modern/legacy/orphan library joins, filtering/search/deletion,
  both Whisper schemas and raw JSON preservation.

Fixtures use generated PCM buffers and synthetic text only, under temporary directories
with cleanup. No real recording, transcript, API call, consent dialog or user's
library is used. Restart coverage exercises real state readers in two fresh Node
processes. Each child asserts that persisted handled state recognizes the first
title after audio-marker normalization, keeps a second title in the same window
distinct, and rejects a timed-out dialog choice. Each prints `ok` only after all
assertions finish, and the parent requires that exact output from both children
as well as unchanged persisted state. This replaces the original vacuous fixture,
whose injected `--selftest` exited before the assertions ran. The fixture does
not simulate launchd, active capture shutdown, or transcription
concurrency end-to-end. Screen scope is established by source inspection, not by a
live ScreenCaptureKit privacy test.

## Intentional omissions

No architecture migration, policy engine, evidence schema, recording repair change,
UI/copy change, capture rescoping, cloud transcription, dashboard, meeting bot or
delegated participation. No live microphone/screen capture or Swift native selftest
was run; Node fixtures cannot verify TCC permissions, ScreenCaptureKit delivery,
real WAV interruption timing, AppKit visibility, Vision OCR or launchd behavior.
Native scene/auto-stop/WAV selftests already live in main.swift; run those plus
the permission-bearing verify flow on a configured Mac before capture changes.

## Known debt and architecture questions

1. How should an immutable original coexist with header recovery and call-end
   trimming: retain original plus derived playback WAV, or preserve a separate
   complete capture before committing a trim?
2. What durable session identity and transactional state replace PID-only liveness,
   single-slot pending metadata and non-atomic state writes without losing legacy discovery?
3. How will persisted transcription jobs resume after watcher crash without
   competing capture queries, duplicate work or blocking back-to-back meetings?
4. What content/model identifiers invalidate ASR caches and bind derived claims
   to exact audio/frame spans while retaining legacy files?
5. Where will deterministic access, disclosure and action policy be checked?
   Current host/tool permission and consent prompts are not a V3 authority model.
6. Which adapter boundary can isolate macOS capture and platform detection while
   retaining the simple local recorder workflow?
7. Scope disclosure needs an explicit correction pass: watcher dialog, README,
   skill, MCP tool descriptions and committed CLAUDE guidance should agree on
   app scope and display hints. Tests should verify shared disclosure copy then.
8. Library deletion leaves Whisper JSON and lacks proof of a prior preview;
   malformed manifest stays visible but metadata may be unknown. Decide retention
   and confirmation semantics before broadening deletion.

## Files changed

- `daemon/watch.js`: export existing handled-state reader and guard CLI entry
  points for restart-fixture imports.
- `tests/phase1-baseline.test.js`: six regression scenarios; restart assertions
  require a positive completion marker from each child. The stale-PID fixture
  retains the accepted small risk of OS PID reuse after its child exits.
- `package.json`: add test:baseline script.
- `docs/HANDOFF_PHASE_1.md`: baseline, discrepancies, invariant assessment and handoff.

## Next action

Review the discrepancies and agree on immutable-evidence/session recovery semantics
before the next architecture phase. Correct misleading window-scope disclosure in
an explicitly scoped follow-up, with native capture verification on a configured Mac.

