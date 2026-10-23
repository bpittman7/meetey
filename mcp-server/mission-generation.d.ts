/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import type {MeetingMission} from './meeting-mission.js';
import {instantiateMeetingClass} from './meeting-class.js';
import type {MeetingClass} from './meeting-class.js';
import {assembleMissionContext} from './mission-context.js';
export function generateMissionProposal(input: {
  meetingClass:MeetingClass; missionId:string; participants:string[];
  agenda?:MeetingMission['agenda'];
  overrides?:Parameters<typeof instantiateMeetingClass>[1]['overrides'];
  requests?:Parameters<typeof assembleMissionContext>[0]['requests'];
  adapters?:Parameters<typeof assembleMissionContext>[0]['adapters'];
  authorize:Parameters<typeof assembleMissionContext>[0]['authorize'];
}):Promise<{
  schemaVersion:1; status:'proposed'; mission:MeetingMission;
  binding:{revision:number;sha256:string}; participants:string[];
  context:Awaited<ReturnType<typeof assembleMissionContext>>;
  basis:{provider:string;resource:string;decisionId:string|null;itemId:string;
    provenance:{locator:string;sha256:string;pointer:string}[]}[];
  reviewPlan:{intendedOutcome:string;source:{provider:string;resource:string;decisionId:string|null;itemId:string;
    provenance:{locator:string;sha256:string;pointer:string}[]}}[];
  explanation:string;
}>;
