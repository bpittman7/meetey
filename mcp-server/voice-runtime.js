/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import {createHash,randomUUID} from 'node:crypto';
import {createDelegateOperations} from './delegate-operations.js';
const copy=v=>structuredClone(v);
const hash=v=>createHash('sha256').update(v).digest('hex');
/** Trusted host API. Routes own generated audio only; they never alter capture.
 * approveDelivery binds exact text, identity, route and request to host intent.
 * participation must check current attendance and acknowledged delegate identity.
 * stop must synchronously mute and flush output; write resolves after playback.
 */
export function createVoiceRuntime({provider,route,authority,ledger,participation,approveDelivery,identity}) {
  if (provider?.local!==true || typeof provider.synthesize!=='function' ||
      typeof route?.id!=='string' || !route.id || typeof route.write!=='function' ||
      typeof route.stop!=='function' || typeof ledger?.append!=='function' ||
      typeof participation!=='function' || typeof approveDelivery!=='function' ||
      !identity || !['delegateId','principalId','displayName','disclosure'].every(k=>typeof identity[k]==='string' && identity[k].trim()))
    throw Error('Trusted local voice dependencies and explicit identity required');
  const speaker=copy(identity), routeId=route.id;
  let active=null,state='idle',otherSpeaking=false,closed=false,faulted=false;
  const audit=(kind,details={})=>ledger.append({kind,routeId,identity:copy(speaker),...details});
  function interrupt(reason='operator') {
    const job=active;
    if (!job) return;
    job.controller.abort();
    try { route.stop(); } catch(error) { faulted=true; throw error; }
    finally { active=null;state='idle';audit('voice_interrupted',{utteranceId:job.id,reason}); }
  }
  return {
    status() {return {state,otherSpeaking,closed,faulted,routeId,identity:copy(speaker),utteranceId:active?.id??null};},
    setOtherSpeaking(value) {
      if (typeof value!=='boolean') throw Error('Boolean turn state required');
      otherSpeaking=value;
      if (value) interrupt('other_speaker');
    },
    interrupt,
    close() {closed=true;interrupt('closed');},
    async speak({request,text}) {
      if (closed || faulted || active || otherSpeaking) throw Error('Voice unavailable or turn occupied');
      if (typeof text!=='string' || !text.trim() || text.length>20000 ||
          !['answer_question','ask_question','propose'].includes(request?.action) ||
          !Array.isArray(request.recipients) || !request.recipients.length)
        throw Error('Scoped speech action and explicit recipients required');
      const r=copy(request),job={id:randomUUID(),controller:new AbortController()};
      const binding={utteranceId:job.id,text,sha256:hash(text),identity:copy(speaker),routeId,request:copy(r)};
      const valid=()=>active===job && !job.controller.signal.aborted && !otherSpeaking && !closed && !faulted;
      const operations=createDelegateOperations({engine:authority,
        participation:()=>valid() && participation(copy(binding))===true && approveDelivery(copy(binding))===true,
        handlers:{context(){throw Error('Unsupported');},disclose(){throw Error('Unsupported');},
          act({decision}) {
            if (!valid()) throw Error('Voice interrupted');
            audit('voice_audio_dispatch',{...copy(binding),audioSha256:hash(job.audio),authoritySequence:decision.sequence,authorityHash:decision.sha256});
            return route.write(job.audio,{signal:job.controller.signal,identity:copy(speaker),utteranceId:job.id});
          }}});
      active=job;state='generating';
      try {
        if (participation(copy(binding))!==true || approveDelivery(copy(binding))!==true) throw Error('Voice participation denied');
        audit('voice_generation_started',copy(binding));
        const audio=await provider.synthesize({text,identity:copy(speaker),signal:job.controller.signal});
        if (!valid()) return {utteranceId:job.id,status:'interrupted'};
        if (!(audio instanceof Uint8Array) || !audio.byteLength) throw Error('Invalid generated audio');
        job.audio=new Uint8Array(audio);state='speaking';
        await operations.run('act',r);
        if (!valid()) return {utteranceId:job.id,status:'interrupted'};
        audit('voice_completed',{utteranceId:job.id,audioSha256:hash(job.audio)});
        return {utteranceId:job.id,status:'completed'};
      } catch(error) {
        if (active===job) interrupt('failure');
        throw error;
      } finally {if (active===job) {active=null;state='idle';}}
    },
  };
}
