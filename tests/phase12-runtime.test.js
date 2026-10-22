/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DelegateRuntime} from '../mcp-server/delegate-runtime.js';
import {openDelegateIdentity} from '../mcp-server/delegate-identity.js';
import {openMissionLedger} from '../mcp-server/mission-approval.js';
import {createMission} from '../mcp-server/meeting-mission.js';
function setup(t,authorize=()=>true,overrides={}) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'meetey-runtime-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const identity=openDelegateIdentity(path.join(dir,'identity'),{authorize:()=>true});
  const delegate={delegateId:'ai',principalId:'p',displayName:'Meetey',disclosure:'AI observing for p'};
  identity.create(delegate,'p');
  const ledger=openMissionLedger(path.join(dir,'missions'),{authorize:()=>true});
  ledger.create(createMission({missionId:'m',objective:'Observe',delegateIdentity:delegate}),'p');
  for (const action of ['review','approve']) ledger.transition('m',action,ledger.get('m').binding,'p');
  const binding=ledger.get('m').binding, calls=[];
  const adapter={
    async discover(){calls.push('discover');return [{meetingId:'meeting'}];},
    async prepare(c){calls.push('prepare');assert.match(c.presentation.displayName,/AI delegate/);},
    async join(c){calls.push('join');assert.match(c.presentation.disclosure,/AI delegate/);},
    async identify(c){calls.push('identify');return {meetingId:c.meeting.meetingId,auditId:c.presentation.auditId,identityDisplayed:true,attendanceDisclosed:true};},
    async acknowledgeRecording(c){return {meetingId:c.meeting.meetingId,auditId:c.presentation.auditId,recordingDisclosed:true,capture:c.capture};},
    async attend(c){calls.push('attend');assert.equal(c.presentation.authority.actions,'not_evaluated');},
    async leave(){calls.push('leave');}, async finalize(){calls.push('finalize');},...overrides};
  const runtime=new DelegateRuntime({adapter,identity,ledger,authorize,directory:path.join(dir,'runtime'),missionId:'m',binding,actorId:'p'});
  return {runtime,identity,ledger,binding,calls,dir};
}
async function ready(runtime){await runtime.discover();await runtime.prepare('meeting');await runtime.join();await runtime.identify();}
test('portable lifecycle, detached snapshots and local replay journal',async t=>{
  const {runtime,calls,dir}=setup(t);
  const meetings=await runtime.discover(); meetings[0].meetingId='other';
  const p=await runtime.prepare('meeting');p.identity.displayName='Human';
  await runtime.join();await runtime.identify();await runtime.attend();await runtime.attend({audio:true,screen:true});
  await runtime.leave();await runtime.finalize();
  assert.equal(runtime.state,'finalized');
  assert.deepEqual(calls,['discover','prepare','join','identify','attend','attend','leave','finalize']);
  const records=fs.readdirSync(path.join(dir,'runtime')).map(f=>JSON.parse(fs.readFileSync(path.join(dir,'runtime',f))));
  assert.ok(records.some(r=>r.event==='identity:acknowledged'));
  assert.ok(records.some(r=>r.event==='attendance:authorized' && r.capture.screen));
  const acknowledged=records.find(r=>r.event==='identity:acknowledged').receipt.auditId;
  for (const r of records.filter(r=>r.event==='attendance:authorized')) {
    assert.equal(r.presentationAuditId,acknowledged);
    assert.ok(r.checkAuditId && r.checkAuditId!==acknowledged);
  }
  assert.ok(records.every(r=>r.binding.sha256 && r.runId));
  await assert.rejects(runtime.join(),/Invalid/);
});
test('unknown, async and throwing authority deny before entry',async t=>{
  for (const authorize of [()=>undefined,()=>Promise.resolve(true),()=>{throw Error('no');}]) {
    const {runtime,calls}=setup(t,authorize);await runtime.discover();
    await assert.rejects(runtime.prepare('meeting'),/Authority denied/);
    assert.deepEqual(calls,['discover']);
  }
});
test('attendance cannot substitute for separate access and capture consent',async t=>{
  for (const denied of ['access','recording_consent','screen_capture_consent']) {
    const {runtime,calls}=setup(t,r=>r.operation!==denied);await ready(runtime);
    await assert.rejects(runtime.attend({audio:true,screen:true}),/Authority denied/);
    assert.ok(!calls.includes('attend'));assert.equal(calls.at(-1),'leave');
  }
});
test('identity receipt required and no attend before identify',async t=>{
  const {runtime,calls}=setup(t,()=>true,{async identify(){return {identityDisplayed:true};}});
  await runtime.discover();await runtime.prepare('meeting');await runtime.join();
  await assert.rejects(runtime.attend(),/Invalid/);
  await assert.rejects(runtime.identify(),/not acknowledged/);
  assert.equal(calls.at(-1),'leave');assert.ok(!calls.includes('attend'));
});
test('revocation before or during attendance stops and leaves',async t=>{
  for (const during of [false,true]) {
    let revoke;
    const {runtime,ledger,binding,calls}=setup(t,()=>true,during?{async attend(){calls.push('attend');revoke();}}:{});
    revoke=()=>ledger.transition('m','revoke',binding,'p');await ready(runtime);
    if (!during) revoke();
    await assert.rejects(runtime.attend());assert.equal(calls.at(-1),'leave');
    assert.equal(runtime.state,'failed');await runtime.finalize();
  }
});
test('partial join failure retries cleanup and blocks finalization while joined',async t=>{
  let leaves=0;
  const {runtime}=setup(t,()=>true,{async join(){throw Error('partial');},async leave(){if (++leaves<3) throw Error('offline');}});
  await runtime.discover();await runtime.prepare('meeting');await assert.rejects(runtime.join(),/partial/);
  await assert.rejects(runtime.finalize(),/Leave must succeed/);
  await runtime.leave();await runtime.finalize();assert.equal(leaves,3);
});
test('overlapping operations rejected',async t=>{
  let release;
  const {runtime}=setup(t,()=>true,{discover:()=>new Promise(resolve=>{release=resolve;})});
  const pending=runtime.discover();await assert.rejects(runtime.discover(),/in progress/);
  release([{meetingId:'meeting'}]);await pending;
});
test('invalid capture mode fails closed',async t=>{
  const {runtime,calls}=setup(t);
  await ready(runtime);await assert.rejects(runtime.attend({audio:true}),/capture mode/);
  assert.ok(!calls.includes('attend'));await runtime.finalize();
});
test('journal failure prevents external entry',async t=>{
  const {runtime,calls,dir}=setup(t);await runtime.discover();await runtime.prepare('meeting');
  fs.rmSync(path.join(dir,'runtime'),{recursive:true});
  await assert.rejects(runtime.join());assert.ok(!calls.includes('join'));
});
test('revocation between preparation and join denies entry',async t=>{
  const {runtime,ledger,binding,calls}=setup(t);await runtime.discover();await runtime.prepare('meeting');
  ledger.transition('m','revoke',binding,'p');await assert.rejects(runtime.join());
  assert.ok(!calls.includes('join'));
});

test('capturing steps require exact disclosure receipts including escalations',async t=>{
  for (const wrong of ['missing','meeting','audit','mode','disclosed','escalation']) {
    let previous;
    const {runtime,calls}=setup(t,()=>true,{async acknowledgeRecording(c){
      if (wrong==='missing') return;
      const receipt={meetingId:wrong==='meeting'?'other':c.meeting.meetingId,
        auditId:wrong==='audit'?'old':c.presentation.auditId,
        recordingDisclosed:wrong!=='disclosed',
        capture:wrong==='mode'?{audio:false,screen:false}:c.capture};
      if(wrong==='escalation') return previous??=receipt;
      return receipt;
    }});
    await ready(runtime);await runtime.attend();
    if(wrong==='escalation') await runtime.attend({audio:true,screen:false});
    await assert.rejects(runtime.attend({audio:true,screen:true}),/Recording disclosure/);
    assert.equal(calls.filter(c=>c==='attend').length,wrong==='escalation'?2:1);
    assert.equal(calls.at(-1),'leave');
  }
});
test('presentation changes after identification fail closed',async t=>{
  for(const field of ['displayName','disclosure','role','requirements']) {
    const {runtime,identity,calls}=setup(t);await ready(runtime);
    const original=identity.prepareAttendance;
    identity.prepareAttendance=(...args)=>{
      const p=original(...args);p[field]=field==='requirements'?{changed:true}:'changed';return p;
    };
    await assert.rejects(runtime.attend(),/presentation changed/);
    assert.ok(!calls.includes('attend'));assert.equal(calls.at(-1),'leave');
  }
});
test('capture getters are read once and cloned values are validated',async t=>{
  const {runtime,calls}=setup(t);await ready(runtime);let reads=0;
  await runtime.attend({get audio(){return ++reads===1?false:'bad';},screen:false});
  assert.equal(reads,1);
  await assert.rejects(runtime.attend({get audio(){return 'bad';},screen:false}),/capture mode/);
  assert.equal(calls.filter(c=>c==='attend').length,1);
});
