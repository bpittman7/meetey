/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0. */
import type {MeetingAdapter, AdapterContext, CaptureMode, Meeting} from './delegate-runtime.js';
type IdentityReceipt = {meetingId:string; auditId:string; identityDisplayed:true; attendanceDisclosed:true};
type RecordingReceipt = {meetingId:string; auditId:string; recordingDisclosed:true; capture:CaptureMode};
/** Trusted supervised host bridge. Attach verifies an already attended call under
 * the supplied AI identity. Maintain visible identity and attendance disclosure
 * until detach. Recording must verify exact mode and explain app-wide scope.
 * Never wire these methods to model output or infer receipts from a local alert.
 * Detach releases only delegate attachment, never hangs up the human's call.
 * All callbacks must complete within host-controlled deadlines. */
export interface LocalMacPresence {
  attach(context:AdapterContext):Promise<boolean>;
  identify(context:AdapterContext):Promise<IdentityReceipt>;
  recording(context:AdapterContext & {capture:CaptureMode; scope:string}):Promise<RecordingReceipt>;
  detach(context:AdapterContext):Promise<boolean>;
}
/** Host-only adapter; use through DelegateRuntime for authorization. No MCP tool,
 * autonomous browser entry, or built-in presence verifier is provided. Native
 * capture requires audio; screen-only steps fail closed. */
export class LocalMacMeetingAdapter implements MeetingAdapter {
  constructor(options:{meeteyDir:string; captureBinary:string; presence:LocalMacPresence; stepSeconds?:number});
  discover():Promise<Meeting[]>;
  prepare(context:AdapterContext):Promise<void>;
  join(context:AdapterContext):Promise<void>;
  identify(context:AdapterContext):Promise<IdentityReceipt>;
  acknowledgeRecording(context:AdapterContext & {capture:CaptureMode}):Promise<RecordingReceipt>;
  attend(context:AdapterContext & {capture:CaptureMode}):Promise<void>;
  leave(context:AdapterContext):Promise<void>;
  finalize():Promise<void>;
}
