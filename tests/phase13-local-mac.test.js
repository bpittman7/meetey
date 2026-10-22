/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {EventEmitter} from 'node:events';
import {LocalMacMeetingAdapter} from '../mcp-server/local-mac-adapter.js';
import {writeActive} from '../mcp-server/session-state.js';
import {DelegateRuntime} from '../mcp-server/delegate-runtime.js';
import {openDelegateIdentity} from '../mcp-server/delegate-identity.js';
import {openMissionLedger} from '../mcp-server/mission-approval.js';
import {createMission} from '../mcp-server/meeting-mission.js';

function fixture(t,fail=false,hang=false) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'meetey-phase13-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  let launches=0, listings=0, args;
  const presence={attach:async()=>true,detach:async()=>true,
    identify:async c=>({meetingId:c.meeting.meetingId,auditId:c.presentation.auditId,identityDisplayed:true,attendanceDisclosed:true}),
    recording:async c=>({meetingId:c.meeting.meetingId,auditId:c.presentation.auditId,recordingDisclosed:true,capture:c.capture})};
  const adapter=new LocalMacMeetingAdapter({meeteyDir:dir,captureBinary:'/trusted/capture',platform:'darwin',presence,
    listWindows:()=>{listings++; return [{bundleID:'com.google.Chrome',windowID:7,title:'Meet',isOnScreen:true}];},
    launch:(_binary,a)=>{
      launches++; args=a;
      const child=new EventEmitter(); child.pid=process.pid;
      child.kill=()=>{setImmediate(()=>child.emit('close',0,null)); return true;};
      fs.writeFileSync(a[a.indexOf('--output')+1],Buffer.alloc(80,7));
      if (!hang) setImmediate(()=>{
        child.emit('close',fail ? 1 : 0,null);
      }); return child;
    }});
  const context=async()=>({runId:'run-1',meeting:(await adapter.discover())[0],presentation:{auditId:'audit-1',displayName:'Meetey AI delegate'}});
  return {adapter,context,presence,dir,stats:()=>({launches,listings,args})};
}
test('supervised local capture preserves raw bytes and bound provenance through finalize',async t=>{
  const f=fixture(t), c=await f.context();
  await f.adapter.prepare(c); await f.adapter.join(c); await f.adapter.identify(c);
  assert.equal(f.stats().launches,0);
  const step={...c,capture:{audio:true,screen:true}};
  await f.adapter.acknowledgeRecording(step); await f.adapter.attend(step);
  const folder=path.join(f.dir,'recordings');
  const wav=path.join(folder,fs.readdirSync(folder).find(n=>n.endsWith('.wav')));
  const before=fs.readFileSync(wav);
  const manifest=JSON.parse(fs.readFileSync(path.join(folder,fs.readdirSync(folder).find(n=>n.endsWith('.meeting.json')))));
  assert.equal(manifest.lifecycle.state,'completed');
  assert.equal(manifest.provenance.find(p=>p.event==='local_adapter_capture').presentationAuditId,'audit-1');
  assert.ok(f.stats().args.includes('--menu-bar')); assert.ok(f.stats().args.includes('--stop-after'));
  assert.ok(!f.stats().args.includes('--window'));
  await assert.rejects(f.adapter.attend(step),/Fresh recording/);
  await f.adapter.leave(c); await f.adapter.finalize(c);
  assert.deepEqual(fs.readFileSync(wav),before);
});
test('missing disclosure, screen-only and substituted context fail before launch',async t=>{
  const f=fixture(t), c=await f.context(); await f.adapter.prepare(c); await f.adapter.join(c);
  f.presence.identify=async()=>({identityDisplayed:true});
  await assert.rejects(f.adapter.identify(c),/disclosure/);
  await assert.rejects(f.adapter.attend({...c,capture:{audio:true,screen:false}}),/Identification/);
  await assert.rejects(f.adapter.join({...c,runId:'other'}),/binding/);
  assert.equal(f.stats().launches,0); await f.adapter.leave(c);
});
test('enumeration never competes with existing capture',async t=>{
  const f=fixture(t); writeActive(f.dir,{pid:process.pid,sessionId:'manual'});
  await assert.rejects(f.adapter.discover(),/active/); assert.equal(f.stats().listings,0);
});
test('failed capture retains evidence and releases active state',async t=>{
  const f=fixture(t,true),c=await f.context(); await f.adapter.prepare(c); await f.adapter.join(c); await f.adapter.identify(c);
  const step={...c,capture:{audio:true,screen:false}};
  await f.adapter.acknowledgeRecording(step); await assert.rejects(f.adapter.attend(step),/interrupted/);
  assert.equal(fs.existsSync(path.join(f.dir,'state','active.json')),false);
  await f.adapter.leave(c); await f.adapter.finalize(c);
  const folder=path.join(f.dir,'recordings');
  assert.ok(fs.readdirSync(folder).some(n=>n.endsWith('.wav')));
});
test('non-Mac construction fails closed',()=>{
  assert.throws(()=>new LocalMacMeetingAdapter({platform:'linux'}),/macOS/);
});
test('adapter leave stops an in-flight child and permits finalization',async t=>{
  const f=fixture(t,false,true),c=await f.context();
  await f.adapter.prepare(c); await f.adapter.join(c); await f.adapter.identify(c);
  const step={...c,capture:{audio:true,screen:false}};
  await f.adapter.acknowledgeRecording(step);
  const pending=f.adapter.attend(step);
  await assert.rejects(f.adapter.discover(),/active/);
  await f.adapter.leave(c); await pending; await f.adapter.finalize();
  assert.equal(fs.existsSync(path.join(f.dir,'state','active.json')),false);
});
test('screen-only fails closed and partial attachment requires successful detach',async t=>{
  const f=fixture(t),c=await f.context(); await f.adapter.prepare(c);
  f.presence.attach=async()=>{throw Error('partial');};
  await assert.rejects(f.adapter.join(c),/partial/);
  await assert.rejects(f.adapter.finalize(),/Detach/);
  await f.adapter.identify(c);
  await assert.rejects(f.adapter.attend({...c,capture:{audio:false,screen:true}}),/screen-only/);
  f.presence.detach=async()=>false;
  await assert.rejects(f.adapter.leave(c),/detach/);
  await assert.rejects(f.adapter.finalize(),/Detach/);
  f.presence.detach=async()=>true; await f.adapter.leave(c); await f.adapter.finalize();
  assert.equal(f.stats().launches,0);
});
test('real portable runtime composes local adapter with independent consent gates',async t=>{
  for (const allowed of [true,false]) {
    const f=fixture(t);
    const identity=openDelegateIdentity(path.join(f.dir,'identity'),{authorize:()=>true});
    const delegate={delegateId:'ai',principalId:'p',displayName:'Meetey',disclosure:'AI observing for p'};
    identity.create(delegate,'p');
    const ledger=openMissionLedger(path.join(f.dir,'missions'),{authorize:()=>true});
    ledger.create(createMission({missionId:'m',objective:'Observe',delegateIdentity:delegate}),'p');
    for (const action of ['review','approve']) ledger.transition('m',action,ledger.get('m').binding,'p');
    const runtime=new DelegateRuntime({adapter:f.adapter,identity,ledger,
      authorize:r=>r.operation!=='recording_consent' || allowed,
      directory:path.join(f.dir,'runtime'),missionId:'m',binding:ledger.get('m').binding,actorId:'p'});
    const [meeting]=await runtime.discover(); await runtime.prepare(meeting.meetingId);
    await runtime.join(); await runtime.identify();
    if (allowed) {await runtime.attend({audio:true,screen:false}); await runtime.leave();}
    else await assert.rejects(runtime.attend({audio:true,screen:false}),/Authority denied/);
    await runtime.finalize(); assert.equal(runtime.state,'finalized');
    assert.equal(f.stats().launches,allowed ? 1 : 0);
  }
});
