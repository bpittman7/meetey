/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
const copy = v => structuredClone(v);
/** Trusted host boundary, never a model tool. Handlers bind exact resources,
 * recipients and scope to real operations. Context reads return local data only.
 * Participation must check authenticated meeting, current runtime state and
 * acknowledged delegate identity. Decisions are never reusable execution tokens.
 */
export function createDelegateOperations({engine, handlers, participation}) {
  if (typeof engine?.evaluate !== 'function' || typeof participation !== 'function' ||
      !['context','disclose','act'].every(k=>typeof handlers?.[k]==='function'))
    throw Error('Trusted operation dependencies required');
  const evaluate=engine.evaluate.bind(engine), check=participation;
  const dispatch=Object.fromEntries(['context','disclose','act'].map(k=>[k,handlers[k]]));
  return {run(operation, request) {
    if (!Object.hasOwn(dispatch,operation)) throw Error('Unknown delegate operation');
    const r=copy(request), row=evaluate(r);
    const required=operation==='context' ? ['access'] : operation==='disclose' ? ['access','disclosure'] :
      ['action',...(r.resources.length ? ['access'] : []),...(r.recipients.length ? ['disclosure'] : [])];
    if ((operation==='context' && (r.recipients.length || r.action!==null || r.scope!==null)) ||
        (operation==='disclose' && (r.action!==null || r.scope!==null)) ||
        (operation==='act' && (r.action===null || r.scope===null)))
      throw Error('Operation does not match authority request');
    if (!required.every(k=>row?.record?.decisions?.[k]?.effect==='allow')) throw Error('Delegate permission denied');
    if (operation!=='context' && check({operation,request:copy(r)})!==true)
      throw Error('Delegate participation denied');
    // The participation callback may revoke policy; recheck before dispatch.
    const fresh=evaluate(copy(r));
    if (!required.every(k=>fresh?.record?.decisions?.[k]?.effect==='allow'))
      throw Error('Delegate permission denied');
    return dispatch[operation]({request:copy(r),decision:copy(fresh)});
  }};
}
