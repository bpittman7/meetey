/* Copyright 2026 John Joseph. Licensed under the Apache License, Version 2.0. */
const MEETING_PATTERNS = [
  // `^meet\b` rather than requiring a dash: an instant meeting can be titled just
  // "Meet". \b keeps "Meeting notes" out, since there is no boundary inside
  // "meeting".
  { bundleID: "com.google.Chrome", test: (t) => /google meet|meet\.google\.com|^meet\b|zoom\.us\/(j|wc)\/|teams\.microsoft\.com|whereby|meet\.jit\.si/i.test(t) },
  { bundleID: "us.zoom.xos", test: (t) => /zoom (meeting|webinar)/i.test(t) },
  { bundleID: "com.microsoft.teams", test: (t) => /meeting|\bcall\b/i.test(t) },
];

export function findMeeting(windows) {
  for (const window of windows) {
    if (!window.isOnScreen) continue;
    const pattern = MEETING_PATTERNS.find((p) => p.bundleID === window.bundleID);
    if (pattern?.test(window.title ?? "")) return window;
  }
  return null;
}

/**
 * Chrome decorates titles with transient markers — the 🔊 that appears while a tab
 * plays audio comes and goes mid-call. Stripping them keeps a meeting's identity
 * stable for as long as it runs.
 */
export function normalizeTitle(title) {
  return (title ?? "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Identity of a meeting, not of a window.
 *
 * Keyed on the window *and* its title. Window alone survives a title flickering
 * mid-call, but it also means a second meeting started in the same Chrome window
 * is treated as already handled and never offered — which is exactly what
 * happened to an instant Meet started after an earlier call. Title alone flickers.
 * Both together are stable within a meeting and distinct across meetings.
 */
export const keyFor = (window) =>
  `${window.bundleID}:${window.windowID}:${normalizeTitle(window.title)}`;

