/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { reasonAcrossMeetings } from '../mcp-server/reasoning.js';
import { importEvidence, evidenceObject } from '../mcp-server/evidence.js';
import { createManifest, registerDerivation } from '../mcp-server/meeting-manifest.js';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(),'reasoning-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  for (let i=0;i<3;i++) {
    const id = 'meetey-'+(1754049600000+i*86400000), wav=join(root,id+'.wav');
    createManifest({sessionId:id,outputPath:wav,startedBy:'mcp',bundleID:'test'});
    writeFileSync(wav,'raw');
    const source=id+'.wav.json';
    writeFileSync(join(root,source),JSON.stringify({transcription:[{text:'API cutover Friday',offsets:{from:1000,to:2000}}]}));
    const bundle=importEvidence({root,meetingId:id,whisperPath:source});
    const base={text:'Prepare API cutover',basis:'observed',producer:{tool:'review',version:'1'},provenance:[{kind:'object',id:bundle.objects[0].id}]};
    bundle.objects.push(evidenceObject({...base,type:'decision'}));
    bundle.objects.push(evidenceObject({...base,type:'action',assignee:'Priya',due:null,status:i===2?'completed':'committed'}));
    bundle.objects.push(evidenceObject({...base,type:'action',assignee:null,due:null,status:'unknown',basis:'inferred',rationale:'Possible followup'}));
    const path=join(root,id+'.evidence.json');writeFileSync(path,JSON.stringify(bundle));
    registerDerivation(wav,path,'evidence',[join(root,source)],{tool:'review',version:'1'});
  }
  return root;
}
test('cross-meeting derivations retain evidence, inference labels and distinct completion records',t=>{
  const root=fixture(t), result=reasonAcrossMeetings(root,{topic:'API cutover'});
  assert.equal(result.evidence.length,12);
  const d=result.deterministicDerivations;
  assert.equal(d.decisionEvolution.timeline.length,3);
  assert.equal(d.repeatedCommitments.groups.length,1);
  assert.equal(d.repeatedCommitments.groups[0].meetingCount,2);
  assert.equal(d.unresolvedActions.records.length,5);
  assert.equal(d.unresolvedActions.completionRecords.length,1);
  for (const r of [...d.decisionEvolution.timeline,...d.unresolvedActions.records,...d.repeatedCommitments.groups[0].evidence]) {
    const e=result.evidence.find(e=>e.id===r.id && e.meetingId===r.meetingId);
    assert.ok(e.sourceReferences[0].sha256);
    assert.equal(e.supportingObjects.length,1);
  }
  assert.ok(result.evidence.some(e=>e.basis==='inferred' && e.rationale));
  assert.equal(result.modelInference.status,'withheld');
  assert.equal(reasonAcrossMeetings(root,{participant:'Priya'}).evidence.length,3);
  assert.equal(reasonAcrossMeetings(root,{topic:'unmentioned'}).evidence.length,0);
  for (const q of [{authority:'act'},{limit:1},{since:'bad'},{topic:''},null]) assert.throws(()=>reasonAcrossMeetings(root,q));
});
test('portable relocation, read-only operation and tampered source exclusion',t=>{
  const root=fixture(t), moved=mkdtempSync(join(tmpdir(),'relocated-'));
  t.after(()=>rmSync(moved,{recursive:true,force:true}));
  cpSync(root,moved,{recursive:true});
  assert.deepEqual(reasonAcrossMeetings(root),reasonAcrossMeetings(moved));
  const source=join(moved,'meetey-1754049600000.wav.json'), before=readFileSync(source);
  reasonAcrossMeetings(moved); assert.deepEqual(readFileSync(source),before);
  writeFileSync(source,'{}');
  const result=reasonAcrossMeetings(moved);
  assert.equal(result.scope.complete,false);
  assert.equal(result.evidence.length,8);
  assert.equal(result.deterministicDerivations.repeatedCommitments.groups.length,0);
  assert.ok(result.diagnostics.length);
});
test('reasoning consumes retrieval pages without silently dropping evidence',t=>{
  const root=fixture(t), path=join(root,'meetey-1754049600000.evidence.json');
  const bundle=JSON.parse(readFileSync(path));
  for (let i=0;i<501;i++) bundle.objects.push(evidenceObject({
    type:'decision',text:'Unique decision '+i,basis:'observed',
    producer:{tool:'review',version:'1'},provenance:[{kind:'object',id:bundle.objects[0].id}],
  }));
  writeFileSync(path,JSON.stringify(bundle));
  const result=reasonAcrossMeetings(root);
  assert.equal(result.evidence.length,513);
  assert.equal(result.deterministicDerivations.decisionEvolution.timeline.length,504);
});
