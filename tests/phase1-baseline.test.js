/*
 * Copyright 2026 John Joseph
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { writeActive, readActive, activeStatePath, writePending, readPending } from "../mcp-server/session-state.js";
import { repairWavHeader, wavDurationMs } from "../mcp-server/quality.js";
import { scanLibrary, listRecordings, getRecording, searchRecordings, deleteRecording } from "../mcp-server/library.js";
import { writeSessionTranscript } from "../mcp-server/transcript.js";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "meetey-baseline-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
function wav(declared = 0) {
  const b = Buffer.alloc(32044, 7);
  b.write("RIFF", 0); b.writeUInt32LE(36 + declared, 4); b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36);
  b.writeUInt32LE(declared, 40); return b;
}

test("stale and malformed active state clears without removing evidence", (t) => {
  const root = fixture(t), audio = join(root, "meetey-1700000000000.wav");
  writeFileSync(audio, wav());
  const pid = Number(execFileSync(process.execPath, ["-e", "process.stdout.write(String(process.pid))"]));
  writeActive(root, { pid, outputPath: audio });
  assert.equal(readActive(root), null);
  assert.equal(existsSync(activeStatePath(root)), false);
  writeFileSync(activeStatePath(root), "{");
  assert.equal(readActive(root), null);
  assert.deepEqual(readFileSync(audio), wav());
  writeActive(root, { pid: process.pid, outputPath: audio });
  assert.equal(readActive(root).pid, process.pid);
});

test("interrupted zero header repairs sizes and preserves samples; nonzero stale sizes stay unchanged", (t) => {
  const path = join(fixture(t), "interrupted.wav"), before = wav();
  writeFileSync(path, before);
  assert.equal(wavDurationMs(path), null);
  assert.deepEqual(repairWavHeader(path), { repaired: true, dataBytes: 32000 });
  const after = readFileSync(path);
  for (let i = 0; i < before.length; i++) {
    if (![4, 5, 6, 7, 40, 41, 42, 43].includes(i)) assert.equal(after[i], before[i]);
  }
  assert.equal(wavDurationMs(path), 1000);
  assert.deepEqual(repairWavHeader(path), { repaired: false });
  const stale = wav(16000); writeFileSync(path, stale);
  assert.deepEqual(repairWavHeader(path), { repaired: false });
  assert.equal(wavDurationMs(path), 500);
  assert.deepEqual(readFileSync(path), stale);
  writeFileSync(path, "RIFF");
  assert.equal(repairWavHeader(path).repaired, false);
});

test("watcher restart reloads handled identities; back-to-back titles remain distinct", (t) => {
  const root = fixture(t);
  mkdirSync(join(root, "state"));
  const first = "com.google.Chrome:7:Meet - First call";
  writeFileSync(join(root, "state/watch-handled.json"), JSON.stringify([first]));
  const url = new URL("../daemon/watch.js", import.meta.url).href;
  const script = `const {loadHandled,keyFor,parseDialogChoice} = await import(${JSON.stringify(url)});
    const assert = (await import('node:assert/strict')).default;
    const handled = loadHandled();
    assert(handled.has(keyFor({bundleID:'com.google.Chrome',windowID:7,title:'Meet - First call 🔊'})));
    assert(!handled.has(keyFor({bundleID:'com.google.Chrome',windowID:7,title:'Meet - Second call'})));
    assert.equal(parseDialogChoice('button returned:Audio only, gave up:true'), null);
    console.log('ok');`;
  for (let restart = 0; restart < 2; restart++) {
    const output = execFileSync(process.execPath, ["--input-type=module", "-e", script], {
      env: { ...process.env, MEETEY_HOME: root }, timeout: 10000,
    });
    assert.equal(output.toString(), "ok\n");
  }
  assert.deepEqual(JSON.parse(readFileSync(join(root, "state/watch-handled.json"))), [first]);
});

test("pending keeps newest meeting while library retains both across process restart", (t) => {
  const root = fixture(t);
  for (const id of ["meetey-1700000000000", "meetey-1700000060000"]) {
    const outputPath = join(root, `${id}.wav`);
    writeFileSync(outputPath, wav(32000));
    writePending(root, { sessionId: id, outputPath });
  }
  assert.equal(readPending(root).sessionId, "meetey-1700000060000");
  const url = new URL("../mcp-server/session-state.js", import.meta.url).href;
  const output = execFileSync(process.execPath, ["--input-type=module", "-e",
    `import {readPending} from ${JSON.stringify(url)}; console.log(JSON.stringify(readPending(${JSON.stringify(root)})));`]);
  assert.equal(JSON.parse(output).sessionId, "meetey-1700000060000");
  assert.deepEqual(listRecordings(root, { hasNotes: false }).recordings.map(r => r.sessionId),
    ["meetey-1700000060000", "meetey-1700000000000"]);
});

test("library joins modern and legacy notes, orphan transcript, frames, filters and deletion", (t) => {
  const root = fixture(t), id = "meetey-1700000000000";
  writeFileSync(join(root, `${id}.wav`), wav(32000));
  writeFileSync(join(root, "roadmap.md"), `---\nsession: ${id}\nquality: good\n---\n## Roadmap\n**[00:12]** Ship API\n`);
  writeFileSync(join(root, "roadmap-transcript.md"), "**[00:12]** Ship API\n");
  writeFileSync(join(root, "lost-transcript.md"), "**[01:02]** Orphan API\n");
  writeFileSync(join(root, "meetey-1700000060000.md"), "## Legacy\n");
  mkdirSync(join(root, `${id}-frames`));
  writeFileSync(join(root, `${id}-frames/index.json`), JSON.stringify({ frames: [{ file: "frame.jpg", offsetMs: 12000 }], truncated: true }));
  assert.equal(scanLibrary(root).length, 3);
  const record = getRecording(root, { sessionId: id });
  assert.equal(record.title, "Roadmap"); assert.equal(record.keyframeCount, 1);
  assert.equal(record.truncated, true); assert.equal(record.quality, "good");
  assert.equal(listRecordings(root, { hasVideo: true, quality: "good", since: "2023-11-14", until: "2023-11-14", limit: 1 }).count, 1);
  assert.equal(getRecording(root, { date: "2023-11-14" }).candidates.length, 2);
  assert.equal(searchRecordings(root, "api").matchCount, 3);
  const orphan = searchRecordings(root, "orphan").matches[0];
  assert.equal(orphan.sessionId, "orphan:lost-transcript.md"); assert.equal(orphan.offset, "01:02");
  assert.equal(searchRecordings(root, "api", { scope: "transcripts", limit: 1 }).truncated, true);
  assert.equal(deleteRecording(root, { sessionId: id }).dryRun, true);
  assert.equal(existsSync(record.files.audio.path), true);
  const deleted = deleteRecording(root, { sessionId: id, confirm: true, keepNotes: true });
  assert.equal(deleted.failed.length, 0); assert.equal(existsSync(record.files.audio.path), false);
  assert.equal(existsSync(record.files.notes.path), true); assert.equal(existsSync(record.files.transcript.path), true);
});

test("transcript derivation accepts both whisper schemas without rewriting raw JSON", (t) => {
  const root = fixture(t), jsonPath = join(root, "audio.wav.json");
  for (const raw of [{ transcription: [{ text: " Ship API ", offsets: { from: 12000, to: 14000 } }] },
    { segments: [{ sentence: " Ship API ", offsets: { from: 12000, to: 14000 } }] }]) {
    const original = JSON.stringify(raw); writeFileSync(jsonPath, original);
    const result = writeSessionTranscript({ recordingsDir: root, sessionId: "meetey-1700000000000", jsonPath });
    assert.equal(result.written, true);
    assert.equal(readFileSync(result.path, "utf8"), "---\nsession: meetey-1700000000000\n---\n\n**[00:12]** Ship API\n");
    assert.equal(readFileSync(jsonPath, "utf8"), original);
  }
  writeFileSync(jsonPath, "{");
  assert.equal(writeSessionTranscript({ recordingsDir: root, sessionId: "bad", jsonPath }).written, false);
});

