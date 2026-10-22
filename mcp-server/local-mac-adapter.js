/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import fs from 'node:fs';
import path from 'node:path';
import {spawn, execFileSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';
import {randomInt} from 'node:crypto';
import {findMeeting, keyFor} from './meeting-detection.js';
import {readActive, writeActive, clearActive} from './session-state.js';
import {createManifest, updateManifest, finishManifest} from './meeting-manifest.js';

/** Host-only supervised attachment to an already open local call. The trusted
 * presence bridge must maintain the supplied AI identity/disclosure until detach.
 * It is not a model callback or an authorization source. No automatic call entry.
 */
export class LocalMacMeetingAdapter {
  #options; #meeting; #run; #identified; #receipt; #child; #done; #attached=false;
  constructor({meeteyDir, captureBinary, presence, stepSeconds=30,
    platform=process.platform, launch=spawn, listWindows}) {
    if (platform!=='darwin') throw Error('Local Mac adapter requires macOS');
    if (!path.isAbsolute(meeteyDir) || !path.isAbsolute(captureBinary) ||
        !Number.isInteger(stepSeconds) || stepSeconds<1 || stepSeconds>300 ||
        !['attach','identify','recording','detach'].every(k=>typeof presence?.[k]==='function'))
      throw Error('Trusted local paths and presence bridge required');
    this.#options={meeteyDir,captureBinary,presence,stepSeconds,launch,
      listWindows:listWindows ?? (()=>JSON.parse(execFileSync(captureBinary,['--list-windows'],
        {encoding:'utf8',timeout:15000,maxBuffer:4*1024*1024})))};
  }
  #idle() {
    if (this.#child || readActive(this.#options.meeteyDir)) throw Error('Capture already active; enumeration prohibited');
  }
  #bound(c) {
    if (!this.#meeting || c.runId!==this.#run ||
        !isDeepStrictEqual(c.meeting,this.#meeting)) throw Error('Local meeting binding mismatch');
  }
  async discover() {
    this.#idle();
    return this.#options.listWindows().filter(w=>findMeeting([w])).map(w=>({
      meetingId:keyFor(w),bundleID:w.bundleID,windowID:w.windowID,title:w.title,
      attachment:'supervised_local'}));
  }
  async prepare(c) {
    this.#idle();
    const actual=(await this.discover()).find(m=>isDeepStrictEqual(m,c.meeting));
    if (!actual || !c.presentation?.auditId) throw Error('Meeting unavailable or identity missing');
    this.#meeting=structuredClone(actual); this.#run=c.runId;
  }
  async join(c) {
    this.#bound(c);
    // Bridge verifies the call is already attended under the supplied AI identity.
    // Setting this binding before await permits cleanup after partial attachment.
    this.#attached=true;
    if (await this.#options.presence.attach(structuredClone(c))!==true)
      throw Error('Supervised AI attachment not confirmed');
  }
  async identify(c) {
    this.#bound(c);
    const r=await this.#options.presence.identify(structuredClone(c));
    if (r?.meetingId!==c.meeting.meetingId || r?.auditId!==c.presentation.auditId ||
        r?.identityDisplayed!==true || r?.attendanceDisclosed!==true)
      throw Error('Local identity disclosure not confirmed');
    this.#identified=c.presentation.auditId;
    return structuredClone(r);
  }
  async acknowledgeRecording(c) {
    this.#bound(c); this.#receipt=null;
    const r=await this.#options.presence.recording(structuredClone({...c,
      scope:'All target app audio; screen includes all target app content on selected display'}));
    if (r?.meetingId!==c.meeting.meetingId || r?.auditId!==this.#identified ||
        r?.recordingDisclosed!==true || !isDeepStrictEqual(r.capture,c.capture))
      throw Error('Local recording disclosure not confirmed');
    this.#receipt=structuredClone(r); return structuredClone(r);
  }
  async attend(c) {
    this.#bound(c); this.#idle();
    if (c.presentation.auditId!==this.#identified) throw Error('Identification required');
    const mode=c.capture;
    if (!mode || Object.keys(mode).sort().join(',')!=='audio,screen' ||
        typeof mode.audio!=='boolean' || typeof mode.screen!=='boolean' || (mode.screen && !mode.audio))
      throw Error('Swift capture requires audio; screen-only unsupported');
    if (!mode.audio) return;
    const receipt=this.#receipt; this.#receipt=null;
    if (!receipt || !isDeepStrictEqual(receipt.capture,mode)) throw Error('Fresh recording receipt required');
    const o=this.#options;
    const dir=path.join(o.meeteyDir,'recordings'); fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const id=`meetey-${Date.now()}${randomInt(100000,1000000)}`, outputPath=path.join(dir,id+'.wav');
    const framesDir=mode.screen ? path.join(dir,id+'-frames') : null;
    createManifest({sessionId:id,outputPath,framesDir,startedBy:'mcp',bundleID:this.#meeting.bundleID,label:this.#meeting.title});
    if (!updateManifest(outputPath,m=>{
      m.identity.delegate=structuredClone(c.presentation);
      m.provenance.push({event:'local_adapter_capture',runId:c.runId,meetingId:c.meeting.meetingId,
        presentationAuditId:this.#identified,receipt,at:new Date().toISOString()});
    })) throw Error('Cannot persist delegate provenance');
    const args=['--app',this.#meeting.bundleID,'--output',outputPath,
      '--stop-after',String(o.stepSeconds),'--auto-stop','--menu-bar','--label',c.presentation.displayName];
    if (framesDir) args.push('--video','--frames-dir',framesDir);
    let timer,killTimer;
    try {
      const child=o.launch(o.captureBinary,args,{stdio:['ignore','ignore','ignore']});
      this.#child=child;
      this.#done=new Promise((resolve,reject)=>{
        child.once('error',reject);
        child.once('close',(code,signal)=>code===0 ? resolve() : reject(Error(`Capture interrupted: ${code}/${signal}`)));
      });
      // Native stop-after is primary; host watchdog also bounds startup hangs.
      timer=setTimeout(()=>child.kill('SIGTERM'),(o.stepSeconds+15)*1000);
      killTimer=setTimeout(()=>child.kill('SIGKILL'),(o.stepSeconds+25)*1000);
      try { writeActive(o.meeteyDir,{pid:child.pid,sessionId:id,outputPath,framesDir,startedAt:new Date().toISOString()}); }
      catch(e) { child.kill('SIGTERM'); await this.#done.catch(()=>{}); throw e; }
      await this.#done;
      if (fs.statSync(outputPath).size<=44) throw Error('Capture produced no audio evidence');
      finishManifest(outputPath);
    } catch(e) {
      finishManifest(outputPath,{state:'interrupted',reason:e.message}); throw e;
    } finally {
      clearTimeout(timer); clearTimeout(killTimer);
      const active=readActive(o.meeteyDir);
      if (active?.sessionId===id) clearActive(o.meeteyDir);
      this.#child=null; this.#done=null;
    }
  }
  async leave(c) {
    if (this.#child) { this.#child.kill('SIGTERM'); await this.#done.catch(()=>{}); }
    if (this.#meeting) {
      this.#bound(c);
      if (await this.#options.presence.detach(structuredClone(c))!==true) throw Error('Local detach not confirmed');
    }
    this.#attached=false; this.#identified=null; this.#receipt=null;
  }
  async finalize() {
    if (this.#child || this.#attached) throw Error('Detach before finalizing');
    // Raw WAVs, frame manifests and provenance are retained byte-for-byte.
  }
}
