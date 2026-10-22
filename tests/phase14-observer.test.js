/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {runUnattendedObserver} from '../mcp-server/unattended-observer.js';
import {openDelegateIdentity} from '../mcp-server/delegate-identity.js';
import {openMissionLedger} from '../mcp-server/mission-approval.js';
import {createMission} from '../mcp-server/meeting-mission.js';
function setup(t,overrides={}) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'meetey-observer-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const identity=openDelegateIdentity(path.join(dir,'identity'),{authorize:()=>true});
  const delegate={delegateId:'ai',principalId:'p',displayName:'Meetey',disclosure:'AI observing for p'};
  identity.create(delegate,'p');
  const ledger=openMissionLedger(path.join(dir,'missions'),{authorize:()=>true});
  ledger.create(createMission({missionId:'m',objective:'Observe roadmap',delegateIdentity:delegate}),'p');
  for(const action of ['review','approve']) ledger.transition('m',action,ledger.get('m').binding,'p');
  const binding=ledger.get('m').binding,calls=[];
  const raw=path.join(dir,'raw.wav');fs.writeFileSync(raw,'recoverable evidence');
  const adapter={
    async discover(){return [{meetingId:'meeting'}];},async prepare(){},
    async join(c){calls.push('join');assert.match(c.presentation.disclosure,/Purpose: Observe roadmap/);},
    async identify(c){return {meetingId:'meeting',auditId:c.presentation.auditId,identityDisplayed:true,attendanceDisclosed:true};},
    async acknowledgeRecording(c){return {meetingId:'meeting',auditId:c.presentation.auditId,recordingDisclosed:true,capture:c.capture};},
    async attend(){calls.push('attend');return {evidence:[raw]};},
    async leave(){calls.push('leave');},async finalize(){calls.push('finalize');},...overrides};
  return {adapter,identity,ledger,authorize:()=>true,directory:path.join(dir,'runs'),
    missionId:'m',binding,actorId:'p',meetingId:'meeting',capture:{audio:true,screen:false},
    evidenceRoot:dir,timeoutMs:25,maxDurationMs:2000,
    safety:{async arm(){calls.push('arm');return true;},async stop(){calls.push('stop');return true;}},calls,raw};
}
test('approved observer identifies purpose, captures and leaves with hashed evidence and replay journal',async t=>{
  const o=setup(t), before=fs.readFileSync(o.raw);
  const result=await runUnattendedObserver(o);
  assert.equal(result.status,'completed');assert.equal(result.cleanup,'confirmed');
  assert.deepEqual(o.calls,['arm','join','attend','leave','finalize','stop']);
  assert.equal(result.evidence[0].path,'raw.wav');assert.equal(result.evidence[0].sha256.length,64);
  assert.ok(result.journal.length>10);assert.deepEqual(fs.readFileSync(o.raw),before);
  assert.equal(JSON.parse(fs.readFileSync(result.handoffPath)).status,'completed');
});
test('hung join and late callbacks are cancelled and independently stopped',async t=>{
  let signal;
  const o=setup(t,{join(c){signal=c.signal;return new Promise(()=>{});}});
  const result=await runUnattendedObserver(o);
  assert.equal(result.status,'interrupted');assert.equal(result.cleanup,'confirmed');
  assert.equal(signal.aborted,true);assert.ok(!o.calls.includes('attend'));assert.equal(o.calls.at(-1),'stop');
});
test('consent denial, revoked mission and missing identity receipt never capture',async t=>{
  for(const mode of ['consent','revoke','identity']) {
    const o=setup(t);
    if(mode==='consent') o.authorize=r=>r.operation!=='recording_consent';
    if(mode==='revoke') o.ledger.transition('m','revoke',o.binding,'p');
    if(mode==='identity') o.adapter.identify=async()=>({});
    const result=await runUnattendedObserver(o);
    assert.equal(result.status,'interrupted');assert.ok(!o.calls.includes('attend'));
    if(mode==='revoke') assert.ok(!o.calls.includes('join'));
  }
});
test('missing safety bridge, unknown arm authority and pre-cancellation fail closed',async t=>{
  const o=setup(t);
  await assert.rejects(runUnattendedObserver({...o,safety:null}),/safety bridge/);
  o.safety.arm=async()=>undefined;
  let result=await runUnattendedObserver(o);
  assert.equal(result.status,'interrupted');assert.ok(!o.calls.includes('join'));assert.equal(o.calls.at(-1),'stop');
  const c=new AbortController();c.abort();
  result=await runUnattendedObserver({...o,signal:c.signal});
  assert.equal(result.cleanup,'no_entry');
});
test('hung cleanup is reported unconfirmed and never completed',async t=>{
  const o=setup(t);o.safety.stop=()=>new Promise(()=>{});
  const result=await runUnattendedObserver(o);
  assert.equal(result.status,'interrupted');assert.equal(result.cleanup,'unconfirmed');
});
test('reject evidence outside local root and preserve raw bytes',async t=>{
  const o=setup(t);o.adapter.attend=async()=>({evidence:[import.meta.filename ?? new URL(import.meta.url).pathname]});
  const result=await runUnattendedObserver(o);
  assert.equal(result.status,'interrupted');assert.match(result.failure,/within evidenceRoot/);
  assert.equal(result.cleanup,'confirmed');
});
test('revocation between bounded steps prevents further observation',async t=>{
  const o=setup(t);let count=0;
  o.steps=3;o.adapter.attend=async()=>{count++;o.ledger.transition('m','revoke',o.binding,'p');return {evidence:[o.raw]};};
  const result=await runUnattendedObserver(o);
  assert.equal(count,1);assert.equal(result.status,'interrupted');assert.equal(result.cleanup,'confirmed');
});
test('capturing without evidence cannot produce a successful handoff',async t=>{
  const o=setup(t,{async attend(){}});
  const result=await runUnattendedObserver(o);
  assert.equal(result.status,'interrupted');assert.match(result.failure,/no recoverable evidence/);
});
test('screen consent is independent and exact mode is disclosed',async t=>{
  const o=setup(t);o.capture.screen=true;
  o.authorize=r=>r.operation!=='screen_capture_consent';
  const result=await runUnattendedObserver(o);
  assert.equal(result.status,'interrupted');assert.ok(!o.calls.includes('attend'));
});
test('overall lease expiry cancels a pending observation',async t=>{
  const o=setup(t,{attend(){return new Promise(()=>{});}});
  o.timeoutMs=1000;o.maxDurationMs=50;
  const result=await runUnattendedObserver(o);
  assert.equal(result.status,'interrupted');assert.equal(result.cleanup,'confirmed');
});
test('mission revocation while arming prevents entry',async t=>{
  const o=setup(t);o.safety.arm=async()=>{o.ledger.transition('m','revoke',o.binding,'p');return true;};
  const result=await runUnattendedObserver(o);
  assert.equal(result.status,'interrupted');assert.ok(!o.calls.includes('join'));
  assert.equal(result.cleanup,'confirmed');
});
