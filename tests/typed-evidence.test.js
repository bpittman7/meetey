import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { registerTypedEvidence } from '../mcp-server/typed-evidence.js';
import { createManifest } from '../mcp-server/meeting-manifest.js';
import { reasonAcrossMeetings } from '../mcp-server/reasoning.js';

function fixture(t) {
  const root=mkdtempSync(join(process.env.TMPDIR || tmpdir(),'typed-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const meetingId='meetey-1754049600000', wav=join(root,meetingId+'.wav');
  createManifest({sessionId:meetingId,outputPath:wav,startedBy:'mcp',bundleID:'test'});
  writeFileSync(wav,'raw');
  const transcriptPath=meetingId+'.wav.json', notesPath=meetingId+'.md';
  writeFileSync(join(root,transcriptPath),JSON.stringify({transcription:[
    {text:'Choose API',offsets:{from:1000,to:2000}},
    {text:'Prepare launch',offsets:{from:2000,to:4000}},
  ]}));
  writeFileSync(join(root,notesPath),'### Key Decisions\n- **[00:01]** Choose API\n### Action Items\n- [ ] **[00:02]** Prepare launch — Priya · Friday\n');
  return {root,meetingId,transcriptPath,notesPath};
}
const register=f=>registerTypedEvidence(f.root,{meetingId:f.meetingId,notesPath:f.notesPath,transcriptPath:f.transcriptPath});
const typed=r=>r.bundle.objects.filter(o=>['decision','action'].includes(o.type));

test('derives decisions and action items with segment citations',t=>{
  const f=fixture(t), before=readFileSync(join(f.root,f.transcriptPath));
  const r=register(f), [d,a]=typed(r);
  assert.equal(d.type,'decision'); assert.equal(d.text,'Choose API');
  assert.deepEqual(d.citation,{transcript_path:f.transcriptPath,transcript_sha256:createHash('sha256').update(before).digest('hex'),segment_index:0,start:1,end:2});
  assert.equal(a.type,'action'); assert.equal(a.text,'Prepare launch');
  assert.equal(a.assignee,'Priya'); assert.equal(a.due,'Friday'); assert.equal(a.status,'committed');
  assert.equal(a.citation.segment_index,1); assert.deepEqual(r.dropped,[]);
  assert.deepEqual(readFileSync(join(f.root,f.transcriptPath)),before);
  assert.deepEqual(register(f).bundle,r.bundle);
});
test('drops items without a timestamp or containing segment and reports why',t=>{
  const f=fixture(t);
  writeFileSync(join(f.root,f.notesPath),'### Key Decisions\n- No clock\n- **[00:00]** Before\n- **[00:04]** At exclusive end\n- **[00:02]** At next start\n### Action Items\n- [ ] No timestamp — Sam · Monday\n');
  const r=register(f);
  assert.deepEqual(r.dropped.map(d=>d.reason),['no_timestamp','no_segment','no_segment','no_timestamp']);
  assert.equal(typed(r).length,1); assert.equal(typed(r)[0].citation.segment_index,1);
});
test('citation sha256 matches the transcript bytes',t=>{
  const f=fixture(t), r=register(f);
  const expected=createHash('sha256').update(readFileSync(join(f.root,f.transcriptPath))).digest('hex');
  for(const o of typed(r)) assert.equal(o.citation.transcript_sha256,expected);
  writeFileSync(join(f.root,f.transcriptPath),'{}');
  const result=reasonAcrossMeetings(f.root);
  assert.equal(result.evidence.length,0); assert.ok(result.diagnostics.length);
});
test('reason_across_meetings returns the registered items as a timeline',t=>{
  const f=fixture(t), r=register(f), result=reasonAcrossMeetings(f.root);
  const [d,a]=typed(r);
  assert.equal(result.deterministicDerivations.decisionEvolution.timeline[0].id,d.id);
  assert.equal(result.deterministicDerivations.unresolvedActions.records[0].id,a.id);
  for(const o of typed(r)) assert.deepEqual(result.evidence.find(e=>e.id===o.id).citation,o.citation);
  assert.deepEqual(result.diagnostics,[]);
  writeFileSync(join(f.root,f.notesPath),'changed notes');
  assert.equal(reasonAcrossMeetings(f.root).evidence.length,0);
});
test('meetings without typed evidence are unchanged',t=>{
  const f=fixture(t), before=reasonAcrossMeetings(f.root);
  assert.equal(before.evidence.length,2);
  assert.deepEqual(before.deterministicDerivations.decisionEvolution.timeline,[]);
  assert.deepEqual(before.deterministicDerivations.unresolvedActions.records,[]);
  assert.deepEqual(reasonAcrossMeetings(f.root),before);
});
test('rejects escaping paths and malformed identity without registration',t=>{
  const f=fixture(t);
  assert.throws(()=>registerTypedEvidence(f.root,{meetingId:f.meetingId,notesPath:'../outside.md'}));
  assert.throws(()=>registerTypedEvidence(f.root,{meetingId:'unknown'}));
  assert.equal(reasonAcrossMeetings(f.root).evidence.length,2);
});
test('supports seconds-based Whisper segments and rejects altered citation ranges',async t=>{
  const f=fixture(t);
  writeFileSync(join(f.root,f.transcriptPath),JSON.stringify({segments:[
    {text:'Choose API',start:1,end:2}, {text:'Prepare launch',start:2,end:4},
  ]}));
  const r=register(f);
  assert.equal(typed(r).length,2);
  assert.equal(typed(r)[1].citation.start,2);
  const {validateEvidence,evidenceObject}=await import('../mcp-server/evidence.js');
  const bundle=structuredClone(r.bundle);
  const index=bundle.objects.findIndex(o=>o.type==='decision');
  bundle.objects[index]=evidenceObject({...bundle.objects[index],citation:{...bundle.objects[index].citation,end:3}});
  assert.throws(()=>validateEvidence(bundle,{root:f.root}),/citation range mismatch/);
  assert.throws(()=>registerTypedEvidence(f.root,{meetingId:f.meetingId,notesPath:r.path}),/overwrite a source/);
});
