/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import type {AuthorityRequest,AuthorityRow,AuthorityLedger} from './authority-engine.js';
export interface VoiceIdentity {delegateId:string;principalId:string;displayName:string;disclosure:string}
export interface VoiceBinding {
  utteranceId:string;text:string;sha256:string;identity:VoiceIdentity;routeId:string;request:AuthorityRequest;
}
export function createVoiceRuntime(options:{
  identity:VoiceIdentity;
  provider:{local:true;synthesize(input:{text:string;identity:VoiceIdentity;signal:AbortSignal}):Promise<Uint8Array>};
  route:{id:string;write(audio:Uint8Array,context:{signal:AbortSignal;identity:VoiceIdentity;utteranceId:string}):void|Promise<void>;stop():void};
  authority:{evaluate(request:AuthorityRequest):AuthorityRow};
  ledger:Pick<AuthorityLedger,'append'>;
  participation(binding:VoiceBinding):boolean;
  approveDelivery(binding:VoiceBinding):boolean;
}):{
  status():{state:'idle'|'generating'|'speaking';otherSpeaking:boolean;closed:boolean;faulted:boolean;routeId:string;identity:VoiceIdentity;utteranceId:string|null};
  speak(input:{request:AuthorityRequest;text:string}):Promise<{utteranceId:string;status:'completed'|'interrupted'}>;
  setOtherSpeaking(value:boolean):void;
  interrupt(reason?:string):void;
  close():void;
};
