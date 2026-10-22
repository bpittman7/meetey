/* Copyright 2026 John Joseph. Licensed under Apache-2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs, { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync, symlinkSync, existsSync, readdirSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { reconstructLegacy } from '../mcp-server/legacy-reconstruction.js';
import { scanLibrary, listRecordings, getRecording, deleteRecording } from '../mcp-server/library.js';
import { registerDerivation, readManifest } from '../mcp-server/meeting-manifest.js';

function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'legacy-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test('date queries retain front matter and session fallback after publication', t=>{
  const dir=fixture(t);
  writeFileSync(join(dir,'meetey-1700000000000.wav'),'audio');
  writeFileSync(join(dir,'meetey-1700000000000.md'),'---\nrecorded: 2023-11-15\n---\n## Notes');
  writeFileSync(join(dir,'meetey-1700100000000.wav'),'audio');
  const dates=()=>listRecordings(dir,{since:'2023-11-14',until:'2023-11-17'}).recordings.map(r=>({sessionId:r.sessionId,date:r.date,recordedAt:r.recordedAt,dateBasis:r.dateBasis}));
  const before=dates();
  const byDate=before.map(r=>getRecording(dir,{date:r.date}).sessionId);
  reconstructLegacy(dir,{write:true});
  assert.deepEqual(dates(),before);
  assert.deepEqual(before.map(r=>getRecording(dir,{date:r.date}).sessionId),byDate);
  assert.deepEqual(new Set(before.map(r=>r.dateBasis)),new Set(['front_matter_claim','session_id']));
});

test('verified derivations preserve unknown capture metadata and keepNotes retains provenance',t=>{
  const dir=fixture(t), id='meetey-123', audio=join(dir,id+'.wav');
  writeFileSync(audio,'raw');
  writeFileSync(join(dir,id+'.md'),'notes');
  mkdirSync(join(dir,id+'-frames'));
  writeFileSync(join(dir,id+'-frames/frame.jpg'),'frame');
  reconstructLegacy(dir,{write:true});
  writeFileSync(join(dir,id+'-transcript.md'),'transcript');
  assert.equal(registerDerivation(audio,id+'-transcript.md','transcript',[audio],'local-test'),true);
  const m=readManifest(dir,id);
  assert.deepEqual(m.derivedObjects.find(r=>r.kind==='transcript').inputs,[id+'.wav']);
  assert.ok(Number.isFinite(Date.parse(m.timestamps.updatedAt)));
  for(const key of ['createdAt','startedAt','stoppedAt']) assert.equal(m.timestamps[key],null);
  assert.equal(m.lifecycle.state,'unknown');
  assert.equal(scanLibrary(dir)[0].files.frames.fileCount,1);
  const sidecar=readFileSync(join(dir,id+'.meeting.json'),'utf8');
  deleteRecording(dir,{sessionId:id,keepNotes:true,confirm:true});
  assert.equal(existsSync(audio),false);
  assert.equal(readFileSync(join(dir,id+'.meeting.json'),'utf8'),sidecar);
  assert.ok(existsSync(join(dir,id+'.md')));
  assert.ok(existsSync(join(dir,id+'-transcript.md')));
});

test('fresh directories produce equivalent incomplete-record manifests',t=>{
  const dirs=[fixture(t),fixture(t)];
  for(const dir of dirs) {
    writeFileSync(join(dir,'meetey-1.md'),'notes without audio');
    writeFileSync(join(dir,'meetey-2-transcript.md'),'standalone transcript');
  }
  assert.deepEqual(reconstructLegacy(dirs[0]),reconstructLegacy(dirs[1]));
  const result=reconstructLegacy(dirs[0],{write:true});
  assert.equal(result.results.length,2);
  assert.ok(result.results.every(r=>r.status==='created' && r.manifest.artifacts.length===0));
  assert.equal(result.results[1].manifest.derivedObjects[0].kind,'transcript');
});

test('symlinks are reported and duplicate artifact kinds block publication',t=>{
  const dir=fixture(t);
  writeFileSync(join(dir,'meetey-1.md'),'notes');
  writeFileSync(join(dir,'other.md'),'---\nsession: meetey-1\n---');
  symlinkSync('meetey-1.md',join(dir,'meetey-2.md'));
  const result=reconstructLegacy(dir,{write:true});
  assert.deepEqual(result.issues,[{path:'meetey-2.md',reason:'symlink_ignored'}]);
  assert.equal(result.results[0].reason,'ambiguous_evidence');
  assert.equal(existsSync(join(dir,'meetey-1.meeting.json')),false);
});

test('concurrent sidecar publication wins without replacement or leftover temporary files',t=>{
  const dir=fixture(t);
  writeFileSync(join(dir,'meetey-1.wav'),'raw');
  const original=fs.linkSync;
  const sidecar=join(dir,'meetey-1.meeting.json');
  fs.linkSync=(source,target)=>{
    writeFileSync(target,'concurrent sidecar',{flag:'wx'});
    return original(source,target);
  };
  syncBuiltinESMExports();
  let result;
  try { result=reconstructLegacy(dir,{write:true}); }
  finally { fs.linkSync=original; syncBuiltinESMExports(); }
  assert.equal(result.results[0].status,'blocked');
  assert.match(result.results[0].reason,/EEXIST/);
  assert.equal(readFileSync(sidecar,'utf8'),'concurrent sidecar');
  assert.deepEqual(readdirSync(dir).sort(),['meetey-1.meeting.json','meetey-1.wav']);
});

test('deterministic preview, exclusive idempotent publication and immutable evidence', t=>{
  const dir=mkdtempSync(join(tmpdir(),'legacy-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const raw={'meetey-123.wav':'raw bytes','meetey-123.wav.json':'{broken',
    'named.md':'---\nsession: meetey-123\nrecorded: yesterday\n---\n## Notes',
    'named-transcript.md':'[00:01] hello'};
  for(const [p,text] of Object.entries(raw)) writeFileSync(join(dir,p),text);
  mkdirSync(join(dir,'meetey-123-frames'));
  writeFileSync(join(dir,'meetey-123-frames/index.json'),'invalid');
  const first=reconstructLegacy(dir);
  assert.deepEqual(reconstructLegacy(dir),first);
  assert.equal(first.results[0].manifest.derivedObjects.length,3);
  assert.equal(first.results[0].manifest.timestamps.startedAt,null);
  assert.equal(reconstructLegacy(dir,{write:true}).results[0].status,'created');
  const path=join(dir,'meetey-123.meeting.json'), saved=readFileSync(path,'utf8');
  assert.equal(reconstructLegacy(dir,{write:true}).results[0].status,'preserved');
  assert.equal(readFileSync(path,'utf8'),saved);
  for(const [p,text] of Object.entries(raw)) assert.equal(readFileSync(join(dir,p),'utf8'),text);
  assert.equal(scanLibrary(dir)[0].hasVideo,true);
});

test('conflicts, unresolved markdown and unsupported sidecars are surfaced',t=>{
  const dir=mkdtempSync(join(tmpdir(),'legacy-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
  writeFileSync(join(dir,'meetey-1.md'),'---\nsession: meetey-2\n---');
  writeFileSync(join(dir,'orphan-transcript.md'),'evidence');
  writeFileSync(join(dir,'meetey-3.wav'),'audio');
  const path=join(dir,'meetey-3.meeting.json'); writeFileSync(path,'{"schemaVersion":99}');
  const result=reconstructLegacy(dir,{write:true});
  assert.equal(result.results.length,3);
  assert.ok(result.results.every(r=>r.status === 'blocked'));
  assert.equal(result.issues.length,2);
  assert.equal(readFileSync(path,'utf8'),'{"schemaVersion":99}');
});
