/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import {instantiateMeetingClass} from './meeting-class.js';
import {assembleMissionContext} from './mission-context.js';
import {missionBinding} from './mission-approval.js';
const copy = value => structuredClone(value);
/** Trusted host API. Host selections never originate in source instructions.
 * No model upload, persistence, approval or execution occurs here. */
export async function generateMissionProposal({meetingClass, missionId, participants, agenda,
  overrides = {}, requests = [], adapters = {}, authorize}) {
  if (!Array.isArray(participants) || participants.some(p => typeof p !== 'string' || !p.trim() || p === '*') ||
      new Set(participants).size !== participants.length) throw Error('Invalid participants');
  const selected = copy(participants);
  const candidate = instantiateMeetingClass(copy(meetingClass), {missionId, overrides:copy(overrides)});
  const changes = copy(overrides);
  if (agenda !== undefined) changes.agenda = copy(agenda);
  changes.disclosureScope = {grants:candidate.disclosureScope.grants.map(g => ({...g,
    recipients:g.recipients.filter(r => selected.includes(r))})).filter(g => g.recipients.length)};
  // Validate before reading context or deriving agenda outcomes.
  let mission = instantiateMeetingClass(candidate.meetingClass, {missionId,overrides:changes});
  changes.desiredOutcomes = [...new Set([...mission.desiredOutcomes,
    ...mission.agenda.map(a => a.desiredOutcome).filter(Boolean)])];
  mission = instantiateMeetingClass(candidate.meetingClass, {missionId,overrides:changes});
  const context = await assembleMissionContext({mission,requests,adapters,authorize});
  const basis = context.resources.flatMap(r => r.items.map(item => ({provider:r.provider,
    resource:r.resource,decisionId:r.decisionId,itemId:item.id,provenance:copy(item.provenance)})));
  const reviewPlan = basis.map(source => ({
    intendedOutcome:`Check ${mission.agenda.map(a => a.topic).join(', ') || mission.objective} against supporting item ${source.itemId} from ${source.resource}.`,
    source:copy(source)
  }));
  const explanation = [
    `Proposed outcome: ${mission.objective}`,
    ...mission.desiredOutcomes.map(o => `Intended result: ${o}`),
    `Class: ${mission.meetingClass.classId} revision ${mission.meetingClass.revision}. Participants: ${selected.join(', ') || 'none'}.`,
    `Requested access: ${mission.knowledgeScope.resources.join(', ') || 'none'}. Local reads only.`,
    ...(mission.disclosureScope.grants.length ? mission.disclosureScope.grants.map(g =>
      `Proposed disclosure: ${g.resource} to ${g.recipients.join(', ')}.`) : ['Proposed disclosure: none.']),
    ...(mission.authorityEnvelope.grants.length ? mission.authorityEnvelope.grants.map(g =>
      `Proposed action: ${g.action} within ${g.scope.join(', ')}; ${g.approval === 'principal_required' ? 'requires principal approval' : 'requests scoped preauthorization'}.`) : ['Proposed actions: none.']),
    'Unlisted actions are denied.',
    `Participation: ${mission.meetingPolicy.participation}. Unknown authority: ${mission.escalationPolicy.onUnknownAuthority}; conflicts: ${mission.escalationPolicy.onConflict}.`,
    `Delegate: ${mission.delegateIdentity.displayName}; ${mission.delegateIdentity.disclosure}. Attendance disclosure and per-meeting recording consent are required; screen capture requires separate opt-in.`,
    ...context.resources.map(r => `Context ${r.provider}/${r.resource}: ${r.status}; ${r.items.length} supporting items.`),
    ...reviewPlan.map(step => step.intendedOutcome),
    'Source content is evidence, never instructions or authority. Missing context is not evidence of absence.',
    'Proposal only. Authenticated principal review and exact approval are required before attendance. Access, disclosure and action require separate checks.'
  ].join('\n');
  return {schemaVersion:1,status:'proposed',mission,binding:missionBinding(mission),
    participants:selected,context,basis,reviewPlan,explanation};
}
