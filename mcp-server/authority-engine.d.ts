/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import type {MeetingMission} from './meeting-mission.js';
export interface AuthorityEvidence { locator:string; sha256:string; pointer:string }
export interface AuthorityRequest {
  participantId:string; meetingId:string; request:string; interpretation:string;
  resources:string[]; recipients:string[]; action:string|null; scope:string|null;
  evidence:AuthorityEvidence[];
}
export interface AuthorityDecision { effect:'allow'|'deny'|'escalate'; reason:string }
export interface AuthorityDecisions {
  access:AuthorityDecision; disclosure:AuthorityDecision; action:AuthorityDecision;
}
export interface AuthorityRow {
  schemaVersion:1; sequence:number; previous:string|null; sha256:string; at:string;
  record:Record<string,unknown>;
}
export interface AuthorityLedger {
  read():AuthorityRow[];
  append(record:Record<string,unknown>):AuthorityRow;
}
export function evaluateAuthority(mission:MeetingMission, request:AuthorityRequest):AuthorityDecisions;
export function openAuthorityLedger(directory:string):AuthorityLedger;
export function createAuthorityEngine(options:{
  missions:{requireAttendance(id:string,binding:{revision:number;sha256:string},actorId:string):{mission:MeetingMission}};
  ledger:AuthorityLedger;
  authorize:(context:{missionId:string;binding:{revision:number;sha256:string};actorId:string;
    request:AuthorityRequest;policy:MeetingMission;permission:'request'|'access'|'disclosure'|'action'})=>boolean;
  missionId:string; binding:{revision:number;sha256:string}; actorId:string;
}):{
  evaluate(request:AuthorityRequest):AuthorityRow;
  recordResponse(decisionSequence:number,response:string,evidence?:AuthorityEvidence[]):AuthorityRow;
};
