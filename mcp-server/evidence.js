/*
 * Copyright 2026 John Joseph
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy at http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/** Local, recomputable evidence. No object in this module grants authority. */
import { readFileSync, lstatSync, realpathSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';

const TYPES = ['transcript_segment', 'screen_observation', 'claim', 'decision', 'action', 'question'];
const ASSERTIONS = TYPES.slice(2);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const text = v => typeof v === 'string' && v.trim().length > 0;
const time = v => v === null || Number.isSafeInteger(v) && v >= 0;
const fail = message => { throw new Error('Invalid evidence: ' + message); };
function keys(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k => !allowed.includes(k))) fail('unknown fields');
}
function relativePath(path) {
  return text(path) && !path.includes('\\') && !path.includes('\0') && !path.startsWith('/') && path.split('/').every(p => p && p !== '.' && p !== '..');
}
function sourceBytes(root, path) {
  if (!relativePath(path)) fail('source path must be portable and relative');
  const base = realpathSync(root);
  let current = base;
  for (const part of path.split('/')) {
    current = resolve(current, part);
    if (lstatSync(current).isSymbolicLink()) fail('symlink source');
  }
  if (!current.startsWith(base + sep) || !lstatSync(current).isFile()) fail('source is not a local file');
  return readFileSync(current);
}
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
  return value;
}
/** Content identity changes with text, interpretation, producer or provenance. */
export function evidenceObject(fields) {
  const copy = JSON.parse(JSON.stringify(fields));
  delete copy.id;
  return { id: 'ev-' + hash(JSON.stringify(canonical(copy))), ...copy };
}
function producer(p) {
  keys(p, ['tool', 'version']);
  if (!text(p.tool) || !text(p.version)) fail('producer required');
}
function validateObject(o) {
  keys(o, ['id', 'type', 'text', 'basis', 'provenance', 'producer', 'rationale', 'fromMs', 'toMs', 'offsetMs', 'speaker', 'assignee', 'due', 'status', 'citation']);
  if (!TYPES.includes(o.type) || !text(o.text) || !['observed', 'inferred'].includes(o.basis)) fail('type, text or basis');
  if (o.id !== evidenceObject(o).id) fail('object content identity');
  producer(o.producer);
  if (o.citation !== undefined) {
    const c = o.citation;
    keys(c, ['transcript_path', 'transcript_sha256', 'segment_index', 'start', 'end']);
    if (!ASSERTIONS.includes(o.type) || !relativePath(c.transcript_path) || !/^[a-f0-9]{64}$/.test(c.transcript_sha256) || !Number.isSafeInteger(c.segment_index) || c.segment_index < 0 || !Number.isFinite(c.start) || !Number.isFinite(c.end) || c.start < 0 || c.end <= c.start) fail('segment citation');
    if (!o.provenance?.some(p => p.kind === 'source' && p.path === c.transcript_path && p.sha256 === c.transcript_sha256 && new RegExp('^/(transcription|segments)/'+c.segment_index+'$').test(p.pointer))) fail('citation provenance mismatch');
  }

  if (!Array.isArray(o.provenance) || !o.provenance.length) fail('support required');
  for (const p of o.provenance) {
    if (p?.kind === 'source') {
      keys(p, ['kind', 'path', 'sha256', 'pointer']);
      if (!relativePath(p.path) || !/^[a-f0-9]{64}$/.test(p.sha256) || typeof p.pointer !== 'string' || !/^(\/(?:[^~]|~[01])*)*$/.test(p.pointer)) fail('source reference');
    } else if (p?.kind === 'object') {
      keys(p, ['kind', 'id']);
      if (!text(p.id)) fail('object reference');
    } else fail('provenance kind');
  }
  if (o.basis === 'inferred' && !text(o.rationale)) fail('inference rationale required');
  if (o.basis === 'observed' && o.rationale !== undefined) fail('observed rationale');
  const specific = o.type === 'transcript_segment' ? ['fromMs', 'toMs', 'speaker'] : o.type === 'screen_observation' ? ['offsetMs'] : o.type === 'action' ? ['assignee', 'due', 'status'] : [];
  for (const k of ['fromMs', 'toMs', 'speaker', 'offsetMs', 'assignee', 'due', 'status']) if (k in o && !specific.includes(k)) fail('field does not belong to type');
  if (o.type === 'transcript_segment' && (!time(o.fromMs) || !time(o.toMs) || o.fromMs !== null && o.toMs !== null && o.toMs < o.fromMs || !(o.speaker === null || text(o.speaker)))) fail('transcript range or speaker');
  if (o.type === 'screen_observation' && !time(o.offsetMs)) fail('screen offset');
  if (!ASSERTIONS.includes(o.type) && (o.basis !== 'observed' || o.provenance.some(p => p.kind !== 'source'))) fail('observation must cite source');
  if (o.type === 'action' && (!(o.assignee === null || text(o.assignee)) || !(o.due === null || text(o.due)) || !['proposed', 'committed', 'completed', 'unknown'].includes(o.status))) fail('action metadata');
}
function pointerValue(bytes, pointer) {
  let value;
  try { value = JSON.parse(bytes.toString('utf8')); }
  catch(e) { if (pointer === '') return bytes.toString('utf8'); throw e; }
  for (const token of pointer === '' ? [] : pointer.slice(1).split('/')) {
    const key = token.replace(/~1/g, '/').replace(/~0/g, '~');
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) fail('unresolved source selector');
    value = value[key];
  }
  return value;
}
/** Validate graph integrity; with root, also verify current bytes and selectors.
 * Observed means reported in the source, never independently verified truth.
 */
export function validateEvidence(bundle, { root } = {}) {
  keys(bundle, ['schemaVersion', 'meetingId', 'objects']);
  if (bundle.schemaVersion !== 1 || !/^meetey-\d+$/.test(bundle.meetingId) || !Array.isArray(bundle.objects)) fail('bundle version or identity');
  const byId = new Map();
  for (const o of bundle.objects) {
    validateObject(o);
    if (byId.has(o.id)) fail('duplicate object');
    byId.set(o.id, o);
  }
  const visiting = new Set(), done = new Set(), sources = new Map();
  function visit(o) {
    if (visiting.has(o.id)) fail('cyclic provenance');
    if (done.has(o.id)) return;
    visiting.add(o.id);
    for (const p of o.provenance) {
      if (p.kind === 'object') {
        const support = byId.get(p.id);
        if (!support) fail('missing supporting object');
        if (o.basis === 'observed' && support.basis === 'inferred') fail('inference cannot support observed assertion');
        visit(support);
      } else {
        if (sources.has(p.path) && sources.get(p.path).sha256 !== p.sha256) fail('conflicting source versions');
        if (!sources.has(p.path)) sources.set(p.path, { sha256:p.sha256, bytes:root === undefined ? null : sourceBytes(root,p.path) });
        const source = sources.get(p.path);
        if (source.bytes) {
          if (hash(source.bytes) !== p.sha256) fail('source content changed: ' + p.path);
          const selected = pointerValue(source.bytes, p.pointer);
          if (o.citation && p.path === o.citation.transcript_path) {
            const start = selected.offsets?.from !== undefined ? selected.offsets.from / 1000 : selected.start;
            const end = selected.offsets?.to !== undefined ? selected.offsets.to / 1000 : selected.end;
            if (start !== o.citation.start || end !== o.citation.end) fail('citation range mismatch');
          }
          if (!ASSERTIONS.includes(o.type) && selected !== o.text) fail('observation does not match source text');
          if (!ASSERTIONS.includes(o.type)) {
            const parent = pointerValue(source.bytes, p.pointer.slice(0,p.pointer.lastIndexOf('/')));
            if (o.type === 'transcript_segment' && (o.fromMs !== (parent.offsets?.from ?? null) || o.toMs !== (parent.offsets?.to ?? null) || o.speaker !== null && o.speaker !== parent.speaker)) fail('transcript metadata does not match source');
            if (o.type === 'screen_observation' && o.offsetMs !== (parent.offsetMs ?? null)) fail('screen metadata does not match source');
          }
        }
      }
    }
    visiting.delete(o.id); done.add(o.id);
  }
  for (const o of bundle.objects) visit(o);
  return bundle;
}

/** Explicit read-only import; malformed inputs fail without changing evidence.
 * Unknown speaker/timing remains null. No decision/action extraction is guessed.
 */
export function importEvidence({ root, meetingId, whisperPath, frameIndexPath }) {
  const objects = [];
  function load(path) {
    const bytes = sourceBytes(root, path);
    return { value:JSON.parse(bytes.toString('utf8')), ref:pointer => ({ kind:'source', path, sha256:hash(bytes), pointer }) };
  }
  if (whisperPath !== undefined) {
    const { value, ref } = load(whisperPath);
    const key = value.transcription !== undefined ? 'transcription' : 'segments';
    if (!Array.isArray(value[key])) fail('Whisper segments');
    value[key].forEach((s, i) => {
      const field = s.text !== undefined ? 'text' : 'sentence';
      if (typeof s[field] !== 'string') fail('Whisper text');
      if (!s[field].trim()) return;
      objects.push(evidenceObject({ type:'transcript_segment', text:s[field], basis:'observed',
        fromMs:s.offsets?.from ?? null, toMs:s.offsets?.to ?? null, speaker:null,
        producer:{ tool:'meetey-evidence-whisper-import', version:'1' }, provenance:[ref(`/${key}/${i}/${field}`)] }));
    });
  }
  if (frameIndexPath !== undefined) {
    const { value, ref } = load(frameIndexPath);
    const frames = Array.isArray(value) ? value : value.frames;
    if (!Array.isArray(frames)) fail('frame index');
    frames.forEach((frame, i) => {
      if (frame.ocrText === undefined || frame.ocrText === null) return;
      if (typeof frame.ocrText !== 'string') fail('OCR text');
      if (!frame.ocrText.trim()) return;
      objects.push(evidenceObject({ type:'screen_observation', text:frame.ocrText, basis:'observed', offsetMs:frame.offsetMs ?? null,
        producer:{ tool:'meetey-evidence-ocr-import', version:'1' }, provenance:[ref(`${Array.isArray(value) ? '' : '/frames'}/${i}/ocrText`)] }));
    });
  }
  return validateEvidence({ schemaVersion:1, meetingId, objects }, {root});
}
