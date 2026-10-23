/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software is
 * distributed on an AS IS BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND.
 */
import {assertClassNarrowing} from './meeting-class.js';
/** Portable intent only: validation never authenticates or grants authority. */
export const MISSION_VERSION = 1;
const text = v => typeof v === 'string' && v.trim().length > 0;
const fail = () => { throw new Error('Invalid meeting mission'); };
function fields(v, keys) {
  if (!v || typeof v !== 'object' || Array.isArray(v) ||
      Object.keys(v).some(k => !keys.includes(k)) || keys.some(k => !Object.hasOwn(v, k))) fail();
}
function strings(v) {
  if (!Array.isArray(v) || !v.every(text) || v.includes('*') || new Set(v).size !== v.length) fail();
}
function choice(v, values) { if (!values.includes(v)) fail(); }
export function validateMission(m) {
  fields(m, ['schemaVersion', 'missionId', 'revision', 'objective', 'desiredOutcomes', 'agenda', 'delegateIdentity', 'knowledgeScope', 'disclosureScope', 'authorityEnvelope', 'escalationPolicy', 'meetingPolicy', ...(m && Object.hasOwn(m,'meetingClass') ? ['meetingClass'] : [])]);
  if (m.schemaVersion !== 1 || !text(m.missionId) || !Number.isSafeInteger(m.revision) || m.revision < 1 || !text(m.objective)) fail();
  strings(m.desiredOutcomes);
  if (!Array.isArray(m.agenda)) fail();
  for (const a of m.agenda) {
    fields(a, ['topic', 'desiredOutcome']);
    if (!text(a.topic) || !(a.desiredOutcome === null || text(a.desiredOutcome))) fail();
  }
  const d = m.delegateIdentity;
  fields(d, ['delegateId', 'principalId', 'displayName', 'disclosure']);
  if (!Object.values(d).every(text) || d.delegateId === d.principalId) fail();
  fields(m.knowledgeScope, ['resources']); strings(m.knowledgeScope.resources);
  fields(m.disclosureScope, ['grants']);
  if (!Array.isArray(m.disclosureScope.grants)) fail();
  for (const g of m.disclosureScope.grants) {
    fields(g, ['resource', 'recipients']); strings(g.recipients);
    if (!g.recipients.length || !m.knowledgeScope.resources.includes(g.resource)) fail();
  }
  fields(m.authorityEnvelope, ['default', 'grants']);
  choice(m.authorityEnvelope.default, ['deny']);
  if (!Array.isArray(m.authorityEnvelope.grants)) fail();
  for (const g of m.authorityEnvelope.grants) {
    fields(g, ['action', 'scope', 'approval']);
    choice(g.action, ['ask_question', 'answer_question', 'propose', 'commit']);
    strings(g.scope); if (!g.scope.length) fail();
    choice(g.approval, ['principal_required', 'preauthorized']);
  }
  const e = m.escalationPolicy;
  fields(e, ['onUnknownAuthority', 'onConflict', 'contactId']);
  choice(e.onUnknownAuthority, ['deny', 'escalate']); choice(e.onConflict, ['deny', 'escalate']);
  if (!(e.contactId === null || text(e.contactId)) ||
      ([e.onUnknownAuthority, e.onConflict].includes('escalate') && e.contactId === null)) fail();
  const p = m.meetingPolicy;
  fields(p, ['participation', 'attendanceDisclosure', 'recordingConsent', 'screenCaptureConsent']);
  choice(p.participation, ['observer', 'supervised', 'scoped_delegate']);
  choice(p.attendanceDisclosure, ['required']); choice(p.recordingConsent, ['per_meeting_required']);
  choice(p.screenCaptureConsent, ['per_meeting_opt_in']);
  if (p.participation === 'observer' && m.authorityEnvelope.grants.length) fail();
  if (p.participation === 'supervised' && m.authorityEnvelope.grants.some(g => g.approval !== 'principal_required')) fail();
  if (Object.hasOwn(m,'meetingClass')) assertClassNarrowing(m,m.meetingClass);
  return m;
}
export function createMission({ missionId, objective, delegateIdentity }) {
  return validateMission({ schemaVersion: MISSION_VERSION, missionId, revision: 1,
    objective, desiredOutcomes: [], agenda: [], delegateIdentity: structuredClone(delegateIdentity),
    knowledgeScope: { resources: [] }, disclosureScope: { grants: [] },
    authorityEnvelope: { default: 'deny', grants: [] },
    escalationPolicy: { onUnknownAuthority: 'deny', onConflict: 'deny', contactId: null },
    meetingPolicy: { participation: 'observer', attendanceDisclosure: 'required',
      recordingConsent: 'per_meeting_required', screenCaptureConsent: 'per_meeting_opt_in' } });
}
