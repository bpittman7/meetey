/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import { readFileSync, lstatSync } from 'node:fs';
import { join, relative } from 'node:path';
import { scanLibrary } from './library.js';
import { readManifest } from './meeting-manifest.js';
import { importEvidence, validateEvidence } from './evidence.js';

const types = ['transcript_segment','screen_observation','claim','decision','action','question'];
export const retrievalProperties = Object.fromEntries([
  ...['meetingId','since','until','participant','topic','text','sourcePath','producer'].map(k=>[k,{type:'string'}]),
  ['type',{type:'string',enum:types}], ['basis',{type:'string',enum:['observed','inferred']}],
  ['status',{type:'string',enum:['proposed','committed','completed','unknown']}],
  ...['fromMs','toMs','offset','limit'].map(k=>[k,{type:'integer',minimum:k === 'limit' ? 1 : 0,...(k === 'limit' ? {maximum:500} : {})}]),
]);
const norm = s=>s.normalize('NFKC').trim().toLowerCase();
const words = s=>norm(s).match(/[\p{L}\p{N}_]+/gu)?.join(' ') ?? '';
function regular(path) { try { return lstatSync(path).isFile(); } catch { return false; } }
function validateQuery(q) {
  if (!q || typeof q !== 'object' || Array.isArray(q)) throw Error('Invalid retrieval query');
  for (const [k,v] of Object.entries(q)) {
    const spec = retrievalProperties[k];
    if (!spec || (spec.type === 'integer' ? !Number.isSafeInteger(v) || v < spec.minimum || v > (spec.maximum ?? Infinity) : typeof v !== 'string' || !v.trim()) || spec.enum && !spec.enum.includes(v)) throw Error('Invalid retrieval filter: '+k);
  }
  for (const k of ['since','until']) if(q[k] && (!/^\d{4}-\d{2}-\d{2}$/.test(q[k]) || !Number.isFinite(Date.parse(q[k])) || new Date(q[k]).toISOString().slice(0,10) !== q[k])) throw Error('Invalid date');
  if(q.since && q.until && q.since > q.until || q.fromMs !== undefined && q.toMs !== undefined && q.fromMs > q.toMs) throw Error('Reversed retrieval range');
  if(q.topic && !words(q.topic)) throw Error('Topic requires words');
}
/** Read-only local operator retrieval. Metadata never grants delegate authority.
 * Topic is a contiguous whole-word phrase, participant an exact speaker/assignee.
 * Time ranges are inclusive and may come from transitive supporting observations.
 */
export function retrieveEvidence(root, query = {}) {
  validateQuery(query);
  const matches = [], diagnostics = [];
  for(const record of scanLibrary(root).sort((a,b)=>a.sessionId.localeCompare(b.sessionId))) {
    if(query.meetingId && record.sessionId !== query.meetingId || query.since && (!record.date || record.date < query.since) || query.until && (!record.date || record.date > query.until)) continue;
    const bundles = [];
    let refs = [];
    if(record.files.manifest) {
      try { refs = readManifest(root,record.sessionId).derivedObjects.filter(r=>r.kind === 'evidence'); }
      catch(e) { diagnostics.push({meetingId:record.sessionId,error:e.message}); }
    }
    for(const ref of refs) {
      try {
        const path = join(root,ref.path);
        if(!regular(path)) throw Error('Evidence bundle must be a regular file');
        const bundle = validateEvidence(JSON.parse(readFileSync(path,'utf8')),{root});
        if(bundle.meetingId !== record.sessionId) throw Error('Evidence meeting identity mismatch');
        bundles.push(bundle);
      } catch(e) { diagnostics.push({meetingId:record.sessionId,path:ref.path,error:e.message}); }
    }
    // Existing local Whisper/OCR can be read without publishing a bundle or rewriting raw evidence.
    if(!refs.length && /^meetey-\d+$/.test(record.sessionId)) {
      const whisperPath = record.files.audio && relative(root,record.files.audio.path)+'.json';
      const frameIndexPath = record.files.frames && relative(root,join(record.files.frames.path,'index.json'));
      for(const opts of [whisperPath && {whisperPath},frameIndexPath && {frameIndexPath}].filter(Boolean)) {
        const path = Object.values(opts)[0];
        if(!regular(join(root,path))) continue;
        try { bundles.push(importEvidence({root,meetingId:record.sessionId,...opts})); }
        catch(e) { diagnostics.push({meetingId:record.sessionId,path,error:e.message}); }
      }
    }
    const rows = new Map();
    for(const bundle of bundles) {
      const byId = new Map(bundle.objects.map(o=>[o.id,o]));
      for(const object of bundle.objects) {
        const support = new Map();
        function visit(o) { if(support.has(o.id)) return; support.set(o.id,o); for(const p of o.provenance) if(p.kind === 'object') visit(byId.get(p.id)); }
        visit(object);
        const sourceReferences = [...support.values()].flatMap(o=>o.provenance.filter(p=>p.kind === 'source'));
        const timeRanges = [...support.values()].flatMap(o=>o.type === 'transcript_segment' && o.fromMs !== null ? [[o.fromMs,o.toMs ?? o.fromMs]] : o.type === 'screen_observation' && o.offsetMs !== null ? [[o.offsetMs,o.offsetMs]] : []);
        rows.set(object.id,{...object,sourceReferences,timeRanges,supportingObjects:[...support.values()].filter(o=>o.id !== object.id)});
      }
    }
    for(const row of rows.values()) {
      if(query.type && row.type !== query.type || query.basis && row.basis !== query.basis || query.status && row.status !== query.status || query.producer && row.producer.tool !== query.producer) continue;
      if(query.participant && ![row.speaker,row.assignee].some(p=>typeof p === 'string' && norm(p) === norm(query.participant))) continue;
      if(query.text && !norm(row.text).includes(norm(query.text)) || query.topic && !(' '+words(row.text)+' ').includes(' '+words(query.topic)+' ')) continue;
      if(query.sourcePath && !row.sourceReferences.some(p=>p.path === query.sourcePath)) continue;
      if((query.fromMs !== undefined || query.toMs !== undefined) && !row.timeRanges.some(([start,end])=>end >= (query.fromMs ?? 0) && start <= (query.toMs ?? Infinity))) continue;
      matches.push({meetingId:record.sessionId,title:record.title,date:record.date,verification:'source_verified',...row});
    }
  }
  matches.sort((a,b)=>a.meetingId.localeCompare(b.meetingId) || a.id.localeCompare(b.id));
  const offset = query.offset ?? 0, limit = query.limit ?? 40;
  return {totalMatching:matches.length,offset,limit,truncated:offset+limit < matches.length,matches:matches.slice(offset,offset+limit),diagnostics};
}
