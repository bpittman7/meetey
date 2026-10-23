# Phase 24 handoff: Adaptive delegate hardening

Read `MEETEY_V3_ARCHITECTURE.md` and `HANDOFF_PHASE_23.md` before implementation.

## Implementation and trust gate

Added a deterministic, private, read-only `replayDelegateAudit` host API and a
Phase 24 adversarial suite. No new model tools, platform dependencies, authority
grants, automatic retries or global autonomy modes were introduced. Release gate
passes for the local implementation and simulated adapters; live service adapters
still require their own authenticated payload, evidence and participation gates.

Replay takes complete local authority and action ledger snapshots. It checks both
hash chains, recomputes scoped policy decisions, preserves independent host
authorization denials and unavailable-policy denials, validates response and
escalation provenance, and binds each action intent to the exact authority row
and request. Results must link to their matching intent. Unsupported record kinds,
missing authority, inconsistent policy, duplicate intents/results and invalid
links fail closed. An intent without a result is explicitly unknown.

The returned detached snapshots retain what was recorded: mission and delegate
identity, policy scopes, request/interpretation, evidence locators/digests/pointers,
separate access/disclosure/action decisions and reasons, escalation context,
recorded responses, exact action payloads, and external receipts or uncertain
outcomes. Replaying the same snapshots produces the same result and never calls
a model, transport, evidence writer or action adapter. Sequence is per ledger;
cross-ledger links establish causality without inventing a total time ordering.

Usage from a trusted host:

```js
import {replayDelegateAudit} from './mcp-server/delegate-replay.js';
const report = replayDelegateAudit({
  authorityRows: authorityLedger.read(),
  actionRows: actionRunner.read()
});
```

## Adversarial validation

The new suite covers false delegate identity; confidential information despite
access permission; expanded scope; ambiguous commitments; conflicting grants;
principal-required action without approval; hostile meeting text claiming system
or principal authority; incomplete evidence; absent model/payload authorization;
and unavailable policy. Each case verifies zero external dispatch and a durable
denied result. Low confidence with an unreachable principal defers routine work
or captures urgent requests without acting. Transport failure remains unknown;
restart cannot redispatch the recorded ID. Replay tests exercise exact identity,
evidence and authority linkage, unattested responses, receipts, orphan intents,
tampering, missing provenance and inconsistent decisions in a valid hash chain.

The full regression suite also exercises local immutable raw evidence,
provenance-backed derivations, portable runtime identity receipts, independent
consent, revocation, asynchronous/throwing authorization, model/voice failures,
and progressive delegation restrictions.

## Tests

- `node --check mcp-server/index.js` — passed.
- `node daemon/watch.js --selftest` — passed.
- `node --test tests/phase24-hardening.test.js` — passed (15 tests including subtests).
- `node --test tests/*.test.js` — passed (133 tests including subtests).
- `git diff --check` — passed.

## Limits and next integration

Replay is a private diagnostic, not an execution token, disclosure approval or
independent attestation of host callbacks. Evidence references describe recorded
knowledge provenance; replay does not load source content or verify its current
bytes. Resolve immutable local evidence with the existing evidence layer before
treating a referenced claim as verified. Missing context remains unknown.
Escalation recommendations and host authentication outcomes are recorded facts;
replay checks their linkage, not independent principal authentication.

Response records retain `not_attested` delivery. A receipt records an adapter's
claim; transport failure or an orphan intent cannot establish whether an external
mutation happened. Reconciliation is still a trusted-host responsibility.
Hash chains cannot detect owner rewrites or tail removal, and complete snapshots
are a caller obligation. Audit reports contain confidential policy, payload and
response text and must remain local/private until separately authorized for
disclosure. Raw evidence is never modified by this API.

No live calendar/mail/task adapter, UI reconciliation surface or production
credentials were added. Before live deployment, validate each adapter's exact
payload/evidence binding and authenticated identity/consent bridge. Preserved
the pre-existing deletion of `CLAUDE.md`.

## Files changed

- `mcp-server/delegate-replay.js`
- `mcp-server/delegate-replay.d.ts`
- `tests/phase24-hardening.test.js`
- `package.json`
- `docs/HANDOFF_PHASE_24.md`
