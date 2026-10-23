/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { validateMission } from './meeting-mission.js';
import {validateMeetingClass} from './meeting-class.js';
const copy = v => structuredClone(v);
export function meetingClassBinding(policy) {
  validateMeetingClass(policy);
  return {revision:policy.revision,sha256:createHash('sha256').update(JSON.stringify(policy)).digest('hex')};
}
export function missionBinding(mission) {
  validateMission(mission);
  return {revision:mission.revision, sha256:createHash('sha256').update(JSON.stringify(mission)).digest('hex')};
}
const same = (a,b) => a?.revision === b?.revision && a?.sha256 === b?.sha256;
const transitions = {review:['draft'],approve:['review'],reject:['review'],
  revoke:['approved','active'],activate:['approved'],complete:['active'],
  modify:['draft','review','approved','rejected','revoked']};
const destinations = {review:'review',approve:'approved',reject:'rejected',revoke:'revoked',activate:'active',complete:'completed',modify:'draft'};
/** Trusted host API. authorize must authenticate the principal independently of
 * mission/source/model content. Literal true only; no callback is loaded from disk.
 * The private local ledger is trusted storage, not a tamper-proof security enclave.
 */
export function openMissionLedger(directory, {authorize} = {}) {
  if (typeof authorize !== 'function') throw Error('Trusted authorization required');
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  const file = path.join(directory,'missions.json'), lock = path.join(directory,'missions.lock');
  function transaction(run) {
    fs.mkdirSync(lock,{mode:0o700}); // Competing writers and stale locks fail closed.
    try {
      const db = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : {version:1,records:[]};
      if (db.version !== 1 || !Array.isArray(db.records)) throw Error('Invalid ledger');
      if (db.classTrust === undefined) db.classTrust = [];
      if (!Array.isArray(db.classTrust)) throw Error('Invalid class trust');
      for (const t of db.classTrust) {
        if (!same(t.binding,meetingClassBinding(t.policy)) || typeof t.generation !== 'string' ||
            typeof t.active !== 'boolean' || !Array.isArray(t.history)) throw Error('Invalid class trust');
      }
      for (const r of db.records) {
        if (!same(r.binding,missionBinding(r.mission)) || !Array.isArray(r.history) ||
            !['draft','review','approved','rejected','revoked','active','completed'].includes(r.state)) throw Error('Invalid ledger');
      }
      const {result,write} = run(db);
      if (write) {
        const tmp = path.join(directory,`.missions-${randomUUID()}.tmp`);
        try {
          const fd = fs.openSync(tmp,'wx',0o600);
          try { fs.writeFileSync(fd,JSON.stringify(db)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
          fs.renameSync(tmp,file);
          const dir = fs.openSync(directory,'r');
          try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
        } finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
      }
      return copy(result);
    } finally { fs.rmdirSync(lock); }
  }
  function permit(action,actorId,mission,classTrust) {
    let allow = false;
    if (actorId !== mission.delegateIdentity.principalId) throw Error('Principal required');
    try { allow = authorize({action,actorId,mission:copy(mission),binding:missionBinding(mission),
      ...(classTrust ? {classTrust:copy(classTrust)} : {})}) === true; } catch {}
    if (!allow) throw Error('Authority denied');
  }
  function get(db,id) {
    const r = db.records.find(r=>r.mission.missionId === id);
    if (!r) throw Error('Unknown mission');
    return r;
  }
  function approvalValid(r,db) {
    if (r.approval?.source === 'class') {
      const t=db.classTrust.find(t=>t.generation===r.approval.generation);
      if (!t?.active || !r.mission.meetingClass ||
          !same(t.binding,meetingClassBinding(r.mission.meetingClass))) return false;
    }
    return r.approval?.actorId === r.mission.delegateIdentity.principalId && same(r.approval?.binding,r.binding);
  }
  function audit(r,action,actorId) {
    r.history.push({action,actorId,state:r.state,approval:copy(r.approval),mission:copy(r.mission),binding:copy(r.binding),at:new Date().toISOString()});
  }
  return {
    trustClass(policy,actorId) {
      policy=copy(validateMeetingClass(policy));
      return transaction(db=>{
        const t={policy,binding:meetingClassBinding(policy),generation:randomUUID(),active:true,
          history:[{action:'trust',actorId,at:new Date().toISOString()}]};
        permit('trust_class',actorId,policy.defaults,t);
        db.classTrust.push(t); return {result:t,write:true};
      });
    },
    revokeClass(generation,actorId) {
      return transaction(db=>{
        const t=db.classTrust.find(t=>t.generation===generation);
        if (!t) throw Error('Unknown class trust');
        permit('revoke_class',actorId,t.policy.defaults,t);
        t.active=false; t.history.push({action:'revoke',actorId,at:new Date().toISOString()});
        return {result:t,write:true};
      });
    },
    delegate(id,expected,actorId,generation) {
      return transaction(db=>{
        const r=get(db,id), t=db.classTrust.find(t=>t.generation===generation);
        if (!same(expected,r.binding) || !['draft','review'].includes(r.state) ||
            !t?.active || !r.mission.meetingClass ||
            !same(t.binding,meetingClassBinding(r.mission.meetingClass))) throw Error('Trusted exact class required');
        permit('delegate',actorId,r.mission,t);
        r.approval={actorId,binding:copy(r.binding),source:'class',generation};
        r.state='approved'; audit(r,'delegate',actorId);
        return {result:r,write:true};
      });
    },
    get(id) { return transaction(db=>({result:get(db,id)})); },
    create(mission,actorId) {
      mission = copy(validateMission(mission));
      return transaction(db=>{
        if (mission.revision !== 1 || db.records.some(r=>r.mission.missionId === mission.missionId)) throw Error('Invalid new mission');
        permit('create',actorId,mission);
        const r = {mission,binding:missionBinding(mission),state:'draft',approval:null,history:[]};
        audit(r,'create',actorId); db.records.push(r); return {result:r,write:true};
      });
    },
    transition(id,action,expected,actorId,replacement) {
      return transaction(db=>{
        const r = get(db,id);
        if (!same(expected,r.binding)) throw Error('Stale mission binding');
        if (!Object.hasOwn(transitions,action) || !transitions[action].includes(r.state)) throw Error('Invalid transition');
        permit(action,actorId,r.mission);
        if (action === 'modify') {
          const next = copy(validateMission(replacement));
          if (r.mission.meetingClass && JSON.stringify(next.meetingClass) !== JSON.stringify(r.mission.meetingClass))
            throw Error('Meeting class snapshot cannot be removed or replaced');
          if (next.missionId !== id || next.revision !== r.mission.revision + 1 ||
              next.delegateIdentity.principalId !== r.mission.delegateIdentity.principalId) throw Error('Invalid revision');
          permit(action,actorId,next);
          r.mission = next; r.binding = missionBinding(next); r.approval = null;
        }
        if (action === 'activate' && !approvalValid(r,db)) throw Error('Exact approval required');
        r.state = destinations[action];
        if (action === 'approve') r.approval = {actorId,binding:copy(r.binding)};
        if (['revoke','reject'].includes(action)) r.approval = null;
        audit(r,action,actorId); return {result:r,write:true};
      });
    },
    /** Check immediately before attendance and during active operation. Approval
     * does not grant recording, screen capture, disclosure, upload or action rights. */
    requireAttendance(id,expected,actorId) {
      return transaction(db=>{
        const r = get(db,id);
        if (!same(expected,r.binding) || !['approved','active'].includes(r.state) || !approvalValid(r,db)) throw Error('Approved mission required');
        permit('attend',actorId,r.mission);
        return {result:{mission:r.mission,binding:r.binding,delegateIdentity:r.mission.delegateIdentity}};
      });
    }
  };
}
