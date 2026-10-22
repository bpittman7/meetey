/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import type {AdapterContext,CaptureMode,DelegateRuntime,MeetingAdapter} from './delegate-runtime.js';
/** Independently verified trusted host bridge. Arm establishes an external
 * host-death-resistant lease and exclusive capture ownership across all entry
 * points, mutes mic/camera, maintains disclosed identity/purpose, and fences late
 * callbacks on signal cancellation or expiry. Stop detaches independently of a
 * pending adapter call. Neither receipt is an authorization grant. */
export interface ObserverSafety {
  arm(context:AdapterContext & {expiresAt:number;capture:CaptureMode;signal:AbortSignal}):Promise<boolean>;
  stop():Promise<boolean>;
}
export type ObserverAdapter = Omit<MeetingAdapter,'attend'> & {
  /** Absolute local file references, including raw artifacts and manifests.
   * Capturing steps must return at least one reference. */
  attend(context:AdapterContext & {capture:CaptureMode;signal:AbortSignal}):Promise<{evidence:string[]}|void>;
};
export function runUnattendedObserver(options:Omit<ConstructorParameters<typeof DelegateRuntime>[0],'adapter'> & {
  adapter:ObserverAdapter;safety:ObserverSafety;meetingId:string;capture:CaptureMode;
  evidenceRoot:string;steps?:number;timeoutMs?:number;maxDurationMs?:number;signal?:AbortSignal;
}):Promise<{
  schemaVersion:1;kind:'unattended_observer_handoff';missionId:string;meetingId:string;
  status:'completed'|'interrupted';failure:string|null;
  cleanup:'confirmed'|'unconfirmed'|'no_entry';runtimeState:string;
  evidence:{path:string;sha256:string}[];journal:{path:string;sha256:string}[];
  limitations:string[];handoffPath:string;
}>;
