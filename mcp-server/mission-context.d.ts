/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import type { MeetingMission } from './meeting-mission.js';
export type ContextProvider = 'meetey' | 'explicit' | 'calendar' | 'email' | 'repository' | 'knowledge';
export type ContextRequest = { provider: ContextProvider; resource: string };
export type ContextItem = { id: string; text: string; provenance: { locator: string; sha256: string; pointer: string }[]; evidence: unknown };
/** Trusted adapters preserve source revisions and supporting evidence. Reads must
 * not write, send, attend or act. Remote providers require host credential policy. */
export type ContextAdapter = { read(request: ContextRequest): { items: ContextItem[]; complete: boolean } | Promise<{ items: ContextItem[]; complete: boolean }> };
export const CONTEXT_PROVIDERS: readonly ContextProvider[];
export function assembleMissionContext(options: { mission: MeetingMission; requests: ContextRequest[]; adapters: Partial<Record<ContextProvider, ContextAdapter>>; authorize(request: ContextRequest & { mission: MeetingMission; permission: 'access' }): unknown | Promise<unknown> }): Promise<{ schemaVersion: 1; mission: { missionId: string; revision: number; sha256: string }; resources: (ContextRequest & { status: 'denied' | 'unavailable' | 'partial' | 'ready'; decisionId: string | null; items: ContextItem[] })[]; limitations: string[] }>;
export function createMeeteyContextAdapter(root: string, resources: Record<string, string>): ContextAdapter;
export function createExplicitContextAdapter(resources: Record<string, string>): ContextAdapter;
