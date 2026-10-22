/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, symlinkSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { evidenceObject, importEvidence, validateEvidence } from '../mcp-server/evidence.js';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'evidence-'));
  t.after(() => rmSync(root, { recursive:true, force:true }));
  writeFileSync(join(root,'speech.json'), JSON.stringify({ transcription:[
    { text:' Ship Friday ', offsets:{from:1000,to:2000} }, { text:'Who owns it?' }, { text:' ' }
  ] }));
  mkdirSync(join(root,'frames'));
  writeFileSync(join(root,'frames/index.json'), JSON.stringify({ frames:[{ocrText:'Launch plan',offsetMs:1500}] }));
  const options = { root, meetingId:'meetey-123', whisperPath:'speech.json', frameIndexPath:'frames/index.json' };
  return { root, options, bundle:importEvidence(options) };
}
const derivation = (type, support, extra={}) => evidenceObject({ type, text:'Ship Friday', basis:'observed',
  provenance:[{kind:'object',id:support.id}], producer:{tool:'reviewer',version:'1'}, ...extra });

test('deterministic portable export preserves exact source bytes and unknown timing', t => {
  const {root, options, bundle} = fixture(t);
  const before = readFileSync(join(root,'speech.json'));
  assert.deepEqual(importEvidence(options),bundle);
  assert.equal(bundle.objects.length,3);
  assert.equal(bundle.objects[0].text,' Ship Friday ');
  assert.equal(bundle.objects[1].fromMs,null);
  assert.equal(bundle.objects[1].speaker,null);
  assert.equal(bundle.objects[2].type,'screen_observation');
  assert.deepEqual(JSON.parse(execFileSync(process.execPath,['cli/index.js','evidence','meetey-123',root,'speech.json','frames/index.json'],{encoding:'utf8'})),bundle);
  assert.deepEqual(readFileSync(join(root,'speech.json')),before);
  assert.deepEqual(validateEvidence(JSON.parse(JSON.stringify(bundle)),{root}),bundle);
});

test('all assertion types require support, inference requires rationale, actions are records only', t => {
  const {root,bundle} = fixture(t), support=bundle.objects[0];
  for (const type of ['claim','decision','action','question']) {
    const extra = type === 'action' ? {assignee:null,due:null,status:'proposed'} : {};
    const o = derivation(type,support,extra);
    validateEvidence({...bundle,objects:[...bundle.objects,o]},{root});
    assert.throws(()=>validateEvidence({...bundle,objects:[evidenceObject({...o,provenance:[]})]}),/support required/);
    assert.throws(()=>validateEvidence({...bundle,objects:[...bundle.objects,evidenceObject({...o,basis:'inferred'})]}),/rationale/);
  }
  const inferred = derivation('claim',support,{basis:'inferred',rationale:'Friday is the likely target.'});
  const decision = derivation('decision',inferred);
  assert.throws(()=>validateEvidence({...bundle,objects:[...bundle.objects,inferred,decision]}),/inference cannot/);
  validateEvidence({...bundle,objects:[...bundle.objects,inferred,derivation('decision',inferred,{basis:'inferred',rationale:'Interpretation of target.'})]},{root});
});

test('fail closed on tampering, missing references, invalid selectors and authority fields', t => {
  const {root,bundle} = fixture(t);
  const replace = o => ({...bundle, objects:[evidenceObject(o),...bundle.objects.slice(1)]});
  const source = bundle.objects[0];
  assert.throws(()=>validateEvidence({...bundle,schemaVersion:99}),/version/);
  assert.throws(()=>validateEvidence({...bundle,authority:'act'}),/unknown fields/);
  assert.throws(()=>validateEvidence(replace({...source,authority:'act'})),/unknown fields/);
  assert.throws(()=>validateEvidence({...bundle,objects:[derivation('claim',{id:'absent'})]}),/missing supporting/);
  assert.throws(()=>validateEvidence({...bundle,objects:[...bundle.objects,source]}),/duplicate/);
  assert.throws(()=>validateEvidence(replace({...source,fromMs:-1})),/range/);
  assert.throws(()=>validateEvidence(replace({...source,fromMs:1500}),{root}),/metadata does not match/);
  assert.throws(()=>validateEvidence(replace({...source,text:'invented'}),{root}),/match source/);
  assert.throws(()=>validateEvidence(replace({...source,provenance:[{...source.provenance[0],pointer:'/missing'}]}),{root}),/selector/);
  assert.throws(()=>validateEvidence(replace({...source,provenance:[{...source.provenance[0],path:'../secret'}]})),/reference/);
  writeFileSync(join(root,'speech.json'),'{}');
  assert.throws(()=>validateEvidence(bundle,{root}),/content changed/);
});

test('legacy Whisper shape, malformed evidence and symlinks never rewrite sources', t => {
  const {root,options} = fixture(t);
  writeFileSync(join(root,'speech.json'),JSON.stringify({segments:[{sentence:'hello'}]}));
  assert.equal(importEvidence(options).objects[0].text,'hello');
  symlinkSync('speech.json',join(root,'link.json'));
  assert.throws(()=>importEvidence({...options,whisperPath:'link.json'}),/symlink/);
  writeFileSync(join(root,'speech.json'),'{broken');
  assert.throws(()=>importEvidence(options));
  assert.equal(readFileSync(join(root,'speech.json'),'utf8'),'{broken');
});

test('OCR disabled frames are retained on disk without invented observations', t => {
  const {root,options} = fixture(t);
  const path = join(root,'frames/index.json');
  const raw = JSON.stringify({frames:[{file:'frame.jpg',offsetMs:3},{ocrText:null},{ocrText:''}]});
  writeFileSync(path,raw);
  const bundle = importEvidence(options);
  assert.ok(bundle.objects.every(o=>o.type === 'transcript_segment'));
  assert.equal(readFileSync(path,'utf8'),raw);
});
