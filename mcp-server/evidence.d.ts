/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
export type Provenance =
  | { kind: 'source'; path: string; sha256: string; pointer: string }
  | { kind: 'object'; id: string };
type Base = {
  citation?: { transcript_path: string; transcript_sha256: string; segment_index: number; start: number; end: number };
  id: string;
  text: string;
  producer: { tool: string; version: string };
  provenance: [Provenance, ...Provenance[]];
};
type Interpretation =
  | { basis: 'observed'; rationale?: never }
  | { basis: 'inferred'; rationale: string };
export type EvidenceObject = Base & (
  | { type: 'transcript_segment'; basis: 'observed'; fromMs: number | null; toMs: number | null; speaker: string | null }
  | { type: 'screen_observation'; basis: 'observed'; offsetMs: number | null }
  | ({ type: 'claim' | 'decision' | 'question' } & Interpretation)
  | ({ type: 'action'; assignee: string | null; due: string | null;
       status: 'proposed' | 'committed' | 'completed' | 'unknown' } & Interpretation)
);
export type EvidenceBundle = { schemaVersion: 1; meetingId: string; objects: EvidenceObject[] };
type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;
export function evidenceObject(fields: WithoutId<EvidenceObject>): EvidenceObject;
export function validateEvidence(bundle: unknown, options?: { root?: string }): EvidenceBundle;
export function importEvidence(options: { root: string; meetingId: string; whisperPath?: string; frameIndexPath?: string }): EvidenceBundle;
