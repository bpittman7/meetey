/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import type {MeetingMission} from './meeting-mission.js';
import type {MeetingClass} from './meeting-class.js';
export type ClassTrust = {policy:MeetingClass; binding:MissionBinding; generation:string; active:boolean;
  history:{action:'trust'|'revoke';actorId:string;at:string}[]};
export function meetingClassBinding(policy:MeetingClass):MissionBinding;
export type MissionBinding = {revision:number; sha256:string};
export type MissionState = 'draft'|'review'|'approved'|'rejected'|'revoked'|'active'|'completed';
export type MissionTransition = 'review'|'approve'|'reject'|'revoke'|'activate'|'complete'|'modify';
export type MissionRecord = {mission:MeetingMission; binding:MissionBinding; state:MissionState;
  approval:null|{actorId:string; binding:MissionBinding;source?:'class';generation?:string};
  history:{action:MissionTransition|'create'|'delegate'; actorId:string; state:MissionState; approval?:MissionRecord['approval'];mission:MeetingMission; binding:MissionBinding; at:string}[]};
export function missionBinding(mission:MeetingMission):MissionBinding;
/** A synchronous trusted host callback must return literal true after independent
 * principal authentication. Mission identity alone is never authentication. */
export function openMissionLedger(directory:string, options:{authorize(request:{
  action:MissionTransition|'create'|'attend'|'trust_class'|'revoke_class'|'delegate'; actorId:string; mission:MeetingMission; binding:MissionBinding;classTrust?:ClassTrust
}):unknown}): {
  trustClass(policy:MeetingClass,actorId:string):ClassTrust;
  revokeClass(generation:string,actorId:string):ClassTrust;
  delegate(id:string,expected:MissionBinding,actorId:string,generation:string):MissionRecord;
  get(id:string):MissionRecord;
  create(mission:MeetingMission,actorId:string):MissionRecord;
  transition(id:string,action:MissionTransition,expected:MissionBinding,actorId:string,replacement?:MeetingMission):MissionRecord;
  requireAttendance(id:string,expected:MissionBinding,actorId:string):{mission:MeetingMission; binding:MissionBinding; delegateIdentity:MeetingMission['delegateIdentity']};
};
