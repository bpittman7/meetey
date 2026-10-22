/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {validateMission} from './meeting-mission.js';
const copy = v => structuredClone(v);
const hash = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const text = v => typeof v === 'string' && v.trim().length > 0 && v !== '*';
const strings = v => Array.isArray(v) && v.every(text) && new Set(v).size === v.length;
const exact = (v,keys) => v && typeof v === 'object' && !Array.isArray(v) &&
  Object.keys(v).length === keys.length && keys.every(k=>Object.hasOwn(v,k));
function validateRequest(r) {
  if (!exact(r,['participantId','meetingId','request','interpretation','resources','recipients','action','scope','evidence']) ||
      ![r.participantId,r.meetingId,r.request,r.interpretation].every(text) ||
      !strings(r.resources) || !strings(r.recipients) || !(r.action === null || text(r.action)) ||
      !(r.scope === null || text(r.scope)) || !Array.isArray(r.evidence) || r.evidence.some(e=>
        !exact(e,['locator','sha256','pointer']) || !text(e.locator) || !/^[a-f0-9]{64}$/.test(e.sha256) || typeof e.pointer !== 'string'))
    throw Error('Invalid authority request');
}
/** Pure evaluation: interpretation text never grants authority. */
export function evaluateAuthority(mission, request) {
  const m=copy(validateMission(mission)), r=copy(request); validateRequest(r);
  const unknown=m.escalationPolicy.onUnknownAuthority;
  const decision=(allowed,reason)=>({effect:allowed?'allow':unknown,reason});
  const access=decision(r.resources.length>0 && r.resources.every(x=>m.knowledgeScope.resources.includes(x)),'exact_knowledge_scope');
  const disclosure=decision(access.effect==='allow' && r.recipients.length>0 && r.resources.every(resource=>
    r.recipients.every(recipient=>m.disclosureScope.grants.some(g=>g.resource===resource && g.recipients.includes(recipient)))),'exact_resource_recipient_scope');
  const grants=m.authorityEnvelope.grants.filter(g=>g.action===r.action && g.scope.includes(r.scope));
  const conflict=grants.some(g=>g.approval==='principal_required') && grants.some(g=>g.approval==='preauthorized');
  let action=decision(false,'no_exact_action_grant');
  if (conflict) action={effect:m.escalationPolicy.onConflict,reason:'conflicting_action_grants'};
  else if (grants.length) action=grants.every(g=>g.approval==='preauthorized') ?
    {effect:'allow',reason:'preauthorized_exact_action_scope'} : {effect:'escalate',reason:'principal_approval_required'};
  return {access,disclosure,action};
}
/** Private host storage. Exclusive append files, writer lock and hash chain.
 * Corruption never triggers repair. Hashes are not protection against the owner
 * rewriting the entire chain or removing its tail. */
export function openAuthorityLedger(directory) {
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  const lock=path.join(directory,'authority.lock');
  function read() {
    const names=fs.readdirSync(directory).filter(n=>n.endsWith('.json')).sort();
    let previous=null;
    return names.map((name,i)=>{
      if (name!==`${String(i+1).padStart(12,'0')}.json`) throw Error('Invalid authority sequence');
      const file=path.join(directory,name);
      if (!fs.lstatSync(file).isFile()) throw Error('Invalid authority file');
      const row=JSON.parse(fs.readFileSync(file,'utf8'));
      const {sha256,...body}=row;
      if (body.schemaVersion!==1 || body.sequence!==i+1 || body.previous!==previous || hash(body)!==sha256) throw Error('Invalid authority chain');
      previous=sha256; return row;
    });
  }
  return {read,append(record) {
    const snapshot=copy(record);
    fs.mkdirSync(lock,{mode:0o700});
    try {
      const rows=read(), sequence=rows.length+1;
      const body={schemaVersion:1,sequence,previous:rows.at(-1)?.sha256 ?? null,at:new Date().toISOString(),record:snapshot};
      const row={...body,sha256:hash(body)};
      const fd=fs.openSync(path.join(directory,`${String(sequence).padStart(12,'0')}.json`),'wx',0o600);
      try { fs.writeFileSync(fd,JSON.stringify(row)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      const dir=fs.openSync(directory,'r');
      try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
      return copy(row);
    } finally { fs.rmdirSync(lock); }
  }};
}
/** Trusted host API, never a model tool. No disclosure/action is executed.
 * Host authenticates participant, meeting and interpretation via request gate.
 * Reevaluate before side effects; decisions are not reusable execution tokens. */
export function createAuthorityEngine({missions,ledger,authorize,missionId,binding,actorId}) {
  if (typeof missions?.requireAttendance!=='function' || typeof ledger?.append!=='function' ||
      typeof ledger?.read!=='function' || typeof authorize!=='function') throw Error('Trusted dependencies required');
  const config=copy({missionId,binding,actorId});
  return {
    evaluate(request) {
      const r=copy(request); validateRequest(r);
      let policy=null, decisions;
      try {
        policy=copy(missions.requireAttendance(config.missionId,config.binding,config.actorId).mission);
        const context={...copy(config),request:copy(r),policy:copy(policy)};
        if (authorize({...copy(context),permission:'request'})!==true) throw Error('Untrusted request context');
        decisions=evaluateAuthority(policy,r);
        for (const permission of ['access','disclosure','action']) {
          if (decisions[permission].effect==='allow' && authorize({...copy(context),permission})!==true)
            decisions[permission]={effect:'deny',reason:'independent_authorization_denied'};
        }
        if (decisions.access.effect!=='allow' && decisions.disclosure.effect==='allow')
          decisions.disclosure={effect:'deny',reason:'access_denied'};
      } catch {
        decisions=Object.fromEntries(['access','disclosure','action'].map(k=>[k,{effect:'deny',reason:'unavailable_or_unauthorized_policy'}]));
      }
      return ledger.append({kind:'authority_decision',config:copy(config),request:r,policy,decisions});
    },
    recordResponse(decisionSequence,response,evidence=[]) {
      const decision=ledger.read().find(r=>r.sequence===decisionSequence);
      if (decision?.record?.kind!=='authority_decision' || hash(decision.record.config)!==hash(config) ||
          typeof response!=='string') throw Error('Unknown authority decision');
      validateRequest({...decision.record.request,evidence});
      return ledger.append({kind:'response_recorded',decisionSequence,decisionHash:decision.sha256,
        response,evidence:copy(evidence),delivery:'not_attested'});
    }
  };
}
