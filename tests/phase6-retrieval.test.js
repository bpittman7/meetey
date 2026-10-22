/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { retrieveEvidence } from '../mcp-server/retrieval.js';
import { importEvidence, evidenceObject } from '../mcp-server/evidence.js';
import { createManifest, registerDerivation } from '../mcp-server/meeting-manifest.js';
import { searchRecordings } from '../mcp-server/library.js';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(),'retrieval-')), id = 'meetey-1754049600000';
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const wav = join(root,id+'.wav'), source = id+'.wav.json';
  createManifest({sessionId:id,outputPath:wav,startedBy:'mcp',bundleID:'test'});
  const manifestPath = join(root,id+'.meeting.json');
  const manifest = JSON.parse(readFileSync(manifestPath));
  manifest.timestamps.startedAt = '2025-08-01T12:00:00.000Z';
  writeFileSync(manifestPath,JSON.stringify(manifest));
  writeFileSync(wav,'raw');
  writeFileSync(join(root,source),JSON.stringify({transcription:[{text:'API cutover Friday',speaker:'Priya',offsets:{from:1000,to:2000}},{text:'Unknown time'}]}));
  const bundle = importEvidence({root,meetingId:id,whisperPath:source});
  bundle.objects[0] = evidenceObject({...bundle.objects[0],speaker:'Priya'});
  const support = bundle.objects[0];
  bundle.objects.push(evidenceObject({type:'decision',text:'API cutover Friday',basis:'observed',producer:{tool:'review',version:'1'},provenance:[{kind:'object',id:support.id}]}));
  bundle.objects.push(evidenceObject({type:'action',text:'Prepare API cutover',basis:'inferred',rationale:'Proposed followup',assignee:'Priya',due:null,status:'proposed',producer:{tool:'review',version:'1'},provenance:[{kind:'object',id:support.id}]}));
  const path = join(root,'evidence.json');
  writeFileSync(path,JSON.stringify(bundle));
  registerDerivation(wav,path,'evidence',[join(root,source)],{tool:'review',version:'1'});
  return {root,id,source,path,bundle};
}
test('composed filters, transitive provenance and inclusive time retain interpretation',t=>{
  const {root,id,source} = fixture(t);
  const q = {meetingId:id,since:'2025-08-01',until:'2025-08-01',type:'action',participant:'priya',topic:'API cutover',fromMs:2000,toMs:2000,status:'proposed',basis:'inferred',sourcePath:source,producer:'review'};
  const result = retrieveEvidence(root,q);
  assert.equal(result.totalMatching,1);
  const row = result.matches[0];
  assert.equal(row.rationale,'Proposed followup');
  assert.equal(row.sourceReferences[0].pointer,'/transcription/0/text');
  assert.equal(row.supportingObjects.length,1);
  assert.equal(retrieveEvidence(root,{type:'decision',fromMs:1000}).totalMatching,1);
  assert.equal(retrieveEvidence(root,{participant:'Pri'}).totalMatching,0);
  assert.equal(retrieveEvidence(root,{topic:'cut'}).totalMatching,0);
  assert.equal(retrieveEvidence(root,{text:'cut'}).totalMatching,3);
  assert.equal(retrieveEvidence(root,{fromMs:0}).totalMatching,3);
});
test('stable pagination and strict invalid filter handling',t=>{
  const {root} = fixture(t);
  const all = retrieveEvidence(root), one = retrieveEvidence(root,{limit:1}), rest = retrieveEvidence(root,{offset:1});
  assert.equal(one.truncated,true);
  assert.deepEqual([...one.matches,...rest.matches],all.matches);
  for(const q of [{authority:'act'},{limit:0},{offset:-1},{fromMs:3,toMs:2},{since:'2025-02-30'},{type:'unknown'},{topic:'!!!'},{limit:1.5}]) assert.throws(()=>retrieveEvidence(root,q));
});
test('tampering, identity mismatch and symlink bundles fail closed without rewriting',t=>{
  const {root,path,bundle,source} = fixture(t);
  writeFileSync(path,JSON.stringify({...bundle,meetingId:'meetey-123'}));
  assert.equal(retrieveEvidence(root).matches.length,0);
  assert.match(retrieveEvidence(root).diagnostics[0].error,/identity/);
  writeFileSync(path,JSON.stringify(bundle));
  const before = readFileSync(path);
  writeFileSync(join(root,source),'{}');
  assert.equal(retrieveEvidence(root).matches.length,0);
  assert.deepEqual(readFileSync(path),before);
  rmSync(path); symlinkSync(source,path);
  assert.match(retrieveEvidence(root).diagnostics[0].error,/regular/);
});
test('raw fallback remains read-only and markdown search stays compatible',t=>{
  const {root,id,path} = fixture(t);
  const manifestPath = join(root,id+'.meeting.json');
  const manifest = JSON.parse(readFileSync(manifestPath)); manifest.derivedObjects = [];
  writeFileSync(manifestPath,JSON.stringify(manifest)); rmSync(path);
  writeFileSync(join(root,id+'-transcript.md'),'[00:01] API cutover Friday');
  const before = readFileSync(join(root,id+'.wav.json'));
  assert.equal(retrieveEvidence(root).totalMatching,2);
  assert.equal(retrieveEvidence(root,{participant:'Priya'}).totalMatching,0);
  assert.equal(searchRecordings(root,'cutover').matchCount,1);
  assert.deepEqual(readFileSync(join(root,id+'.wav.json')),before);
});
