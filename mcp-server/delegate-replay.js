/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0. */
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {evaluateAuthority} from './authority-engine.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function chain(rows) {
  if (!Array.isArray(rows)) throw Error('Missing audit rows');
  let previous=null;
  for (const [i,row] of rows.entries()) {
    const {sha256,...body}=row;
    if (body.schemaVersion!==1 || body.sequence!==i+1 || body.previous!==previous || hash(body)!==sha256)
      throw Error('Invalid replay chain');
    previous=sha256;
  }
}
/** Private trusted-host diagnostic, never a disclosure or execution API.
 * Supply complete snapshots from local ledgers. Does not resolve evidence,
 * attest delivery, restore authority or contact any adapter/model/platform. */
export function replayDelegateAudit({authorityRows,actionRows=[]}) {
  const authority=structuredClone(authorityRows), actions=structuredClone(actionRows);
  chain(authority); chain(actions);
  const decisions=new Map();
  const link=(rows,sequence,digest,kind)=>{
    const row=rows[sequence-1];
    if (!row || row.sha256!==digest || row.record.kind!==kind) throw Error('Missing replay provenance');
    return row;
  };
  for (const row of authority) {
    const r=row.record;
    if (r.kind==='authority_decision') {
      const unavailable=Object.keys(r.decisions).length===3 && ['access','disclosure','action'].every(k=>
        equal(r.decisions[k],{effect:'deny',reason:'unavailable_or_unauthorized_policy'}));
      if (!unavailable) {
        const expected=evaluateAuthority(r.policy,r.request);
        if (Object.keys(r.decisions).length!==3) throw Error('Invalid decision dimensions');
        for (const k of ['access','disclosure','action']) {
          if (!equal(expected[k],r.decisions[k]) && !(expected[k].effect==='allow' &&
              equal(r.decisions[k],{effect:'deny',reason:'independent_authorization_denied'})))
            throw Error('Authority replay mismatch');
        }
      }
      decisions.set(row.sha256,row);
    } else if (r.kind==='response_recorded') {
      if (r.decisionSequence>=row.sequence) throw Error('Forward replay reference');
      link(authority,r.decisionSequence,r.decisionHash,'authority_decision');
      if (r.delivery!=='not_attested') throw Error('Unsupported delivery claim');
    } else if (r.kind==='escalation_decision') {
      if (r.authoritySequence>=row.sequence) throw Error('Forward replay reference');
      link(authority,r.authoritySequence,r.authorityHash,'authority_decision');
    } else if (r.kind==='escalation_response') {
      if (r.decisionSequence>=row.sequence) throw Error('Forward replay reference');
      link(authority,r.decisionSequence,r.decisionHash,'escalation_decision');
      if (r.authorityGranted!==false) throw Error('Response cannot grant authority');
    } else throw Error('Unknown authority record');
  }
  const ids=new Set(), completed=new Set();
  for (const row of actions) {
    const r=row.record;
    if (r.kind==='action_intent') {
      if (ids.has(r.invocation.id)) throw Error('Duplicate replay invocation');
      ids.add(r.invocation.id);
      const decision=decisions.get(r.decision?.sha256);
      if (!decision || !equal(decision,r.decision) || !equal(decision.record.request,r.invocation.request))
        throw Error('Missing action authority provenance');
      const request=r.invocation.request;
      const required=['action',...(request.resources.length?['access']:[]),...(request.recipients.length?['disclosure']:[])];
      if (!request.evidence.length || !required.every(k=>decision.record.decisions[k].effect==='allow'))
        throw Error('Unauthorized replay intent');
    } else if (r.kind==='action_result') {
      if (r.intentSequence!==null) {
        const intent=link(actions,r.intentSequence,r.intentHash,'action_intent');
        if (intent.sequence>=row.sequence || !equal(intent.record.invocation,r.invocation) || completed.has(r.intentHash) || !['succeeded','unknown'].includes(r.status))
          throw Error('Invalid action result provenance');
        completed.add(r.intentHash);
      } else if (r.status!=='denied' || r.intentHash!==null) throw Error('Invalid denied result');
    } else throw Error('Unknown action record');
  }
  return {schemaVersion:1,authority,actions,unresolved:actions.filter(row=>row.record.kind==='action_intent' &&
    !completed.has(row.sha256)).map(row=>({id:row.record.invocation.id,intentHash:row.sha256,status:'unknown'})),
  limitations:['Private audit only; not permission to disclose.','Evidence references require local digest and pointer verification.',
    'Recorded responses do not attest delivery.','Hash chains cannot detect owner rewrites or removed tails.']};
}
