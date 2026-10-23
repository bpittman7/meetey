/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
const copy = v => structuredClone(v);
/** Trusted host recommendations only; neither reachability nor replies grant permission. */
export function createEscalationLadder({authority, ledger, authenticateResponse}) {
  if (typeof authority?.evaluate!=='function' || typeof ledger?.append!=='function' ||
      typeof ledger?.read!=='function' || typeof authenticateResponse!=='function')
    throw Error('Trusted escalation dependencies required');
  return {
    decide(request, context) {
      const r=copy(request), c=copy(context);
      if (!c || Object.keys(c).sort().join(',')!=='confidence,principalReachable,urgency' ||
          !Number.isFinite(c.confidence) || c.confidence<0 || c.confidence>1 ||
          typeof c.principalReachable!=='boolean' || !['routine','urgent'].includes(c.urgency))
        throw Error('Invalid escalation context');
      const row=authority.evaluate(copy(r)), policy=row.record.policy;
      const required=['action',...(r.resources.length?['access']:[]),...(r.recipients.length?['disclosure']:[])];
      const effects=required.map(k=>row.record.decisions?.[k]?.effect);
      let decision='capture', reason='authority_denied_or_unavailable';
      const eligible=policy && policy.meetingPolicy.participation!=='observer' && r.action!==null && r.scope!==null;
      if (eligible && effects.every(e=>e==='allow') && c.confidence>=0.8) {
        decision='act'; reason='authorized_and_confident';
      } else if (eligible && effects.every(e=>['allow','escalate'].includes(e))) {
        if (c.principalReachable && policy.escalationPolicy.contactId) {
          decision='ask_principal'; reason='principal_guidance_required';
        } else if (c.urgency==='routine') {
          decision='defer'; reason='await_principal_or_context';
        } else reason='urgent_without_safe_authority_or_confidence';
      }
      return ledger.append({kind:'escalation_decision',request:r,context:c,policy:copy(policy),
        authoritySequence:row.sequence,authorityHash:row.sha256,decision,reason,delivery:'not_attempted'});
    },
    recordResponse(sequence, response) {
      const row=ledger.read().find(r=>r.sequence===sequence), reply=copy(response);
      if (row?.record?.kind!=='escalation_decision' || !reply ||
          Object.keys(reply).sort().join(',')!=='principalId,text' ||
          typeof reply.text!=='string' || !reply.text.trim() ||
          reply.principalId!==row.record.policy?.delegateIdentity.principalId ||
          authenticateResponse({decision:copy(row),response:copy(reply)})!==true)
        throw Error('Unauthenticated escalation response');
      return ledger.append({kind:'escalation_response',decisionSequence:sequence,decisionHash:row.sha256,
        response:reply,delivery:'not_attested',authorityGranted:false});
    }
  };
}
