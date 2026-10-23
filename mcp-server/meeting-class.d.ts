/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import type {MeetingMission} from './meeting-mission.js';
export interface MeetingClass {
  schemaVersion:1; classId:string; revision:number;
  defaults:Omit<MeetingMission,'meetingClass'>;
}
export function validateMeetingClass(value:unknown):MeetingClass;
export function assertClassNarrowing(mission:MeetingMission,policy:MeetingClass):void;
export function createMeetingClass(input:{classId:string;revision?:number;defaults:Omit<MeetingMission,'meetingClass'>}):MeetingClass;
export function instantiateMeetingClass(policy:MeetingClass,input:{missionId:string;overrides?:Partial<Pick<MeetingMission,
  'objective'|'desiredOutcomes'|'agenda'|'knowledgeScope'|'disclosureScope'|'authorityEnvelope'|'escalationPolicy'|'meetingPolicy'>>}):MeetingMission;
