/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createMission,validateMission} from '../mcp-server/meeting-mission.js';
import {createMeetingClass,instantiateMeetingClass} from '../mcp-server/meeting-class.js';
import {openMissionLedger,missionBinding} from '../mcp-server/mission-approval.js';
import {evaluateAuthority} from '../mcp-server/authority-engine.js';
function fixture() {
  const defaults=createMission({missionId:'template',objective:'Review progress',delegateIdentity:{
    delegateId:'delegate',principalId:'principal',displayName:'Meetey',disclosure:'Delegate for principal'}});
  defaults.knowledgeScope.resources=['report','budget'];
  defaults.disclosureScope.grants=[{resource:'report',recipients:['team']}];
  defaults.meetingPolicy.participation='scoped_delegate';
  defaults.authorityEnvelope.grants=[{action:'propose',scope:['roadmap'],approval:'principal_required'}];
  defaults.escalationPolicy={onUnknownAuthority:'escalate',onConflict:'deny',contactId:'principal'};
  return createMeetingClass({classId:'review',defaults});
}
test('templates clone defaults, narrow independently, and preserve identity and consent',()=>{
  const policy=fixture();
  const m=instantiateMeetingClass(policy,{missionId:'weekly',overrides:{knowledgeScope:{resources:['report']},
    authorityEnvelope:{default:'deny',grants:[]},meetingPolicy:{...policy.defaults.meetingPolicy,participation:'observer'}}});
  policy.defaults.objective='Changed later';
  assert.equal(m.objective,'Review progress');
  assert.equal(m.meetingClass.defaults.objective,'Review progress');
  assert.equal(m.meetingPolicy.recordingConsent,'per_meeting_required');
  assert.equal(validateMission(m),m);
});
test('broadening any authority dimension fails closed including direct edits',()=>{
  const conflicting=fixture();
  conflicting.defaults.authorityEnvelope.grants.push({action:'propose',scope:['roadmap'],approval:'preauthorized'});
  assert.throws(()=>instantiateMeetingClass(conflicting,{missionId:'weekly'}));
  const changes=[m=>m.knowledgeScope.resources.push('secret'),
    m=>m.disclosureScope.grants[0].recipients.push('outsider'),
    m=>m.authorityEnvelope.grants[0].scope.push('finance'),
    m=>m.authorityEnvelope.grants[0].approval='preauthorized',
    m=>m.escalationPolicy.onConflict='escalate',
    m=>m.escalationPolicy.contactId='outsider',
    m=>m.delegateIdentity.disclosure='I am the principal',
    m=>m.meetingPolicy.recordingConsent='automatic'];
  for (const change of changes) {
    const m=instantiateMeetingClass(fixture(),{missionId:'weekly'}); change(m);
    assert.throws(()=>validateMission(m));
  }
  const policy=fixture(); policy.defaults.meetingPolicy.participation='supervised';
  assert.throws(()=>instantiateMeetingClass(policy,{missionId:'weekly',overrides:{meetingPolicy:{...policy.defaults.meetingPolicy,participation:'scoped_delegate'}}}));
});
test('class missions retain separate access disclosure and action decisions',()=>{
  const m=instantiateMeetingClass(fixture(),{missionId:'weekly'});
  const d=evaluateAuthority(m,{participantId:'team',meetingId:'weekly',request:'budget?',interpretation:'budget',
    resources:['budget'],recipients:['team'],action:'propose',scope:'roadmap',evidence:[]});
  assert.equal(d.access.effect,'allow'); assert.equal(d.disclosure.effect,'escalate'); assert.equal(d.action.effect,'escalate');
});
test('ledger binds snapshot, requires review and rejects removal or replacement on revision',()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'meetey-class-'));
  try {
    const ledger=openMissionLedger(directory,{authorize:()=>true});
    const m=instantiateMeetingClass(fixture(),{missionId:'weekly'});
    let row=ledger.create(m,'principal');
    assert.throws(()=>ledger.requireAttendance('weekly',row.binding,'principal'));
    for (const mutation of [n=>delete n.meetingClass,n=>n.meetingClass.revision++]) {
      const next=structuredClone(m); next.revision++; mutation(next);
      assert.throws(()=>ledger.transition('weekly','modify',row.binding,'principal',next));
    }
    row=ledger.transition('weekly','review',row.binding,'principal');
    row=ledger.transition('weekly','approve',row.binding,'principal');
    assert.deepEqual(ledger.requireAttendance('weekly',row.binding,'principal').mission,m);
    const changed=structuredClone(m); changed.meetingClass.revision++;
    assert.notDeepEqual(missionBinding(changed),row.binding);
  } finally {fs.rmSync(directory,{recursive:true,force:true});}
});
