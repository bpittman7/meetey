/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import type {MeetingMission} from './meeting-mission.js';
export type MissionBinding = {revision:number; sha256:string};
export type MissionState = 'draft'|'review'|'approved'|'rejected'|'revoked'|'active'|'completed';
export type MissionTransition = 'review'|'approve'|'reject'|'revoke'|'activate'|'complete'|'modify';
export type MissionRecord = {mission:MeetingMission; binding:MissionBinding; state:MissionState;
  approval:null|{actorId:string; binding:MissionBinding};
  history:{action:MissionTransition|'create'; actorId:string; state:MissionState; mission:MeetingMission; binding:MissionBinding; at:string}[]};
export function missionBinding(mission:MeetingMission):MissionBinding;
/** A synchronous trusted host callback must return literal true after independent
 * principal authentication. Mission identity alone is never authentication. */
export function openMissionLedger(directory:string, options:{authorize(request:{
  action:MissionTransition|'create'|'attend'; actorId:string; mission:MeetingMission; binding:MissionBinding
}):unknown}): {
  get(id:string):MissionRecord;
  create(mission:MeetingMission,actorId:string):MissionRecord;
  transition(id:string,action:MissionTransition,expected:MissionBinding,actorId:string,replacement?:MeetingMission):MissionRecord;
  requireAttendance(id:string,expected:MissionBinding,actorId:string):{mission:MeetingMission; binding:MissionBinding; delegateIdentity:MeetingMission['delegateIdentity']};
};
