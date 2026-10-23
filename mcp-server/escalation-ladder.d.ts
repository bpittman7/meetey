/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import type {AuthorityRequest, AuthorityRow, AuthorityLedger} from './authority-engine.js';
export interface EscalationContext {confidence:number; urgency:'routine'|'urgent'; principalReachable:boolean}
export interface PrincipalResponse {principalId:string; text:string}
export function createEscalationLadder(options:{
  authority:{evaluate(request:AuthorityRequest):AuthorityRow}; ledger:AuthorityLedger;
  authenticateResponse:(context:{decision:AuthorityRow;response:PrincipalResponse})=>boolean;
}):{
  decide(request:AuthorityRequest,context:EscalationContext):AuthorityRow;
  recordResponse(sequence:number,response:PrincipalResponse):AuthorityRow;
};
