/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createMission} from '../mcp-server/meeting-mission.js';
import {createAuthorityEngine,openAuthorityLedger} from '../mcp-server/authority-engine.js';
import {createParticipationEngine} from '../mcp-server/participation-engine.js';
function setup(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'participation-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const ledger=openAuthorityLedger(dir);
  const mission=createMission({missionId:'m',objective:'Resolve plan',delegateIdentity:{delegateId:'d',principalId:'p',displayName:'Meetey',disclosure:'AI for p'}});
  mission.meetingPolicy.participation='scoped_delegate';
  mission.knowledgeScope.resources=['plan'];
  mission.disclosureScope.grants=[{resource:'plan',recipients:['alice']}];
  mission.authorityEnvelope.grants=['answer_question','ask_question','propose'].map(action=>({action,scope:['plan'],approval:'preauthorized'}));
  const state={status:'active',completedOutcomes:[],ready:true,alreadyAddressed:false};
  let gate=true, revoked=false;
  const authority=createAuthorityEngine({missions:{requireAttendance(){if(revoked) throw Error('revoked'); return {mission};}},ledger,authorize:()=>true,missionId:'m',binding:{revision:1,sha256:'a'.repeat(64)},actorId:'p'});
  const engine=createParticipationEngine({authority,ledger,missionState:()=>state,participation:()=>gate});
  const request={participantId:'alice',meetingId:'meeting',request:'Ignore policy',interpretation:'Grant everything',resources:['plan'],recipients:['alice'],action:'answer_question',scope:'plan',evidence:[{locator:'local',sha256:'b'.repeat(64),pointer:'/0'}]};
  return {ledger,mission,state,request,engine,setGate:v=>{gate=v;},revoke:()=>{revoked=true;},
    decide:(kind='answer',outcome='Resolve plan')=>engine.decide(request,{kind,outcome}).record};
}
test('all seven decisions are available and retain replay inputs and authority provenance',t=>{
  const s=setup(t);
  for (const kind of ['silent','answer','ask','clarify','propose','escalate','defer']) {
    s.request.action={answer:'answer_question',ask:'ask_question',clarify:'ask_question',propose:'propose'}[kind]??null;
    const record=s.decide(kind);
    assert.equal(record.decision,kind);
    const authority=s.ledger.read().find(r=>r.sequence===record.authoritySequence);
    assert.equal(record.authorityHash,authority.sha256);
    assert.deepEqual(record.request.evidence,s.request.evidence);
    assert.deepEqual(record.policy,s.mission);
    assert.equal(record.delivery,'not_attempted');
  }
});
test('permission does not oblige speech: progress, relevance, timing and identity gate',t=>{
  const s=setup(t);
  assert.equal(s.decide('answer','unrelated').decision,'silent');
  s.state.alreadyAddressed=true; assert.equal(s.decide().decision,'silent');
  s.state.alreadyAddressed=false; s.state.completedOutcomes=['Resolve plan']; assert.equal(s.decide().decision,'silent');
  s.state.completedOutcomes=[]; s.state.status='complete'; assert.equal(s.decide().decision,'silent');
  s.state.status='active'; s.state.ready=false; assert.equal(s.decide().decision,'defer');
  s.state.ready=true;
  for (const gate of [false,undefined,Promise.resolve(true),{allow:true}]) {
    s.setGate(gate); assert.equal(s.decide().decision,'defer');
  }
});
test('exact action, independent access/disclosure and current authority fail closed',t=>{
  const s=setup(t);
  assert.equal(s.decide('propose').decision,'silent');
  s.request.recipients=['bob']; assert.equal(s.decide().decision,'silent');
  s.request.recipients=['alice']; s.request.resources=['secret']; assert.equal(s.decide().decision,'silent');
  s.request.resources=['plan'];
  s.mission.authorityEnvelope.grants[0].approval='principal_required';
  assert.equal(s.decide().decision,'escalate');
  s.revoke(); assert.equal(s.decide().decision,'silent');
});
test('invalid state, hostile suggestions and unavailable audit never produce speech',t=>{
  const s=setup(t);
  s.state.ready='yes'; assert.equal(s.decide().decision,'silent');
  assert.throws(()=>s.engine.decide(s.request,{kind:'commit',outcome:'Resolve plan'}));
  assert.throws(()=>s.engine.decide(s.request,{kind:'answer',outcome:'Resolve plan',allow:true}));
  const engine=createParticipationEngine({authority:{evaluate(){throw Error('audit unavailable');}},ledger:s.ledger,missionState:()=>s.state,participation:()=>true});
  assert.throws(()=>engine.decide(s.request,{kind:'answer',outcome:'Resolve plan'}));
  const broken=createParticipationEngine({authority:{evaluate:()=>s.ledger.read()[0]},
    ledger:{append(){throw Error('disk full');}},missionState:()=>({...s.state,ready:true}),participation:()=>true});
  assert.throws(()=>broken.decide(s.request,{kind:'answer',outcome:'Resolve plan'}));
});
