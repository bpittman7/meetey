/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {openMissionLedger} from '../mcp-server/mission-approval.js';
import {createMission} from '../mcp-server/meeting-mission.js';
import {createMeetingClass,instantiateMeetingClass} from '../mcp-server/meeting-class.js';
import {evaluateAuthority} from '../mcp-server/authority-engine.js';
import {DelegateRuntime} from '../mcp-server/delegate-runtime.js';
import {openDelegateIdentity} from '../mcp-server/delegate-identity.js';
function setup(t,authorize=()=>true) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'meetey-delegation-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const defaults=createMission({missionId:'template',objective:'Review',delegateIdentity:{
    delegateId:'ai',principalId:'p',displayName:'Meetey',disclosure:'AI delegate for p'}});
  defaults.meetingPolicy.participation='scoped_delegate';
  defaults.knowledgeScope.resources=['report','budget'];
  defaults.disclosureScope.grants=[{resource:'report',recipients:['team']}];
  defaults.authorityEnvelope.grants=[{action:'propose',scope:['roadmap'],approval:'preauthorized'},
    {action:'commit',scope:['roadmap'],approval:'principal_required'}];
  const policy=createMeetingClass({classId:'weekly',defaults});
  const ledger=openMissionLedger(path.join(dir,'missions'),{authorize});
  const mission=instantiateMeetingClass(policy,{missionId:'m'});
  const row=ledger.create(mission,'p');
  return {dir,ledger,policy,mission,binding:row.binding};
}
test('exact class trust replaces meeting approval, preserves independent effective policies and audit',t=>{
  const {dir,ledger,policy,mission,binding}=setup(t);
  assert.throws(()=>ledger.requireAttendance('m',binding,'p'));
  const trust=ledger.trustClass(policy,'p');
  const row=ledger.delegate('m',binding,'p',trust.generation);
  assert.equal(row.history.at(-1).approval.generation,trust.generation);
  assert.equal(row.history.some(h=>h.action==='approve'),false);
  const reopened=openMissionLedger(path.join(dir,'missions'),{authorize:()=>true});
  assert.deepEqual(reopened.requireAttendance('m',binding,'p').mission,mission);
  reopened.transition('m','activate',binding,'p');
  const request={participantId:'team',meetingId:'meeting',request:'budget?',interpretation:'budget',
    resources:['budget'],recipients:['team'],action:'propose',scope:'roadmap',evidence:[]};
  const d=evaluateAuthority(mission,request);
  assert.equal(d.access.effect,'allow'); assert.equal(d.disclosure.effect,'deny');
  assert.equal(d.action.effect,'allow');
  assert.equal(evaluateAuthority(mission,{...request,action:'commit'}).action.effect,'escalate');
  reopened.revokeClass(trust.generation,'p');
  assert.throws(()=>ledger.requireAttendance('m',binding,'p'));
  ledger.trustClass(policy,'p'); // Regrant never resurrects old delegated approvals.
  assert.throws(()=>ledger.requireAttendance('m',binding,'p'));
});
test('class snapshot, binding, principal and authenticated host decisions fail closed',t=>{
  let mode=true;
  const {ledger,policy,mission,binding}=setup(t,r=>{
    if(r.action==='trust_class') assert.equal(r.classTrust.policy.classId,'weekly');
    return mode;
  });
  for(const denied of [undefined,Promise.resolve(true),false]) {
    mode=denied; assert.throws(()=>ledger.trustClass(policy,'p'));
  }
  mode=true;
  assert.throws(()=>ledger.trustClass(policy,'outsider'));
  const trust=ledger.trustClass(policy,'p');
  assert.throws(()=>ledger.delegate('m',{...binding,revision:2},'p',trust.generation));
  assert.throws(()=>ledger.delegate('m',binding,'outsider',trust.generation));
  assert.throws(()=>ledger.delegate('m',binding,'p','unknown'));
  const other=structuredClone(policy); other.revision++;
  const wrong=ledger.trustClass(other,'p');
  assert.throws(()=>ledger.delegate('m',binding,'p',wrong.generation));
  mode=false; assert.throws(()=>ledger.delegate('m',binding,'p',trust.generation));
  mode=true;
  const broadened=structuredClone(mission); broadened.missionId='b';
  broadened.knowledgeScope.resources.push('secret');
  assert.throws(()=>ledger.create(broadened,'p'));
  ledger.delegate('m',binding,'p',trust.generation);
  ledger.transition('m','revoke',binding,'p');
  assert.throws(()=>ledger.delegate('m',binding,'p',trust.generation));
});
test('portable runtime rechecks class revocation and retains identity and capture consent gates',async t=>{
  for(const revoke of [false,true]) {
    const {dir,ledger,policy,binding}=setup(t);
    const trust=ledger.trustClass(policy,'p'); ledger.delegate('m',binding,'p',trust.generation);
    const identity=openDelegateIdentity(path.join(dir,'identity'),{authorize:()=>true});
    identity.create(policy.defaults.delegateIdentity,'p');
    const calls=[];
    const adapter={async discover(){return [{meetingId:'meeting'}];},async prepare(){},async join(){},
      async identify(c){assert.match(c.presentation.disclosure,/AI delegate/);
        return {meetingId:'meeting',auditId:c.presentation.auditId,identityDisplayed:true,attendanceDisclosed:true};},
      async attend(){calls.push('attend');},async leave(){calls.push('leave');},async finalize(){}};
    const runtime=new DelegateRuntime({adapter,identity,ledger,directory:path.join(dir,'runtime'),
      missionId:'m',binding,actorId:'p',authorize:r=>r.operation!=='recording_consent'});
    await runtime.discover();await runtime.prepare('meeting');await runtime.join();await runtime.identify();
    await runtime.attend();
    if(revoke) ledger.revokeClass(trust.generation,'p');
    await assert.rejects(runtime.attend(revoke?{audio:false,screen:false}:{audio:true,screen:false}));
    assert.deepEqual(calls,['attend','leave']);
  }
});
test('narrowed missions retain restrictions and modification clears delegated approval',t=>{
  const {ledger,policy}=setup(t);
  const trust=ledger.trustClass(policy,'p');
  const mission=instantiateMeetingClass(policy,{missionId:'narrow',overrides:{
    knowledgeScope:{resources:['report']},authorityEnvelope:{default:'deny',grants:[]},
    meetingPolicy:{...policy.defaults.meetingPolicy,participation:'observer'}}});
  let row=ledger.create(mission,'p');
  row=ledger.delegate('narrow',row.binding,'p',trust.generation);
  assert.deepEqual(ledger.requireAttendance('narrow',row.binding,'p').mission,mission);
  const replacement=structuredClone(mission);replacement.revision++;
  row=ledger.transition('narrow','modify',row.binding,'p',replacement);
  assert.equal(row.approval,null);
  assert.throws(()=>ledger.requireAttendance('narrow',row.binding,'p'));
  ledger.delegate('narrow',row.binding,'p',trust.generation);
  ledger.revokeClass(trust.generation,'p');
  assert.throws(()=>ledger.requireAttendance('narrow',row.binding,'p'));
  // An explicit principal review and approval remains an independent path.
  row=ledger.transition('narrow','modify',row.binding,'p',{...replacement,revision:3});
  for(const action of ['review','approve']) row=ledger.transition('narrow',action,row.binding,'p');
  assert.equal(ledger.requireAttendance('narrow',row.binding,'p').mission.revision,3);
});
