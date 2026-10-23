/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createVoiceRuntime} from '../mcp-server/voice-runtime.js';
const request={participantId:'a',meetingId:'m',request:'answer',interpretation:'answer',resources:['r'],recipients:['a'],action:'answer_question',scope:'s',evidence:[]};
function setup() {
  const rows=[],writes=[];
  const s={allowed:true,gate:true,stops:0};
  s.options={identity:{delegateId:'d',principalId:'p',displayName:'Meetey',disclosure:'AI delegate for p'},
    provider:{local:true,async synthesize(){return new Uint8Array([1,2]);}},
    route:{id:'meeting-m-microphone',write(audio,metadata){writes.push({audio,metadata});},stop(){s.stops++;}},
    authority:{evaluate(){return {sequence:1,sha256:'audit',record:{decisions:Object.fromEntries(['access','disclosure','action'].map(k=>[k,{effect:s.allowed?'allow':'deny'}]))}};}},
    ledger:{append(row){rows.push(structuredClone(row));}},participation:()=>s.gate,approveDelivery:()=>true};
  s.start=()=>createVoiceRuntime(s.options);
  return Object.assign(s,{rows,writes});
}
test('local speech is identity-bound, audited and authority checked at output',async()=>{
  const s=setup(),v=s.start();
  assert.equal((await v.speak({request,text:'Answer'})).status,'completed');
  assert.equal(s.writes.length,1);
  assert.equal(s.writes[0].metadata.identity.delegateId,'d');
  assert.equal(s.rows[1].authorityHash,'audit');
  assert.equal(s.rows[1].sha256.length,64);
  assert.equal(v.status().state,'idle');
});
test('revocation during synthesis, unknown gates and text approval fail closed',async()=>{
  for (const mode of ['revoke','gate','approval','audit']) {
    const s=setup();
    if(mode==='revoke') s.options.provider.synthesize=async()=>{s.allowed=false;return new Uint8Array([1]);};
    if(mode==='gate') s.gate={allow:true};
    if(mode==='approval') s.options.approveDelivery=()=>Promise.resolve(true);
    if(mode==='audit') s.options.ledger.append=()=>{throw Error('Disk');};
    const v=s.start();
    await assert.rejects(v.speak({request,text:'Answer'}));
    assert.equal(s.writes.length,0);
    assert.equal(v.status().state,'idle');
  }
});
test('barge-in cancels generation; late audio cannot enter a new turn',async()=>{
  const s=setup();let finish;
  s.options.provider.synthesize=()=>new Promise(resolve=>{finish=resolve;});
  const v=s.start(),pending=v.speak({request,text:'Answer'});
  await assert.rejects(v.speak({request,text:'Overlap'}));
  v.setOtherSpeaking(true);
  await assert.rejects(v.speak({request,text:'Overlap'}));
  v.setOtherSpeaking(false);
  finish(new Uint8Array([1]));
  assert.equal((await pending).status,'interrupted');
  assert.equal(s.writes.length,0);assert.equal(s.stops,1);
});
test('playback interruption flushes output and route failure disables reuse',async()=>{
  const s=setup();let finish;
  s.options.route.write=()=>new Promise(resolve=>{finish=resolve;});
  const v=s.start(),pending=v.speak({request,text:'Answer'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(v.status().state,'speaking');
  v.interrupt();finish();
  assert.equal((await pending).status,'interrupted');
  s.options.route.stop=()=>{throw Error('Device lost');};
  const next=v.speak({request,text:'Again'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.throws(()=>v.interrupt());finish();await next;
  await assert.rejects(v.speak({request,text:'Again'}));
});
test('no remote providers, implicit identity, audience-free or non-speech actions',async()=>{
  const s=setup();
  assert.throws(()=>createVoiceRuntime({...s.options,provider:{...s.options.provider,local:false}}));
  assert.throws(()=>createVoiceRuntime({...s.options,identity:{}}));
  const v=s.start();
  for(const r of [{...request,recipients:[]},{...request,action:'commit'}])
    await assert.rejects(v.speak({request:r,text:'Answer'}));
  v.close();await assert.rejects(v.speak({request,text:'Answer'}));
});
test('each independent permission is required and failed dispatch audit blocks output',async()=>{
  for (const blocked of ['access','disclosure','action','audit']) {
    const s=setup();
    if (blocked==='audit') s.options.ledger.append=row=>{if(row.kind==='voice_audio_dispatch') throw Error('Disk');};
    else s.options.authority.evaluate=()=>({record:{decisions:Object.fromEntries(['access','disclosure','action'].map(k=>[k,{effect:k===blocked?'escalate':'allow'}]))}});
    const v=s.start();
    await assert.rejects(v.speak({request,text:'Answer'}));
    assert.equal(s.writes.length,0);
  }
});
