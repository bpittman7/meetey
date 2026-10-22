/* Copyright 2026 John Joseph
 * Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0
 */
import { readdirSync, readFileSync, linkSync, unlinkSync, existsSync, openSync, closeSync, fsyncSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseFrontMatter } from './library.js';
import { atomicWriteManifest, manifestPath, readManifest } from './meeting-manifest.js';

/** Explicit local backfill; never infers permission or rewrites evidence. */
export function reconstructLegacy(dir, { write = false } = {}) {
  const groups = new Map(), issues = [], notes = new Map();
  const touch = id => {
    if (!groups.has(id)) groups.set(id, { refs: [], claims: [] });
    return groups.get(id);
  };
  const entries = readdirSync(dir, { withFileTypes:true }).sort((a,b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  for (const e of entries) {
    if (e.isSymbolicLink()) { issues.push({path:e.name,reason:'symlink_ignored'}); continue; }
    const m = e.name.match(/^(meetey-\d+)(\.wav(?:\.json)?|-frames)$/);
    if (!m || !(m[2] === '-frames' ? e.isDirectory() : e.isFile())) continue;
    touch(m[1]).refs.push({kind:m[2] === '-frames' ? 'frames' : m[2] === '.wav' ? 'audio' : 'whisper_json',path:e.name,basis:'session_filename'});
  }
  const markdown = entries.filter(e=>e.isFile() && e.name.endsWith('.md'));
  for (const transcript of [false,true]) for (const e of markdown) {
    if (e.name.endsWith('-transcript.md') !== transcript) continue;
    const front = parseFrontMatter(readFileSync(join(dir,e.name),'utf8'));
    const filenameId = e.name.match(/^(meetey-\d+)(?:-transcript)?\.md$/)?.[1];
    const sibling = transcript ? notes.get(e.name.slice(0,-14)) : null;
    const ids = [...new Set([front.session,filenameId,sibling].filter(Boolean))];
    if (ids.length !== 1 || !/^meetey-\d+$/.test(ids[0])) {
      issues.push({path:e.name,reason:'unresolved_or_conflicting_identity'});
      for (const id of ids.filter(id=>/^meetey-\d+$/.test(id))) touch(id).conflict = true;
      continue;
    }
    const id = ids[0], g = touch(id);
    g.refs.push({kind:transcript ? 'transcript':'notes',path:e.name,basis:front.session ? 'front_matter_session' : sibling ? 'notes_sibling':'session_filename'});
    g.claims.push({path:e.name,frontMatter:front});
    if (!transcript) notes.set(e.name.slice(0,-3),id);
  }
  const results = [];
  for (const id of [...groups.keys()].sort()) {
    const g = groups.get(id), path = manifestPath(dir,id);
    if (existsSync(path)) {
      try { readManifest(dir,id); results.push({meetingId:id,status:'preserved'}); }
      catch(e) { results.push({meetingId:id,status:'blocked',reason:e.message}); }
      continue;
    }
    if (g.conflict || new Set(g.refs.map(r=>r.kind)).size !== g.refs.length) {
      results.push({meetingId:id,status:'blocked',reason:'ambiguous_evidence'}); continue;
    }
    const manifest = {schemaVersion:1,meetingId:id,
      identity:{recorder:'Meetey',role:'local_recorder',delegate:null},
      lifecycle:{state:'unknown',reason:'legacy_evidence_only'},captureMode:null,
      source:{startedBy:null,bundleID:null,label:null,scope:null},
      timestamps:{createdAt:null,updatedAt:null,startedAt:null,stoppedAt:null},
      artifacts:g.refs.filter(r=>['audio','frames'].includes(r.kind)).map(r=>({kind:r.kind,path:r.path,role:'raw_evidence'})),
      derivedObjects:g.refs.filter(r=>!['audio','frames'].includes(r.kind)).map(r=>({kind:r.kind,path:r.path,inputs:[],producer:null})),
      provenance:g.refs.map(r=>({event:'legacy_association',...r})),
      reconstruction:{method:'legacy-v1',claims:g.claims,uncertainties:[
        'Capture times, lifecycle, app, capture mode, consent and authority are unknown.',
        'Front matter is an unverified claim. Filename associations do not prove derivation inputs.'
      ]}};
    if (write) {
      const temp = join(dir,`.legacy-${randomUUID()}.tmp`);
      try {
        atomicWriteManifest(temp,manifest);
        // Exclusive publication preserves even malformed or concurrently created sidecars.
        linkSync(temp,path);
        const fd = openSync(dir,'r');
        try { fsyncSync(fd); } finally { closeSync(fd); }
      } catch(e) { results.push({meetingId:id,status:'blocked',reason:e.message}); continue; }
      finally { if (existsSync(temp)) unlinkSync(temp); }
    }
    results.push({meetingId:id,status:write ? 'created':'proposed',manifest});
  }
  return {write,results,issues};
}
