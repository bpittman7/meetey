/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0. */
import { readFileSync, writeFileSync, renameSync, unlinkSync, lstatSync, realpathSync } from 'node:fs';
import { join, resolve, relative, sep } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { evidenceObject, validateEvidence, importEvidence } from './evidence.js';
import { readManifest, registerDerivation } from './meeting-manifest.js';
import { scanLibrary } from './library.js';

const producer = { tool:'meetey-typed-evidence', version:'1' };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
function local(root, path) {
  if (typeof path !== 'string' || !path || path.includes('\\') || path.split('/').some(p=>!p || p === '.' || p === '..')) throw Error('Expected portable relative source path');
  const base = realpathSync(root);
  let file = base;
  for (const part of path.split('/')) {
    file = resolve(file,part);
    if (!file.startsWith(base+sep) || lstatSync(file).isSymbolicLink()) throw Error('Source must be local and not a symlink');
  }
  if (!lstatSync(file).isFile()) throw Error('Source must be a regular file');
  return readFileSync(file);
}

/** Explicit local derivation. Action items use the existing bundle action type. */
export function registerTypedEvidence(root, args) {
  if (!args || Object.keys(args).some(k=>!['meetingId','notesPath','transcriptPath'].includes(k)) || !/^meetey-\d+$/.test(args.meetingId)) throw Error('Invalid typed evidence request');
  const { meetingId } = args;
  readManifest(root,meetingId);
  const record = scanLibrary(root).find(r=>r.sessionId === meetingId);
  const notesPath = args.notesPath ?? (record?.files.notes?.path && relative(root,record.files.notes.path));
  const transcriptPath = args.transcriptPath ?? meetingId+'.wav.json';
  if ([notesPath,transcriptPath].includes(meetingId+'.typed-evidence.json')) throw Error('Evidence output cannot overwrite a source');
  const notesBytes = local(root,notesPath), transcriptBytes = local(root,transcriptPath);
  const transcript = JSON.parse(transcriptBytes.toString('utf8'));
  const key = transcript.transcription !== undefined ? 'transcription' : 'segments';
  const segments = transcript[key];
  if (!Array.isArray(segments)) throw Error('Invalid Whisper segments');
  const ranges = segments.map((s,index)=> ({
    index,
    start:s.offsets?.from !== undefined ? s.offsets.from / 1000 : s.start,
    end:s.offsets?.to !== undefined ? s.offsets.to / 1000 : s.end,
  }));
  const objects = [], dropped = [];
  let section = null;
  for (const [index,line] of notesBytes.toString('utf8').split(/\r?\n/).entries()) {
    if (/^#{1,6}\s/.test(line)) {
      section = /^### Key Decisions\s*$/.test(line) ? 'decision' : /^### Action Items\s*$/.test(line) ? 'action' : null;
      continue;
    }
    if (!section || !/^\s*-\s+/.test(line)) continue;
    let body = line.replace(/^\s*-\s+/, '');
    const checked = /^\[[xX]\]\s*/.test(body);
    if (section === 'action') body = body.replace(/^\[[ xX]\]\s*/, '');
    const stamp = body.match(/^\*\*\[(\d+):([0-5]\d)\]\*\*\s*/);
    if (!stamp) { dropped.push({line:index+1,type:section,text:body,reason:'no_timestamp'}); continue; }
    const offset = Number(stamp[1])*60+Number(stamp[2]);
    const range = ranges.find(s=>Number.isFinite(s.start) && Number.isFinite(s.end) && s.start >= 0 && s.start <= offset && offset < s.end);
    if (!range) { dropped.push({line:index+1,type:section,text:body,reason:'no_segment'}); continue; }
    body = body.slice(stamp[0].length).trim();
    let assignee = null, due = null;
    if (section === 'action') {
      const metadata = body.match(/^(.*?)\s+—\s+(.*?)\s*·\s*(.*?)$/);
      if (metadata) { body=metadata[1].trim(); assignee=metadata[2].trim() || null; due=metadata[3].trim() || null; }
    }
    if (!body) continue;
    const citation = { transcript_path:transcriptPath, transcript_sha256:sha(transcriptBytes), segment_index:range.index, start:range.start, end:range.end };
    objects.push(evidenceObject({type:section,text:body,basis:'observed',producer,
      citation, provenance:[{kind:'source',path:transcriptPath,sha256:citation.transcript_sha256,pointer:'/'+key+'/'+range.index}, {kind:'source',path:notesPath,sha256:sha(notesBytes),pointer:''}],
      ...(section === 'action' ? {assignee,due,status:checked?'completed':'committed'} : {}) }));
  }
  const bundle = validateEvidence({schemaVersion:1,meetingId,objects:[...importEvidence({root,meetingId,whisperPath:transcriptPath}).objects,...new Map(objects.map(o=>[o.id,o])).values()]},{root});
  const path = meetingId+'.typed-evidence.json', destination = join(root,path);
  try { if (lstatSync(destination).isSymbolicLink()) throw Error('Evidence output is a symlink'); } catch(e) { if (e.code !== 'ENOENT') throw e; }
  const temp = destination+'.'+randomUUID()+'.tmp';
  try { writeFileSync(temp,JSON.stringify(bundle,null,2)+'\n',{flag:'wx'}); renameSync(temp,destination); }
  finally { try { unlinkSync(temp); } catch(e) { if(e.code !== 'ENOENT') throw e; } }
  if (!registerDerivation(join(root,meetingId+'.wav'),destination,'evidence',[join(root,notesPath),join(root,transcriptPath)],producer)) throw Error('Could not register typed evidence');
  return {meetingId,path,bundle,dropped,notes_sha256:sha(notesBytes)};
}
