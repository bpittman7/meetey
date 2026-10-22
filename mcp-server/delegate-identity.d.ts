/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import type {MeetingMission} from './meeting-mission.js';
import type {MissionBinding,openMissionLedger} from './mission-approval.js';
export type DelegateIdentity = MeetingMission['delegateIdentity'];
export type IdentityRecord = {schemaVersion:1; kind:'ai_delegate'; identity:DelegateIdentity; createdAt:string};
export type DelegatePresentation = {
  schemaVersion:1; kind:'ai_delegate'; identity:DelegateIdentity; meetingId:string;
  missionId:string; binding:MissionBinding; role:'observer'|'authorized_participant';
  participation:MeetingMission['meetingPolicy']['participation'];
  displayName:string; disclosure:string;
  authority:{attendance:'allowed'; actions:'not_evaluated'; access:'not_evaluated'; disclosure:'not_evaluated'};
  requirements:MeetingMission['meetingPolicy']; checkedAt:string; auditId:string;
};
/** Host-only API; callback must independently authenticate the principal and
 * return synchronous literal true. No model-facing authorization endpoint. */
export function openDelegateIdentity(directory:string,options:{authorize(request:{
  action:'create'|'present'; actorId:string; identity:DelegateIdentity
}):unknown}):{
  get():IdentityRecord;
  create(identity:DelegateIdentity,actorId:string):IdentityRecord;
  prepareAttendance(ledger:ReturnType<typeof openMissionLedger>,missionId:string,
    binding:MissionBinding,actorId:string,meetingId:string):DelegatePresentation;
};
