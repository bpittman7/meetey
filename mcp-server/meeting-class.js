/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import {validateMission} from './meeting-mission.js';
const copy = v => structuredClone(v);
const fail = () => { throw Error('Invalid or broadened meeting class policy'); };
/** Versioned portable templates grant no approval or attendance. */
export function validateMeetingClass(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).sort().join(',') !== 'classId,defaults,revision,schemaVersion' ||
      value.schemaVersion !== 1 || typeof value.classId !== 'string' || !value.classId.trim() ||
      !Number.isSafeInteger(value.revision) || value.revision < 1 ||
      !value.defaults || Object.hasOwn(value.defaults,'meetingClass')) fail();
  validateMission(value.defaults);
  const grants = value.defaults.authorityEnvelope.grants;
  if (grants.some(a => grants.some(b => a.action === b.action && a.approval !== b.approval &&
      a.scope.some(scope => b.scope.includes(scope))))) fail();
  return value;
}
export function assertClassNarrowing(mission, policy) {
  const base = validateMeetingClass(policy).defaults;
  if (Object.keys(base.delegateIdentity).some(k => mission.delegateIdentity[k] !== base.delegateIdentity[k]) ||
      !mission.knowledgeScope.resources.every(x => base.knowledgeScope.resources.includes(x))) fail();
  for (const grant of mission.disclosureScope.grants) {
    if (!grant.recipients.every(recipient => base.disclosureScope.grants.some(g =>
      g.resource === grant.resource && g.recipients.includes(recipient)))) fail();
  }
  for (const grant of mission.authorityEnvelope.grants) {
    if (!grant.scope.every(scope => {
      const matches = base.authorityEnvelope.grants.filter(g => g.action === grant.action && g.scope.includes(scope));
      return matches.length && (grant.approval === 'principal_required' || matches.every(g => g.approval === 'preauthorized'));
    })) fail();
  }
  const levels = ['observer','supervised','scoped_delegate'];
  if (levels.indexOf(mission.meetingPolicy.participation) > levels.indexOf(base.meetingPolicy.participation)) fail();
  for (const key of ['onUnknownAuthority','onConflict']) {
    if (mission.escalationPolicy[key] !== base.escalationPolicy[key] && mission.escalationPolicy[key] !== 'deny') fail();
  }
  if (mission.escalationPolicy.contactId !== null && mission.escalationPolicy.contactId !== base.escalationPolicy.contactId) fail();
}
export function createMeetingClass({classId,revision = 1,defaults}) {
  return copy(validateMeetingClass({schemaVersion:1,classId,revision,defaults:copy(defaults)}));
}
/** Produces a candidate for authenticated mission review, never an approval. */
export function instantiateMeetingClass(policy,{missionId,overrides = {}}) {
  const snapshot = copy(validateMeetingClass(policy));
  const allowed = ['objective','desiredOutcomes','agenda','knowledgeScope','disclosureScope',
    'authorityEnvelope','escalationPolicy','meetingPolicy'];
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides) ||
      Object.keys(overrides).some(k => !allowed.includes(k))) fail();
  return validateMission({...copy(snapshot.defaults),...copy(overrides),missionId,revision:1,meetingClass:snapshot});
}
