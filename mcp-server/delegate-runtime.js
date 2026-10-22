/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import fs from 'node:fs';
import path from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {randomUUID} from 'node:crypto';
const copy = v => structuredClone(v);
const methods = ['discover','prepare','join','identify','attend','leave','finalize'];
/** Trusted host API. Each attend call performs one bounded observation step. */
export class DelegateRuntime {
  #adapter; #identity; #ledger; #authorize; #directory; #config;
  #state='new'; #busy=false; #meeting=null; #candidates=[]; #presentation=null;
  #acknowledged=null; #checkAuditId=null;
  #joined=false; #runId=randomUUID(); #sequence=0;
  constructor({adapter,identity,ledger,authorize,directory,missionId,binding,actorId}) {
    if (!methods.every(k=>typeof adapter?.[k]==='function') || typeof authorize!=='function')
      throw Error('Trusted adapter and authorization required');
    this.#adapter=adapter; this.#identity=identity; this.#ledger=ledger;
    this.#authorize=authorize; this.#directory=directory;
    this.#config=copy({missionId,binding,actorId});
    fs.mkdirSync(directory,{recursive:true,mode:0o700});
  }
  get state() { return this.#state; }
  #context() { return {runId:this.#runId,meeting:copy(this.#meeting),presentation:copy(this.#presentation)}; }
  #audit(event,details={}) {
    const record={schemaVersion:1,runId:this.#runId,sequence:++this.#sequence,
      at:new Date().toISOString(),event,state:this.#state,...this.#config,
      meetingId:this.#meeting?.meetingId,...details};
    const fd=fs.openSync(path.join(this.#directory,`${this.#runId}-${this.#sequence}.json`),'wx',0o600);
    try { fs.writeFileSync(fd,JSON.stringify(record)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    const dir=fs.openSync(this.#directory,'r');
    try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
  }
  #gate() {
    const {missionId,binding,actorId}=this.#config;
    const fresh=this.#identity.prepareAttendance(this.#ledger,missionId,binding,actorId,this.#meeting.meetingId);
    this.#checkAuditId=fresh.auditId;
    if (this.#acknowledged) {
      const fields=['identity','displayName','disclosure','role','participation','requirements'];
      if (!fields.every(k=>isDeepStrictEqual(fresh[k],this.#acknowledged[k])))
        throw Error('Acknowledged presentation changed; re-identification required');
      this.#presentation=this.#acknowledged;
    } else this.#presentation=fresh;
  }
  #permit(operation,capture) {
    let allowed=false;
    try { allowed=this.#authorize({operation,...copy(this.#config),...this.#context(),capture:copy(capture)})===true; } catch {}
    this.#audit('authority:checked',{operation,allowed,capture,presentationAuditId:this.#presentation?.auditId});
    if (!allowed) throw Error(`Authority denied: ${operation}`);
  }
  async #execute(name,states,fn) {
    if (this.#busy) throw Error('Runtime operation in progress');
    if (!states.includes(this.#state)) throw Error(`Invalid ${name} from ${this.#state}`);
    this.#busy=true;
    try { this.#audit(`${name}:requested`); const result=await fn(); this.#audit(`${name}:completed`); return copy(result); }
    catch (error) {
      this.#state='failed';
      try { this.#audit(`${name}:failed`); } catch {}
      if (this.#joined) {
        try { await this.#adapter.leave(this.#context()); this.#joined=false; }
        catch { /* Leave remains retryable; never finalize a live capture. */ }
      }
      throw error;
    } finally { this.#busy=false; }
  }
  discover() { return this.#execute('discover',['new'],async()=>{
    const meetings=await this.#adapter.discover();
    if (!Array.isArray(meetings) || !meetings.every(m=>typeof m?.meetingId==='string' && m.meetingId.trim()) ||
        new Set(meetings.map(m=>m.meetingId)).size!==meetings.length) throw Error('Invalid discovery');
    this.#candidates=copy(meetings); this.#state='discovered'; return meetings;
  }); }
  prepare(meetingId) { return this.#execute('prepare',['discovered'],async()=>{
    const meeting=this.#candidates.find(m=>m.meetingId===meetingId);
    if (!meeting) throw Error('Meeting was not discovered');
    this.#meeting=meeting; this.#gate(); this.#permit('attendance');
    await this.#adapter.prepare(this.#context()); this.#state='prepared'; return this.#presentation;
  }); }
  join() { return this.#execute('join',['prepared'],async()=>{
    this.#gate(); this.#permit('attendance'); this.#joined=true;
    await this.#adapter.join(this.#context()); this.#state='joined';
  }); }
  identify() { return this.#execute('identify',['joined'],async()=>{
    this.#gate(); this.#permit('attendance');
    const receipt=await this.#adapter.identify(this.#context());
    if (receipt?.meetingId!==this.#meeting.meetingId || receipt?.auditId!==this.#presentation.auditId ||
        receipt?.identityDisplayed!==true || receipt?.attendanceDisclosed!==true) throw Error('Identity disclosure not acknowledged');
    this.#acknowledged=copy(this.#presentation);
    this.#audit('identity:acknowledged',{receipt:copy(receipt)}); this.#state='identified';
  }); }
  attend(capture={audio:false,screen:false}) { return this.#execute('attend',['identified','attending'],async()=>{
    capture=copy(capture);
    if (!capture || Object.keys(capture).sort().join(',')!=='audio,screen' ||
        typeof capture.audio!=='boolean' || typeof capture.screen!=='boolean') throw Error('Explicit capture mode required');
    this.#gate(); this.#permit('attendance'); this.#permit('access',capture);
    if (capture.audio || capture.screen) this.#permit('recording_consent',capture);
    if (capture.screen) this.#permit('screen_capture_consent',capture);
    if (capture.audio || capture.screen) {
      const receipt=copy(await this.#adapter.acknowledgeRecording?.({...this.#context(),capture:copy(capture)}));
      if (receipt?.meetingId!==this.#meeting.meetingId || receipt?.auditId!==this.#presentation.auditId ||
          receipt?.recordingDisclosed!==true || !isDeepStrictEqual(receipt?.capture,capture))
        throw Error('Recording disclosure not acknowledged');
      this.#audit('recording:acknowledged',{receipt});
      this.#gate(); this.#permit('attendance'); this.#permit('access',capture);
      this.#permit('recording_consent',capture);
      if (capture.screen) this.#permit('screen_capture_consent',capture);
    }
    this.#audit('attendance:authorized',{capture,presentationAuditId:this.#acknowledged.auditId,
      checkAuditId:this.#checkAuditId});
    await this.#adapter.attend({...this.#context(),capture});
    this.#gate(); this.#permit('attendance'); this.#state='attending';
  }); }
  leave() { return this.#execute('leave',['prepared','joined','identified','attending','failed'],async()=>{
    if (this.#joined) { await this.#adapter.leave(this.#context()); this.#joined=false; }
    this.#state='left';
  }); }
  finalize() { return this.#execute('finalize',['left','failed'],async()=>{
    if (this.#joined) throw Error('Leave must succeed before finalization');
    await this.#adapter.finalize(this.#context()); this.#state='finalized';
  }); }
}
