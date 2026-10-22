/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createMission} from '../mcp-server/meeting-mission.js';
import {openMissionLedger,missionBinding} from '../mcp-server/mission-approval.js';
function setup(t,authorize = () => true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'meetey-approval-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const ledger = openMissionLedger(dir,{authorize});
  const mission = createMission({missionId:'m1',objective:'Observe',delegateIdentity:{delegateId:'meetey',principalId:'p',displayName:'Meetey',disclosure:'AI delegate for p'}});
  return {dir,ledger,mission};
}
const step = (l,a) => l.transition('m1',a,l.get('m1').binding,'p');
test('durable lifecycle, detached reads and terminal completion',t=>{
  const {dir,ledger:l,mission:m} = setup(t);
  l.create(m,'p'); m.objective = 'mutated';
  assert.equal(l.get('m1').mission.objective,'Observe');
  assert.throws(()=>l.requireAttendance('m1',l.get('m1').binding,'p'));
  assert.throws(()=>step(l,'approve'));
  step(l,'review'); step(l,'approve');
  const reopened = openMissionLedger(dir,{authorize:()=>true});
  const permit = reopened.requireAttendance('m1',l.get('m1').binding,'p');
  assert.equal(permit.delegateIdentity.delegateId,'meetey');
  step(l,'activate'); step(l,'complete');
  assert.throws(()=>l.requireAttendance('m1',permit.binding,'p'));
  assert.throws(()=>step(l,'modify'));
  assert.equal(l.get('m1').history.length,5);
});
test('authority edits invalidate approval and stale requests; rejection and revocation deny attendance',t=>{
  const {ledger:l,mission:m} = setup(t);
  l.create(m,'p'); step(l,'review'); step(l,'approve');
  const old = l.get('m1').binding;
  const next = {...m,revision:2,knowledgeScope:{resources:['private']}};
  l.transition('m1','modify',old,'p',next);
  assert.equal(l.get('m1').approval,null);
  assert.throws(()=>l.transition('m1','review',old,'p'));
  assert.throws(()=>l.requireAttendance('m1',old,'p'));
  step(l,'review'); step(l,'reject');
  assert.throws(()=>step(l,'approve'));
  const third = {...next,revision:3};
  l.transition('m1','modify',missionBinding(next),'p',third);
  step(l,'review'); step(l,'approve'); step(l,'activate'); step(l,'revoke');
  assert.throws(()=>l.requireAttendance('m1',missionBinding(third),'p'));
  assert.equal(l.get('m1').history[0].mission.knowledgeScope.resources.length,0);
});
test('unknown, throwing, asynchronous and forged authority fail closed',t=>{
  const {dir,ledger:l,mission:m} = setup(t);
  l.create(m,'p'); step(l,'review');
  for (const authorize of [()=>false,()=>undefined,()=>({allow:true}),()=>Promise.resolve(true),()=>{throw Error('deny');}]) {
    const other = openMissionLedger(dir,{authorize});
    assert.throws(()=>step(other,'approve'));
  }
  assert.throws(()=>l.transition('m1','approve',missionBinding(m),'meetey'));
  assert.throws(()=>l.transition('m1','toString',missionBinding(m),'p'));
  assert.throws(()=>l.requireAttendance('unknown',missionBinding(m),'p'));
  assert.equal(l.get('m1').state,'review');
});
test('lock contention and damaged storage fail closed without replacing ledger',t=>{
  const {dir,ledger:l,mission:m} = setup(t);
  l.create(m,'p');
  fs.mkdirSync(path.join(dir,'missions.lock'));
  assert.throws(()=>step(l,'review'));
  fs.rmdirSync(path.join(dir,'missions.lock'));
  const file = path.join(dir,'missions.json');
  const db = JSON.parse(fs.readFileSync(file)); db.records[0].mission.objective='changed';
  fs.writeFileSync(file,JSON.stringify(db));
  assert.throws(()=>step(l,'review'));
  fs.writeFileSync(file,'{'); assert.throws(()=>l.get('m1'));
});
