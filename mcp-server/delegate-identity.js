/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {missionBinding} from './mission-approval.js';
const copy = v => structuredClone(v);
function validate(identity) {
  const keys = ['delegateId','principalId','displayName','disclosure'];
  if (!identity || Object.keys(identity).length !== keys.length ||
      !keys.every(k => typeof identity[k] === 'string' && identity[k].trim() && !/[\x00-\x1f\x7f]/.test(identity[k])) ||
      identity.delegateId === identity.principalId) throw Error('Invalid delegate identity');
  return identity;
}
/** Private trusted host storage; immutable identity. authorize independently
 * authenticates the principal. Stored strings and model output are not credentials. */
export function openDelegateIdentity(directory, {authorize} = {}) {
  if (typeof authorize !== 'function') throw Error('Trusted authorization required');
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  const file = path.join(directory,'identity.json');
  function read() {
    const data = JSON.parse(fs.readFileSync(file,'utf8'));
    if (data.schemaVersion !== 1 || data.kind !== 'ai_delegate') throw Error('Invalid identity store');
    validate(data.identity);
    return copy(data);
  }
  function permit(action,actorId,identity) {
    let allowed = false;
    if (actorId !== identity.principalId) throw Error('Principal required');
    try { allowed = authorize({action,actorId,identity:copy(identity)}) === true; } catch {}
    if (!allowed) throw Error('Authority denied');
  }
  function persist(target,value) {
    const tmp = path.join(directory,`.identity-${randomUUID()}.tmp`);
    try {
      const fd = fs.openSync(tmp,'wx',0o600);
      try { fs.writeFileSync(fd,JSON.stringify(value)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.linkSync(tmp,target); // Publish complete bytes; never replace a record.
      const dir = fs.openSync(directory,'r');
      try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
    } finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
  }
  return {
    get: read,
    create(identity,actorId) {
      identity = copy(validate(identity));
      permit('create',actorId,identity);
      const record = {schemaVersion:1,kind:'ai_delegate',identity,createdAt:new Date().toISOString()};
      persist(file,record);
      return copy(record);
    },
    /** Recheck before attendance and during operation. Snapshot is no action
     * capability and does not attest that a platform displayed the disclosure. */
    prepareAttendance(ledger,missionId,binding,actorId,meetingId) {
      if (typeof meetingId !== 'string' || !meetingId.trim()) throw Error('Meeting required');
      const stored = read();
      permit('present',actorId,stored.identity);
      const {mission} = ledger.requireAttendance(missionId,binding,actorId);
      const actual = missionBinding(mission);
      if (mission.missionId !== missionId || actual.sha256 !== binding.sha256 || actual.revision !== binding.revision ||
          !Object.keys(stored.identity).every(k=>stored.identity[k] === mission.delegateIdentity[k])) throw Error('Identity or mission mismatch');
      const participation = mission.meetingPolicy.participation;
      const role = participation === 'observer' ? 'observer' : 'authorized_participant';
      const presentation = {
        schemaVersion:1,kind:'ai_delegate',identity:stored.identity,meetingId,missionId,
        binding:actual,role,participation,
        displayName:`Meetey AI delegate: ${stored.identity.displayName} (${role})`,
        disclosure:`AI delegate for principal ${stored.identity.principalId}. ${stored.identity.disclosure} Role: ${role}.`,
        authority:{attendance:'allowed',actions:'not_evaluated',access:'not_evaluated',disclosure:'not_evaluated'},
        requirements:copy(mission.meetingPolicy),
        checkedAt:new Date().toISOString(),auditId:randomUUID()
      };
      persist(path.join(directory,`attendance-${presentation.auditId}.json`),presentation);
      return copy(presentation);
    }
  };
}
