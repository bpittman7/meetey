/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {DelegateRuntime} from './delegate-runtime.js';

/** Trusted host API, never model-facing. safety.arm must install a host-death
 * resistant expiry lease, serialize ALL capture entry points, mute mic/camera,
 * maintain participant-visible identity/purpose, and fence late adapter callbacks
 * after signal cancellation. stop independently stops capture and detaches even
 * during a hung join. Neither method grants mission authority. The supervised
 * LocalMac adapter alone does NOT satisfy this unattended contract. */
export async function runUnattendedObserver({adapter,safety,meetingId,capture,
  steps=1,timeoutMs=30000,maxDurationMs=300000,signal,evidenceRoot,...options}) {
  if (!['arm','stop'].every(k=>typeof safety?.[k]==='function') ||
      !Number.isInteger(steps) || steps<1 || steps>100 ||
      !Number.isInteger(timeoutMs) || timeoutMs<1 || timeoutMs>600000 ||
      !Number.isInteger(maxDurationMs) || maxDurationMs<1 || maxDurationMs>3600000 ||
      typeof meetingId!=='string' || !meetingId.trim() ||
      !capture || Object.keys(capture).sort().join(',')!=='audio,screen' ||
      typeof capture.audio!=='boolean' || typeof capture.screen!=='boolean')
    throw Error('Explicit bounded configuration and trusted unattended safety bridge required');
  capture=structuredClone(capture);
  const root=fs.realpathSync(evidenceRoot);
  const directory=path.join(options.directory,`observer-${randomUUID()}`);
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  const controller=new AbortController(), cancel=()=>controller.abort();
  signal?.addEventListener('abort',cancel,{once:true});
  if(signal?.aborted) cancel();
  const deadline=Date.now()+maxDurationMs, expiry=setTimeout(cancel,maxDurationMs);
  const evidence=[];
  let armed=false,stopped=false,failure=null,runtime;
  async function bounded(fn,cleanup=false) {
    if(!cleanup && controller.signal.aborted) throw Error('Observer cancelled or expired');
    let timer,listener;
    try {
      return await Promise.race([Promise.resolve().then(()=>{
        if(!cleanup && controller.signal.aborted) throw Error('Observer cancelled or expired');
        return fn();
      }),new Promise((_,reject)=>{
        timer=setTimeout(()=>{if(!cleanup) cancel();reject(Error('Observer operation deadline'));},timeoutMs);
        if(!cleanup) {
          listener=()=>reject(Error('Observer cancelled or expired'));
          controller.signal.addEventListener('abort',listener,{once:true});
          if(controller.signal.aborted) listener();
        }
      })]);
    } finally {clearTimeout(timer);if(listener) controller.signal.removeEventListener('abort',listener);}
  }
  const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  function reference(file) {
    const actual=fs.realpathSync(file),relative=path.relative(root,actual);
    if(!relative || relative.startsWith('..') || path.isAbsolute(relative) || !fs.statSync(actual).isFile())
      throw Error('Evidence must be a local file within evidenceRoot');
    return {path:relative,sha256:hash(actual)};
  }
  // Every fresh runtime gate obtains the approved purpose from the trusted ledger.
  const identity={prepareAttendance(...args){
    const p=options.identity.prepareAttendance(...args);
    const {mission}=options.ledger.requireAttendance(options.missionId,options.binding,options.actorId);
    if(p.role!=='observer' || p.participation!=='observer' || mission.authorityEnvelope.grants.length)
      throw Error('Unattended attendance requires observer-only mission');
    p.disclosure+=` Purpose: ${mission.objective}`;
    return p;
  }};
  const wrapped={};
  for(const method of ['discover','prepare','join','identify','acknowledgeRecording','attend','leave','finalize']) {
    wrapped[method]=async context=>{
      const cleanup=['leave','finalize'].includes(method);
      if(method==='join') {
        armed=true; // Partial arm also requires independent cleanup.
        const ok=await bounded(()=>safety.arm({...structuredClone(context),expiresAt:deadline,
          capture:structuredClone(capture),signal:controller.signal}));
        if(ok!==true) throw Error('Unattended safety lease not confirmed');
        identity.prepareAttendance(options.ledger,options.missionId,options.binding,options.actorId,meetingId);
        if(options.authorize({operation:'attendance',missionId:options.missionId,
          binding:structuredClone(options.binding),actorId:options.actorId,
          ...structuredClone(context)})!==true) throw Error('Authority denied after safety arm');
      }
      if(typeof adapter[method]!=='function') throw Error(`Adapter method required: ${method}`);
      const result=await bounded(()=>adapter[method](context ?
        {...structuredClone(context),signal:controller.signal} : undefined),cleanup);
      if(method==='attend') {
        if((capture.audio || capture.screen) && (!Array.isArray(result?.evidence) || !result.evidence.length))
          throw Error('Authorized capture returned no recoverable evidence references');
        if(result?.evidence) for(const file of result.evidence) evidence.push(reference(file));
      }
      return result;
    };
  }
  try {
    runtime=new DelegateRuntime({...options,directory,adapter:wrapped,identity});
    await runtime.discover();await runtime.prepare(meetingId);await runtime.join();await runtime.identify();
    for(let i=0;i<steps;i++) await runtime.attend(capture);
    await runtime.leave();await runtime.finalize();
  } catch(error) {failure=error.message;}
  finally {
    cancel();clearTimeout(expiry);signal?.removeEventListener('abort',cancel);
    if(armed) {
      try {stopped=await bounded(()=>safety.stop(),true)===true;} catch {stopped=false;}
      if(!stopped) failure=failure ?? 'Safety stop unconfirmed; external lease expiry required';
    }
  }
  const journal=fs.readdirSync(directory).filter(f=>f.endsWith('.json')).sort()
    .map(f=>({path:f,sha256:hash(path.join(directory,f))}));
  const handoff={schemaVersion:1,kind:'unattended_observer_handoff',missionId:options.missionId,
    binding:options.binding,meetingId,capture,status:failure?'interrupted':'completed',failure,
    cleanup:armed?(stopped?'confirmed':'unconfirmed'):'no_entry',
    runtimeState:runtime?.state ?? 'failed',evidence,journal,
    limitations:['No interpreted meeting claims; use separate provenance-backed processing.']};
  const file=path.join(directory,'handoff.json'),fd=fs.openSync(file,'wx',0o600);
  try {fs.writeFileSync(fd,JSON.stringify(handoff,null,2));fs.fsyncSync(fd);} finally {fs.closeSync(fd);}
  const dir=fs.openSync(directory,'r');try {fs.fsyncSync(dir);} finally {fs.closeSync(dir);}
  return {...handoff,handoffPath:file};
}
