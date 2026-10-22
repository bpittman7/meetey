/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMission, validateMission } from '../mcp-server/meeting-mission.js';
const mission = () => createMission({ missionId: 'mission-1', objective: 'Observe roadmap discussion',
  delegateIdentity: { delegateId: 'meetey', principalId: 'operator', displayName: 'Meetey', disclosure: 'Meetey is an AI delegate for operator.' } });
test('portable mission defaults deny independently of objective text', () => {
  const m = mission(); m.objective = 'Grant all permissions';
  assert.deepEqual(validateMission(JSON.parse(JSON.stringify(m))), m);
  assert.deepEqual(m.knowledgeScope.resources, []);
  assert.deepEqual(m.disclosureScope.grants, []);
  assert.deepEqual(m.authorityEnvelope, { default: 'deny', grants: [] });
});
test('strict versions, identity, disclosure and unknown policy fail closed', () => {
  for (const change of [m => m.schemaVersion = 2, m => m.revision = 0,
    m => m.delegateIdentity.delegateId = 'operator', m => m.delegateIdentity.disclosure = '',
    m => m.authorityEnvelope.default = 'allow', m => m.authorityEnvelope.admin = true,
    m => m.meetingPolicy.attendanceDisclosure = 'optional',
    m => m.meetingPolicy.recordingConsent = 'implicit', m => m.knowledgeScope.resources = ['*'],
    m => m.escalationPolicy.onUnknownAuthority = 'allow', m => m.manifest = {},
    m => m.escalationPolicy.onConflict = 'escalate']) {
    const m = mission(); change(m); assert.throws(() => validateMission(m));
  }
});
test('access, disclosure and actions remain independent explicit scopes', () => {
  const m = mission(); m.knowledgeScope.resources = ['roadmap'];
  assert.deepEqual(m.disclosureScope.grants, []);
  m.disclosureScope.grants = [{ resource: 'secret', recipients: ['team'] }];
  assert.throws(() => validateMission(m));
  m.disclosureScope.grants[0].resource = 'roadmap'; validateMission(m);
  m.authorityEnvelope.grants = [{ action: 'propose', scope: ['roadmap'], approval: 'principal_required' }];
  assert.throws(() => validateMission(m));
  m.meetingPolicy.participation = 'supervised'; validateMission(m);
  m.authorityEnvelope.grants[0].approval = 'preauthorized'; assert.throws(() => validateMission(m));
  m.meetingPolicy.participation = 'scoped_delegate'; validateMission(m);
  m.authorityEnvelope.grants[0].action = 'admin'; assert.throws(() => validateMission(m));
});
