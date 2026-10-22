/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import type {DelegatePresentation,openDelegateIdentity} from './delegate-identity.js';
import type {MissionBinding,openMissionLedger} from './mission-approval.js';
export type Meeting = {meetingId:string; [key:string]:unknown};
export type CaptureMode = {audio:boolean; screen:boolean};
export type AdapterContext = {runId:string; meeting:Meeting|null; presentation:DelegatePresentation|null};
/** Trusted adapters must not capture in prepare/join/identify. Join using the AI
 * identity supplied before entry. Identify must acknowledge actual display and
 * attendance disclosure. Attend is a bounded step, stopping capture before return
 * or rejection. Maintain visible disclosure throughout. Leave is idempotent and
 * stops capture even after partial join failure. Finalize retains immutable local
 * raw artifacts and provenance; it must not delete or rewrite raw evidence.
 * No method grants speech, external disclosure, or action authority. */
export interface MeetingAdapter {
  discover():Promise<Meeting[]>;
  prepare(context:AdapterContext):Promise<void>;
  join(context:AdapterContext):Promise<void>;
  identify(context:AdapterContext):Promise<{meetingId:string; auditId:string; identityDisplayed:true; attendanceDisclosed:true}>;
  /** Disclose exact mode without capturing, before every capturing step. */
  acknowledgeRecording?(context:AdapterContext & {capture:CaptureMode}):Promise<{
    meetingId:string; auditId:string; recordingDisclosed:true; capture:CaptureMode
  }>;
  attend(context:AdapterContext & {capture:CaptureMode}):Promise<void>;
  leave(context:AdapterContext):Promise<void>;
  finalize(context:AdapterContext):Promise<void>;
}
export type RuntimeAuthorization = AdapterContext & {
  operation:'attendance'|'access'|'recording_consent'|'screen_capture_consent';
  missionId:string; binding:MissionBinding; actorId:string; capture?:CaptureMode;
};
/** Supply real trusted stores and independent synchronous host authorization.
 * Consent must be meeting/run/mode specific, never inferred from mission approval.
 * The host schedules bounded attend steps; this API enables no unattended loop. */
export class DelegateRuntime {
  constructor(options:{adapter:MeetingAdapter; identity:ReturnType<typeof openDelegateIdentity>;
    ledger:ReturnType<typeof openMissionLedger>; authorize:(request:RuntimeAuthorization)=>unknown;
    directory:string; missionId:string; binding:MissionBinding; actorId:string});
  readonly state:'new'|'discovered'|'prepared'|'joined'|'identified'|'attending'|'left'|'finalized'|'failed';
  discover():Promise<Meeting[]>;
  prepare(meetingId:string):Promise<DelegatePresentation>;
  join():Promise<void>;
  identify():Promise<void>;
  attend(capture?:CaptureMode):Promise<void>;
  leave():Promise<void>;
  finalize():Promise<void>;
}
