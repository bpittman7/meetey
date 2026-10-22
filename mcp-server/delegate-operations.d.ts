/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import type {AuthorityRequest,AuthorityRow} from './authority-engine.js';
export type DelegateOperation = 'context'|'disclose'|'act';
export function createDelegateOperations(options:{
  engine:{evaluate(request:AuthorityRequest):AuthorityRow};
  participation(context:{operation:DelegateOperation;request:AuthorityRequest}):boolean;
  handlers:Record<DelegateOperation,(context:{request:AuthorityRequest;decision:AuthorityRow})=>unknown>;
}):{run(operation:DelegateOperation,request:AuthorityRequest):unknown};
