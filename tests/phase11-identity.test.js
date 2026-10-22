/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {openDelegateIdentity} from '../mcp-server/delegate-identity.js';
import {createMission} from '../mcp-server/meeting-mission.js';
import {openMissionLedger} from '../mcp-server/mission-approval.js';
function setup(t,participation='observer') {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'meetey-identity-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const identity={delegateId:'ai',principalId:'p',displayName:'Meetey',disclosure:'Observing on behalf of p'};
  const store=openDelegateIdentity(dir,{authorize:()=>true});
  store.create(identity,'p');
  const ledger=openMissionLedger(path.join(dir,'missions'),{authorize:()=>true});
  const mission=createMission({missionId:'m',objective:'Observe',delegateIdentity:identity});
  mission.meetingPolicy.participation=participation;
  ledger.create(mission,'p');
  for (const action of ['review','approve']) ledger.transition('m',action,ledger.get('m').binding,'p');
  return {dir,store,ledger,identity,binding:ledger.get('m').binding};
}
test('persistent identity, explicit adapter presentation and durable detached audit',t=>{
  const {dir,store,ledger,identity,binding}=setup(t);
  assert.throws(()=>store.create(identity,'p'));
  const reopened=openDelegateIdentity(dir,{authorize:()=>true});
  assert.deepEqual(reopened.get().identity,identity);
  const p=reopened.prepareAttendance(ledger,'m',binding,'p','meeting1');
  assert.equal(p.role,'observer'); assert.match(p.displayName,/AI delegate/);
  assert.equal(p.authority.actions,'not_evaluated');
  const file=path.join(dir,`attendance-${p.auditId}.json`);
  p.identity.displayName='human';
  assert.equal(JSON.parse(fs.readFileSync(file)).identity.displayName,'Meetey');
  assert.equal(store.get().identity.displayName,'Meetey');
  ledger.transition('m','revoke',binding,'p');
  assert.throws(()=>store.prepareAttendance(ledger,'m',binding,'p','meeting1'));
  assert.equal(fs.readdirSync(dir).filter(f=>f.startsWith('attendance-')).length,1);
});
test('role never grants actions; unknown authority and identity mismatches fail closed',t=>{
  const {dir,store,ledger,binding}=setup(t,'supervised');
  const p=store.prepareAttendance(ledger,'m',binding,'p','meeting2');
  assert.equal(p.role,'authorized_participant');
  assert.equal(p.participation,'supervised');
  assert.equal(p.authority.access,'not_evaluated');
  for (const authorize of [()=>false,()=>undefined,()=>Promise.resolve(true),()=>{throw Error();}]) {
    assert.throws(()=>openDelegateIdentity(dir,{authorize}).prepareAttendance(ledger,'m',binding,'p','meeting2'));
  }
  assert.throws(()=>store.prepareAttendance(ledger,'m',binding,'ai','meeting2'));
  assert.throws(()=>store.prepareAttendance(ledger,'m',{...binding,sha256:'bad'},'p','meeting2'));
  const data=store.get(); data.identity.delegateId='other';
  fs.writeFileSync(path.join(dir,'identity.json'),JSON.stringify(data));
  assert.throws(()=>store.prepareAttendance(ledger,'m',binding,'p','meeting2'));
  fs.writeFileSync(path.join(dir,'identity.json'),'{');
  assert.throws(()=>store.get());
});
test('no default authorization or human identity',t=>{
  const {dir,identity}=setup(t);
  assert.throws(()=>openDelegateIdentity(dir));
  const store=openDelegateIdentity(path.join(dir,'new'),{authorize:()=>true});
  assert.throws(()=>store.create({...identity,delegateId:'p'},'p'));
  assert.throws(()=>store.create({...identity,displayName:'Human\nAI'},'p'));
  assert.throws(()=>store.create(identity,'ai'));
});
