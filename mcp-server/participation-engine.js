/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
const copy = v => structuredClone(v);
const kinds = ['silent','answer','ask','clarify','propose','escalate','defer'];
const actions = {answer:'answer_question',ask:'ask_question',clarify:'ask_question',propose:'propose'};
/** Trusted host API, never a model tool or delivery authorization. Host callbacks
 * supply current mission progress and authenticate runtime and delegate identity.
 * Suggestions and evidence cannot grant permissions. */
export function createParticipationEngine({authority,ledger,missionState,participation}) {
  if (typeof authority?.evaluate !== 'function' || typeof ledger?.append !== 'function' ||
      typeof missionState !== 'function' || typeof participation !== 'function')
    throw Error('Trusted participation dependencies required');
  return {decide(request,suggestion) {
    const r=copy(request), candidate=copy(suggestion);
    if (!candidate || Object.keys(candidate).sort().join(',')!=='kind,outcome' ||
        !kinds.includes(candidate.kind) || typeof candidate.outcome!=='string')
      throw Error('Invalid participation suggestion');
    const row=authority.evaluate(copy(r));
    const policy=row.record.policy, decisions=row.record.decisions;
    let state=null, gate=false, result='silent', reason='no_useful_intervention';
    try {
      state=copy(missionState({request:copy(r),policy:copy(policy)}));
      if (!state || !['active','paused','complete'].includes(state.status) ||
          !Array.isArray(state.completedOutcomes) || !state.completedOutcomes.every(x=>typeof x==='string') ||
          typeof state.ready!=='boolean' || typeof state.alreadyAddressed!=='boolean')
        throw Error('Invalid mission state');
      gate=participation({request:copy(r),policy:copy(policy)})===true;
    } catch { state=null; }
    if (!policy || !state) reason='unavailable_mission_state_or_policy';
    else if (state.status!=='active') reason='mission_inactive';
    else if (candidate.kind==='silent') reason='no_useful_intervention';
    else if (![policy.objective,...policy.desiredOutcomes].includes(candidate.outcome)) reason='outside_mission_outcomes';
    else if (state.completedOutcomes.includes(candidate.outcome) || state.alreadyAddressed) reason='outcome_already_addressed';
    else if (candidate.kind==='escalate') { result='escalate'; reason='principal_guidance_requested'; }
    else if (candidate.kind==='defer' || !state.ready) { result='defer'; reason='waiting_for_context_or_timing'; }
    else if (!gate) { result='defer'; reason='participation_gate_closed'; }
    else if (policy.meetingPolicy.participation==='observer') reason='observer_only';
    else if (r.action!==actions[candidate.kind] || r.scope===null) reason='action_does_not_match_intervention';
    else {
      const required=['action',...(r.resources.length?['access']:[]),...(r.recipients.length?['disclosure']:[])];
      const effects=required.map(k=>decisions?.[k]?.effect);
      if (effects.every(e=>e==='allow')) { result=candidate.kind; reason='useful_and_authorized'; }
      else if (!effects.includes('deny') && effects.includes('escalate')) { result='escalate'; reason='authority_requires_escalation'; }
      else reason='authority_denied_or_unknown';
    }
    // Failure throws: no unaudited recommendation is returned. Escalation is a
    // local recommendation; it never contacts anyone or discloses information.
    return ledger.append({kind:'participation_decision',request:r,suggestion:candidate,
      missionState:state,participationAllowed:gate,policy:copy(policy),
      authoritySequence:row.sequence,authorityHash:row.sha256,
      decision:result,reason,delivery:'not_attempted'});
  }};
}
