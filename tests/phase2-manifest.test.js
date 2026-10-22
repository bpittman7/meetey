/*
 * Copyright 2026 John Joseph
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createManifest, readManifest, manifestPath, atomicWriteManifest, finishManifest, registerDerivation, updateManifest } from '../mcp-server/meeting-manifest.js';
import { scanLibrary } from '../mcp-server/library.js';
import { writeSessionTranscript } from '../mcp-server/transcript.js';
import { writeActive, readActive } from '../mcp-server/session-state.js';

function fixture(t, startedBy='mcp', screen=false) {
  const root=mkdtempSync(join(tmpdir(),'meetey-manifest-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const dir=join(root,'recordings'), id='meetey-1790000000000', wav=join(dir,id+'.wav');
  const m=createManifest({sessionId:id,outputPath:wav,framesDir:screen ? join(dir,id+'-frames'):null,startedBy,bundleID:'com.google.Chrome',windowID:42});
  return {root,dir,id,wav,m,path:manifestPath(dir,id)};
}
test('both entry sources persist portable versioned identity, capture mode and canonical library metadata',t=>{
  for(const source of ['mcp','watch']) {
    const f=fixture(t,source,true);
    assert.equal(readManifest(f.dir,f.id).identity.delegate,null);
    assert.equal(f.m.source.scope,'app_on_selected_display');
    assert.equal(f.m.captureMode,'audio_screen');
    assert.equal(f.m.source.startedBy,source);
    writeFileSync(f.wav,'synthetic raw evidence');
    const result=scanLibrary(f.dir)[0];
    assert.equal(result.manifest.meetingId,f.id);
    assert.equal(result.recordedAt,f.m.timestamps.startedAt);
    assert.equal(result.files.audio.path,f.wav);
    assert.throws(()=>createManifest({sessionId:f.id,outputPath:f.wav,startedBy:source,bundleID:'app'}),/exists/);
    const fresh=spawnSync(process.execPath,['--input-type=module','-e',
      "import { readManifest } from './mcp-server/meeting-manifest.js'; console.log(readManifest(process.argv[1],process.argv[2]).meetingId)",f.dir,f.id],{encoding:'utf8'});
    assert.equal(fresh.status,0,fresh.stderr); assert.equal(fresh.stdout.trim(),f.id);
  }
});
test('failed replacement and interrupted temporary writes preserve committed manifest and raw evidence',t=>{
  const f=fixture(t); writeFileSync(f.wav,'raw');
  const original=readFileSync(f.path);
  writeFileSync(f.path+'.crashed.tmp','{"schemaVersion":');
  assert.deepEqual(readFileSync(f.path),original);
  assert.equal(scanLibrary(f.dir)[0].manifest.meetingId,f.id);
  const blocked=join(f.dir,'blocked');mkdirSync(blocked);
  assert.throws(()=>atomicWriteManifest(blocked,f.m));
  assert.equal(readdirSync(f.dir).filter(n=>n.endsWith('.tmp')).length,1);
  const invalid=structuredClone(f.m);invalid.artifacts[0].path='../outside.wav';
  assert.throws(()=>atomicWriteManifest(f.path,invalid),/Invalid/);
  assert.deepEqual(readFileSync(f.path),original);
  assert.equal(readFileSync(f.wav,'utf8'),'raw');
});
test('unsupported or malformed schema remains visible without rewrite; legacy files remain discoverable',t=>{
  const f=fixture(t);writeFileSync(f.wav,'raw');
  for(const text of ['{broken',JSON.stringify({...f.m,schemaVersion:99})]) {
    writeFileSync(f.path,text);
    assert.equal(updateManifest(f.wav,m=>{m.lifecycle.state='completed';}),false);
    assert.equal(readFileSync(f.path,'utf8'),text);
    const r=scanLibrary(f.dir)[0];assert.ok(r.manifestError);assert.ok(r.files.audio);
  }
  rmSync(f.path);assert.ok(scanLibrary(f.dir)[0].files.audio);
});
test('completion and stale-process recovery change metadata only; provenance binds local derivatives',t=>{
  const f=fixture(t);writeFileSync(f.wav,'raw');
  const json=f.wav+'.json';
  const raw=JSON.stringify({segments:[{text:'Hello',offsets:{from:0,to:1000}}]});
  writeFileSync(json,raw);
  registerDerivation(f.wav,json,'whisper_json',[f.wav],{tool:'whisper.cpp',model:'local.bin'});
  writeSessionTranscript({recordingsDir:f.dir,sessionId:f.id,jsonPath:json});
  finishManifest(f.wav);
  let m=readManifest(f.dir,f.id);
  assert.equal(m.lifecycle.state,'completed');assert.ok(m.timestamps.stoppedAt);
  assert.deepEqual(m.derivedObjects.map(r=>r.inputs),[[f.id+'.wav'],[f.id+'.wav.json']]);
  assert.equal(readFileSync(json,'utf8'),raw);assert.equal(readFileSync(f.wav,'utf8'),'raw');
  // A child exited before metadata was consumed. Use its dead PID.
  const child=spawnSync(process.execPath,['-e','']);
  updateManifest(f.wav,m=>{m.lifecycle.state='recording';m.timestamps.stoppedAt=null;});
  writeActive(f.root,{pid:child.pid,sessionId:f.id,outputPath:f.wav});
  assert.equal(readActive(f.root),null);
  m=readManifest(f.dir,f.id);assert.equal(m.lifecycle.state,'interrupted');assert.equal(m.timestamps.stoppedAt,null);
  assert.equal(readFileSync(f.wav,'utf8'),'raw');
});
