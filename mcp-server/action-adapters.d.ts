import type {AuthorityRequest,AuthorityRow} from './authority-engine.js';
export interface ActionInvocation {id:string;adapter:string;request:AuthorityRequest;payload:unknown}
export interface ActionAdapter {
  action:string;
  execute(context:{id:string;payload:unknown;request:AuthorityRequest;decision:AuthorityRow}):unknown|Promise<unknown>;
}
export function openActionAdapters(options:{directory:string;
  engine:{evaluate(request:AuthorityRequest):AuthorityRow};
  participation(context:unknown):boolean;
  adapters:Record<string,ActionAdapter>;
  authorizePayload(invocation:ActionInvocation):boolean;
  verifyEvidence(evidence:AuthorityRequest['evidence']):boolean;
}):{read():AuthorityRow[];run(invocation:ActionInvocation):Promise<AuthorityRow>};
