/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import { retrieveEvidence, retrievalProperties } from './retrieval.js';

export const reasoningProperties = Object.fromEntries(
  ['topic','since','until','participant'].map(k => [k,retrievalProperties[k]])
);
const normalize = s => s.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ');
const ref = e => ({meetingId:e.meetingId,id:e.id});

/** Read-only local operator reasoning. No object grants delegate authority. */
export function reasonAcrossMeetings(root, query = {}) {
  if (!query || typeof query !== 'object' || Array.isArray(query) ||
      Object.keys(query).some(k => !Object.hasOwn(reasoningProperties,k))) throw Error('Invalid reasoning query');
  const evidence = [], diagnostics = new Map();
  for (let offset = 0;; offset += 500) {
    const page = retrieveEvidence(root,{...query,offset,limit:500});
    evidence.push(...page.matches);
    for (const d of page.diagnostics) diagnostics.set(JSON.stringify(d),d);
    if (!page.truncated) break;
  }
  evidence.sort((a,b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') ||
    a.meetingId.localeCompare(b.meetingId) || a.id.localeCompare(b.id));
  const actions = evidence.filter(e => e.type === 'action');
  const groups = new Map();
  for (const e of actions) {
    if (e.assignee === null || e.status !== 'committed') continue;
    const key = JSON.stringify([normalize(e.text),normalize(e.assignee),e.due]);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(e);
  }
  return {
    schemaVersion:1,
    scope:{query,meetingIds:[...new Set(evidence.map(e=>e.meetingId))],complete:diagnostics.size === 0},
    evidence,
    deterministicDerivations:{
      basis:'deterministic',producer:{tool:'meetey-cross-meeting',version:'1'},
      decisionEvolution:{
        rule:'Decision records ordered by meeting UTC date. Same-day and unknown-date order is unspecified. Sequence does not establish supersession, reversal or agreement.',
        timeline:evidence.filter(e=>e.type === 'decision').map(e=>({date:e.date,...ref(e)})),
      },
      repeatedCommitments:{
        rule:'Committed records across distinct meetings with exact NFKC/case/whitespace-normalized text and assignee, and identical due value. Repetition does not prove noncompletion.',
        groups:[...groups.values()].filter(g=>new Set(g.map(e=>e.meetingId)).size > 1)
          .map(g=>({evidence:g.map(ref),meetingCount:new Set(g.map(e=>e.meetingId)).size})),
      },
      unresolvedActions:{
        rule:'Proposed, committed or unknown status as recorded, not present noncompletion. Completion records are separate; no task identity or resolution is inferred.',
        records:actions.filter(e=>e.status !== 'completed').map(ref),
        completionRecords:actions.filter(e=>e.status === 'completed').map(ref),
      },
    },
    modelInference:{status:'withheld',claims:[],reason:'Semantic links, supersession and current completion are unsupported by deterministic rules. Input inferred evidence retains its basis and rationale.'},
    diagnostics:[...diagnostics.values()],
    limitations:[
      'Only matching verified local evidence is covered; missing evidence is not evidence of absence.',
      'Source verification establishes byte integrity, not factual truth or producer trust.',
      'No access, disclosure or action authority is granted; the existing local operator library boundary applies.',
      'Reads are not a transactional snapshot; concurrent library changes can affect results.',
    ],
  };
}
