/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
export type DelegateIdentity = { delegateId: string; principalId: string; displayName: string; disclosure: string };
export type MeetingMission = {
  meetingClass?: import('./meeting-class.js').MeetingClass;
  schemaVersion: 1; missionId: string; revision: number; objective: string;
  desiredOutcomes: string[];
  agenda: { topic: string; desiredOutcome: string | null }[];
  delegateIdentity: DelegateIdentity;
  knowledgeScope: { resources: string[] };
  disclosureScope: { grants: { resource: string; recipients: string[] }[] };
  authorityEnvelope: { default: 'deny'; grants: {
    action: 'ask_question' | 'answer_question' | 'propose' | 'commit';
    scope: string[]; approval: 'principal_required' | 'preauthorized';
  }[] };
  escalationPolicy: { onUnknownAuthority: 'deny' | 'escalate'; onConflict: 'deny' | 'escalate'; contactId: string | null };
  meetingPolicy: { participation: 'observer' | 'supervised' | 'scoped_delegate'; attendanceDisclosure: 'required'; recordingConsent: 'per_meeting_required'; screenCaptureConsent: 'per_meeting_opt_in' };
};
export const MISSION_VERSION: 1;
export function validateMission(value: unknown): MeetingMission;
export function createMission(input: { missionId: string; objective: string; delegateIdentity: DelegateIdentity }): MeetingMission;
