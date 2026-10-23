import fs from 'node:fs';
import path from 'node:path';
import {openAuthorityLedger} from './authority-engine.js';
import {createDelegateOperations} from './delegate-operations.js';
const copy = value => structuredClone(value);
const text = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,199}$/.test(value);
/** Trusted host API, never a model tool. Host callbacks authenticate exact
 * payload bindings and resolve/hash immutable local evidence and pointers.
 * Register follow-up, scheduling, task or future system adapters explicitly. */
export function openActionAdapters({directory,engine,participation,adapters,authorizePayload,verifyEvidence}) {
  if (typeof directory !== 'string' || !directory || typeof engine?.evaluate !== 'function' ||
      typeof participation !== 'function' || typeof authorizePayload !== 'function' ||
      typeof verifyEvidence !== 'function' || !adapters || typeof adapters !== 'object')
    throw Error('Trusted action dependencies required');
  const registry = new Map(Object.entries(adapters).map(([name,adapter]) => {
    if (!text(name) || !text(adapter?.action) || typeof adapter.execute !== 'function')
      throw Error('Invalid action adapter');
    return [name,{action:adapter.action,execute:adapter.execute.bind(adapter)}];
  }));
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  const ledger = openAuthorityLedger(path.join(directory,'audit'));
  const lock = path.join(directory,'dispatch.lock');
  return {read:()=>ledger.read(), async run(input) {
    const snapshot=copy(input);
    if (!snapshot || !text(snapshot.id) || !text(snapshot.adapter) || !Object.hasOwn(snapshot,'payload'))
      throw Error('Invalid action invocation');
    const invocation=JSON.parse(JSON.stringify(snapshot));
    if (!Object.hasOwn(invocation,'payload') ||
        Object.keys(invocation).sort().join(',')!=='adapter,id,payload,request')
      throw Error('Invalid action invocation fields');
    fs.mkdirSync(lock,{mode:0o700});
    try {
      if (ledger.read().some(row=>row.record.invocation?.id===invocation.id))
        throw Error('Action id already recorded; reconcile before any new attempt');
      let intent=null;
      try {
        const adapter=registry.get(invocation.adapter), request=invocation.request;
        if (!adapter || request?.action!==adapter.action || !Array.isArray(request.evidence) || !request.evidence.length)
          throw Error('Unknown adapter, mismatched action or missing evidence');
        if (verifyEvidence(copy(request.evidence))!==true || authorizePayload(copy(invocation))!==true)
          throw Error('Unverified evidence or payload authority');
        let decision;
        const operations=createDelegateOperations({engine,participation,handlers:{context(){},disclose(){},act(context){decision=context.decision;}}});
        operations.run('act',request);
        intent=ledger.append({kind:'action_intent',invocation:copy(invocation),decision:copy(decision)});
        const result=await adapter.execute({id:invocation.id,payload:copy(invocation.payload),
          request:copy(request),decision:copy(decision)});
        const receipt=JSON.parse(JSON.stringify(result));
        return ledger.append({kind:'action_result',invocation:copy(invocation),intentSequence:intent.sequence,
          intentHash:intent.sha256,status:'succeeded',receipt});
      } catch (error) {
        ledger.append({kind:'action_result',invocation:copy(invocation),
          intentSequence:intent?.sequence ?? null,intentHash:intent?.sha256 ?? null,
          status:intent?'unknown':'denied',reason:intent?'dispatch_or_receipt_failed':'governance_failed'});
        throw error;
      }
    } finally { fs.rmdirSync(lock); }
  }};
}
