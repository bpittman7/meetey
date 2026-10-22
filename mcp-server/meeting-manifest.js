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

/** Versioned local metadata; never grants access, disclosure or action authority. */
import { openSync, writeFileSync, fsyncSync, closeSync, renameSync, unlinkSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { randomUUID } from 'node:crypto';
export const MANIFEST_VERSION = 1;
const ID = /^meetey-\d+$/;
export function manifestPath(dir, id) {
  if (!ID.test(id)) throw new Error('Invalid meeting identity');
  return join(dir, id + '.meeting.json');
}
function validRef(r) {
  return r && typeof r.path === 'string' && /^[^/\\]+$/.test(r.path) && !r.path.includes('..') && r.path !== '.';
}
export function validateManifest(m) {
  if (m?.schemaVersion !== 1) throw new Error('Unsupported meeting manifest version');
  if (m.reconstruction?.method === 'legacy-v1') {
    if (!ID.test(m.meetingId) || m.lifecycle?.state !== 'unknown' || m.captureMode !== null ||
        m.source?.startedBy !== null || m.source.bundleID !== null ||
        !m.timestamps || !['createdAt','startedAt','stoppedAt'].every(k=>m.timestamps[k] === null) ||
        !(m.timestamps.updatedAt === null || typeof m.timestamps.updatedAt === 'string' && Number.isFinite(Date.parse(m.timestamps.updatedAt))) ||
        !Array.isArray(m.artifacts) || !m.artifacts.every(validRef) ||
        !Array.isArray(m.derivedObjects) || !m.derivedObjects.every(r=>validRef(r) && Array.isArray(r.inputs) && r.inputs.every(p=>validRef({path:p}))) ||
        !Array.isArray(m.provenance) || !Array.isArray(m.reconstruction.claims) || !Array.isArray(m.reconstruction.uncertainties)) throw new Error('Invalid reconstructed manifest');
    return m;
  }
  if (!ID.test(m.meetingId) || !['starting','recording','completed','interrupted','failed'].includes(m.lifecycle?.state) ||
      !['audio','audio_screen'].includes(m.captureMode) || !['mcp','watch'].includes(m.source?.startedBy) ||
      typeof m.source.bundleID !== 'string' || !m.timestamps ||
      !['createdAt','updatedAt','startedAt'].every(k => typeof m.timestamps[k] === 'string' && Number.isFinite(Date.parse(m.timestamps[k]))) ||
      !(m.timestamps.stoppedAt === null || typeof m.timestamps.stoppedAt === 'string' && Number.isFinite(Date.parse(m.timestamps.stoppedAt))) ||
      !Array.isArray(m.artifacts) || !m.artifacts.every(validRef) || !Array.isArray(m.provenance) ||
      !Array.isArray(m.derivedObjects) || !m.derivedObjects.every(r => validRef(r) && Array.isArray(r.inputs) && r.inputs.every(p => validRef({path:p})))) throw new Error('Invalid meeting manifest');
  return m;
}
/** Flush private sibling before rename. Inert temporary files are never promoted. */
export function atomicWriteManifest(path, m) {
  validateManifest(m);
  mkdirSync(dirname(path), { recursive:true });
  const temp = path + '.' + randomUUID() + '.tmp';
  let fd;
  try {
    fd = openSync(temp, 'wx', 0o600);
    writeFileSync(fd, JSON.stringify(m,null,2) + '\n');
    fsyncSync(fd); closeSync(fd); fd = undefined;
    renameSync(temp,path);
    const d = openSync(dirname(path),'r');
    try { fsyncSync(d); } finally { closeSync(d); }
  } finally {
    if (fd !== undefined) closeSync(fd);
    try { unlinkSync(temp); } catch(e) { if(e.code !== 'ENOENT') throw e; }
  }
}
export function readManifest(dir,id) {
  const m = validateManifest(JSON.parse(readFileSync(manifestPath(dir,id),'utf8')));
  if(m.meetingId !== id) throw new Error('Manifest identity mismatch');
  return m;
}
export function createManifest({sessionId,outputPath,framesDir,startedBy,bundleID,label=null,windowID=null,displayID=null}) {
  const path = manifestPath(dirname(outputPath),sessionId);
  if(existsSync(path) || existsSync(outputPath)) throw new Error('Meeting identity already exists');
  const now = new Date().toISOString();
  const m = {schemaVersion:1,meetingId:sessionId,
    identity:{recorder:'Meetey',role:'local_recorder',delegate:null},
    lifecycle:{state:'starting',reason:null},captureMode:framesDir ? 'audio_screen':'audio',
    source:{startedBy,bundleID,label,windowID,displayID,scope:'app_on_selected_display',windowIsDisplayHint:true},
    timestamps:{createdAt:now,updatedAt:now,startedAt:now,stoppedAt:null},
    artifacts:[{kind:'audio',path:basename(outputPath),role:'raw_evidence'},...(framesDir ? [{kind:'frames',path:basename(framesDir),role:'raw_evidence'}]:[])],
    provenance:[{event:'capture_requested',at:now,mechanism:startedBy === 'watch' ? 'explicit_dialog_choice':'explicit_tool_call'}],
    derivedObjects:[]};
  atomicWriteManifest(path,m);
  return m;
}
/** Post-start metadata failure must not abort capture. Preserve unknown versions. */
export function updateManifest(outputPath,change) {
  const dir=dirname(outputPath),id=basename(outputPath,'.wav');
  try {
    if(!existsSync(manifestPath(dir,id))) return false;
    const m=readManifest(dir,id); change(m);
    m.timestamps.updatedAt=new Date().toISOString();
    atomicWriteManifest(manifestPath(dir,id),m); return true;
  } catch(e) { console.error('Meeting metadata update failed for '+id+': '+e.message); return false; }
}
export function finishManifest(outputPath,{state='completed',reason=null,stoppedAt=new Date().toISOString()}={}) {
  return updateManifest(outputPath,m => {
    m.lifecycle={state,reason}; m.timestamps.stoppedAt=stoppedAt;
    m.provenance.push({event:'capture_ended',at:stoppedAt,state,reason});
  });
}
export function registerDerivation(outputPath,path,kind,inputs,producer) {
  return updateManifest(outputPath,m => {
    const ref={kind,path:basename(path),inputs:inputs.map(p=>basename(p)),producer};
    m.derivedObjects=m.derivedObjects.filter(r=>r.path !== ref.path).concat(ref);
  });
}
