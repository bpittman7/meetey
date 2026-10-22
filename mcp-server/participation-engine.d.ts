/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import type {AuthorityRequest,AuthorityRow} from './authority-engine.js';
import type {MeetingMission} from './meeting-mission.js';
export type ParticipationDecision = 'silent'|'answer'|'ask'|'clarify'|'propose'|'escalate'|'defer';
export interface MissionProgress {
  status:'active'|'paused'|'complete'; completedOutcomes:string[];
  ready:boolean; alreadyAddressed:boolean;
}
export function createParticipationEngine(options:{
  authority:{evaluate(request:AuthorityRequest):AuthorityRow};
  ledger:{append(record:Record<string,unknown>):unknown};
  missionState(context:{request:AuthorityRequest;policy:MeetingMission|null}):MissionProgress;
  participation(context:{request:AuthorityRequest;policy:MeetingMission|null}):boolean;
}):{decide(request:AuthorityRequest,suggestion:{kind:ParticipationDecision;outcome:string}):unknown};
