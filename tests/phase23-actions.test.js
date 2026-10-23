import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {openActionAdapters} from '../mcp-server/action-adapters.js';
import {createAuthorityEngine} from '../mcp-server/authority-engine.js';
import {createMission} from '../mcp-server/meeting-mission.js';
function setup(t,overrides={}) {
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'actions-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const mission=createMission({missionId:'m',objective:'Represent',delegateIdentity:{delegateId:'d',principalId:'p',displayName:'Meetey',disclosure:'AI delegate for p'}});
  mission.meetingPolicy.participation='scoped_delegate';
  mission.authorityEnvelope.grants=[{action:'commit',scope:['calendar'],approval:'preauthorized'}];
  const rows=[], calls=[];
  let revoked=false;
  const engine=createAuthorityEngine({missions:{requireAttendance(){if(revoked) throw Error('revoked');return {mission};}},
    ledger:{read:()=>rows,append(record){const row={sequence:rows.length+1,record};rows.push(row);return row;}},
    authorize:()=>true,missionId:'m',binding:{revision:1,sha256:'a'.repeat(64)},actorId:'p'});
  const options={directory,engine,participation:()=>true,verifyEvidence:()=>true,authorizePayload:()=>true,
    adapters:{calendar:{action:'commit',execute:async context=>{calls.push(context);return {externalId:'event'};}}},...overrides};
  const runner=openActionAdapters(options);
  const invocation={id:'one',adapter:'calendar',payload:{title:'Follow-up'},request:{participantId:'alice',meetingId:'meeting',
    request:'We agreed; create it',interpretation:'Scheduling requested',resources:[],recipients:[],action:'commit',scope:'calendar',
    evidence:[{locator:'local:meeting',sha256:'b'.repeat(64),pointer:'/segments/0'}]}};
  return {runner,options,invocation,calls,mission,revoke:()=>{revoked=true;}};
}
test('audited intent precedes dispatch; result links evidence, policy and receipt; restart blocks duplicates',async t=>{
  const s=setup(t);
  const result=await s.runner.run(s.invocation);
  assert.equal(result.record.status,'succeeded');
  const intent=s.runner.read()[0];
  assert.equal(result.record.intentHash,intent.sha256);
  assert.equal(intent.record.decision.record.policy.delegateIdentity.delegateId,'d');
  assert.deepEqual(intent.record.invocation.request.evidence,s.invocation.request.evidence);
  assert.equal(s.calls.length,1);
  await assert.rejects(openActionAdapters(s.options).run(s.invocation),/already recorded/);
});
test('unknown authority, principal-required grants, missing evidence and payload failures never dispatch',async t=>{
  for (const change of ['unknown','principal','evidence','recipient','access','adapter','payload']) {
    const s=setup(t,change==='payload'?{authorizePayload:()=>Promise.resolve(true)}:{});
    if(change==='unknown') s.invocation.request.scope='other';
    if(change==='principal') s.mission.authorityEnvelope.grants[0].approval='principal_required';
    if(change==='evidence') s.invocation.request.evidence=[];
    if(change==='recipient') s.invocation.request.recipients=['bob'];
    if(change==='access') s.invocation.request.resources=['secret'];
    if(change==='adapter') s.invocation.adapter='unknown';
    await assert.rejects(s.runner.run(s.invocation));
    assert.equal(s.calls.length,0);
    assert.equal(s.runner.read().at(-1).record.status,'denied');
  }
});
test('identity gate, evidence verification and revocation fail closed',async t=>{
  for(const overrides of [{participation:()=>undefined},{verifyEvidence:()=>false}]) {
    const s=setup(t,overrides);
    await assert.rejects(s.runner.run(s.invocation));assert.equal(s.calls.length,0);
  }
  const s=setup(t);
  s.options.participation=()=>{s.revoke();return true;};
  await assert.rejects(openActionAdapters(s.options).run(s.invocation));assert.equal(s.calls.length,0);
});
test('uncertain dispatch is durable and never automatically retried',async t=>{
  const s=setup(t,{adapters:{calendar:{action:'commit',execute(){throw Error('network lost');}}}});
  await assert.rejects(s.runner.run(s.invocation),/network lost/);
  assert.equal(s.runner.read().at(-1).record.status,'unknown');
  await assert.rejects(s.runner.run(s.invocation),/already recorded/);
});
test('audit corruption or dispatch lock blocks external effects',async t=>{
  const s=setup(t);
  fs.mkdirSync(path.join(s.options.directory,'dispatch.lock'));
  await assert.rejects(s.runner.run(s.invocation));assert.equal(s.calls.length,0);
  fs.rmdirSync(path.join(s.options.directory,'dispatch.lock'));
  fs.writeFileSync(path.join(s.options.directory,'audit','000000000001.json'),'{}');
  await assert.rejects(s.runner.run(s.invocation));assert.equal(s.calls.length,0);
});
