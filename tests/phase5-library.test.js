/* Copyright 2026 John Joseph. Licensed under Apache-2.0.
 * http://www.apache.org/licenses/LICENSE-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync, existsSync, symlinkSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createManifest, atomicWriteManifest, manifestPath } from '../mcp-server/meeting-manifest.js';
import { scanLibrary, listRecordings, getRecording, searchRecordings, deleteRecording } from '../mcp-server/library.js';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'manifest-library-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'recordings');
  const id = 'meetey-1700000000000';
  const manifest = createManifest({ sessionId: id, outputPath: join(dir, id + '.wav'), startedBy: 'mcp', bundleID: 'test.app' });
  const write = (name, text) => writeFileSync(join(dir, name), text);
  const publish = () => atomicWriteManifest(manifestPath(dir, id), manifest);
  return { root, dir, id, manifest, write, publish };
}

test('manifest paths select notes, transcript and frames before legacy joins; relocation is portable', t => {
  const f = fixture(t);
  f.write('capture.wav', 'raw');
  f.write('chosen.txt', '---\nsession: meetey-999\nrecorded: 2000-01-01\nquality: good\nduration: 3 min\nmodel: local\n---\n## Chosen\n[00:12] API decision');
  f.write('words.md', '[00:12] API transcript');
  f.write('legacy.md', `---\nsession: ${f.id}\nquality: poor\n---\n## Wrong title`);
  mkdirSync(join(f.dir, 'screens'));
  f.write('screens/index.json', JSON.stringify({ frames: [{ file: 'one.jpg' }], truncated: true }));
  f.manifest.artifacts = [{ kind: 'audio', path: 'capture.wav' }, { kind: 'frames', path: 'screens' }];
  f.manifest.derivedObjects = [{ kind: 'notes', path: 'chosen.txt', inputs: [] }, { kind: 'transcript', path: 'words.md', inputs: [] }];
  f.publish();
  const before = readFileSync(manifestPath(f.dir, f.id));
  let r = getRecording(f.dir, { sessionId: f.id });
  assert.equal(scanLibrary(f.dir).length, 1);
  assert.equal(r.title, 'Chosen');
  assert.equal(r.quality, 'good');
  assert.equal(r.durationLabel, '3 min');
  assert.equal(r.recordedAt, f.manifest.timestamps.startedAt);
  assert.equal(r.dateBasis, 'manifest');
  assert.equal(r.keyframeCount, 1);
  assert.equal(r.hasVideo, true);
  assert.equal(r.truncated, true);
  assert.match(r.notes, /API decision/);
  assert.equal(listRecordings(f.dir, { quality: 'good', hasVideo: true, hasNotes: true }).count, 1);
  assert.equal(searchRecordings(f.dir, 'API').matchCount, 2);
  assert.equal(searchRecordings(f.dir, 'API', { scope: 'transcripts' }).matches[0].offset, '00:12');
  const moved = join(f.root, 'moved');
  renameSync(f.dir, moved);
  r = getRecording(moved, { sessionId: f.id });
  assert.equal(r.files.audio.path, join(moved, 'capture.wav'));
  assert.deepEqual(readFileSync(manifestPath(moved, f.id)), before);
});

test('manifest transcript is not duplicated as an orphan; genuine orphans remain searchable', t => {
  const f = fixture(t);
  f.write('named-transcript.md', '[01:02] target');
  f.write('orphan-transcript.md', '[03:04] target');
  f.manifest.derivedObjects = [{ kind: 'transcript', path: 'named-transcript.md', inputs: [] }];
  f.publish();
  assert.equal(scanLibrary(f.dir).length, 2);
  const result = searchRecordings(f.dir, 'target');
  assert.equal(result.matchCount, 2);
  assert.deepEqual(new Set(result.matches.map(m => m.sessionId)), new Set([f.id, 'orphan:orphan-transcript.md']));
});

test('missing, stale, partial, unknown and mismatched manifests preserve legacy discovery without writes', t => {
  const f = fixture(t);
  f.write(f.id + '.wav', 'raw');
  f.write(f.id + '.md', '---\nrecorded: 2023-11-15\n---\n## Legacy');
  f.write(f.id + '-transcript.md', '[00:01] searchable');
  f.manifest.artifacts = [{ kind: 'audio', path: 'missing.wav' }];
  f.manifest.derivedObjects = [{ kind: 'notes', path: 'missing.md', inputs: [] }];
  f.publish();
  assert.ok(getRecording(f.dir, { sessionId: f.id }).files.audio);
  assert.equal(getRecording(f.dir, { sessionId: f.id }).title, 'Legacy');
  const path = manifestPath(f.dir, f.id);
  for (const text of ['{', JSON.stringify({ ...f.manifest, schemaVersion: 99 }), JSON.stringify({ ...f.manifest, meetingId: 'meetey-2' })]) {
    writeFileSync(path, text);
    const r = getRecording(f.dir, { sessionId: f.id });
    assert.ok(r.manifestError);
    assert.equal(r.date, '2023-11-15');
    assert.equal(searchRecordings(f.dir, 'searchable').matchCount, 1);
    assert.equal(readFileSync(path, 'utf8'), text);
  }
  rmSync(path);
  f.write(f.id + '.meeting.json.abandoned.tmp', '{');
  assert.equal(scanLibrary(f.dir).length, 1);
  assert.equal(getRecording(f.dir, { sessionId: f.id }).manifest, undefined);
  assert.equal(readFileSync(join(f.dir, f.id + '.wav'), 'utf8'), 'raw');
});

test('deletion preview and confirmation preserve keepNotes and manifest provenance', t => {
  const f = fixture(t);
  f.write(f.id + '.wav', 'raw');
  f.write('named.md', '## Notes');
  f.write('named-transcript.md', 'transcript');
  f.manifest.derivedObjects = [{ kind: 'notes', path: 'named.md', inputs: [] }, { kind: 'transcript', path: 'named-transcript.md', inputs: [] }];
  f.publish();
  const original = readFileSync(manifestPath(f.dir, f.id));
  const preview = deleteRecording(f.dir, { sessionId: f.id });
  assert.equal(preview.dryRun, true);
  assert.equal(preview.wouldDelete.length, 4);
  assert.ok(existsSync(join(f.dir, f.id + '.wav')));
  const result = deleteRecording(f.dir, { sessionId: f.id, confirm: true, keepNotes: true });
  assert.equal(result.failed.length, 0);
  assert.equal(existsSync(join(f.dir, f.id + '.wav')), false);
  assert.deepEqual(readFileSync(manifestPath(f.dir, f.id)), original);
  assert.equal(getRecording(f.dir, { sessionId: f.id }).hasNotes, true);
  assert.equal(searchRecordings(f.dir, 'transcript').matchCount, 1);
  const rest = deleteRecording(f.dir, { sessionId: f.id, confirm: true });
  assert.equal(rest.failed.length, 0);
  assert.equal(scanLibrary(f.dir).length, 0);
});

test('unsafe reference types and symlinks cannot expose or remove outside evidence', t => {
  const f = fixture(t);
  const outside = join(f.root, 'outside.md');
  writeFileSync(outside, 'secret');
  symlinkSync(outside, join(f.dir, 'linked.md'));
  mkdirSync(join(f.dir, 'wrong-type.md'));
  f.manifest.derivedObjects = [{ kind: 'notes', path: 'linked.md', inputs: [] }, { kind: 'transcript', path: 'wrong-type.md', inputs: [] }];
  f.publish();
  const r = getRecording(f.dir, { sessionId: f.id });
  assert.equal(r.files.notes, null);
  assert.equal(r.files.transcript, null);
  assert.equal(searchRecordings(f.dir, 'secret').matchCount, 0);
  deleteRecording(f.dir, { sessionId: f.id, confirm: true });
  assert.equal(readFileSync(outside, 'utf8'), 'secret');
});

test('conflicting manifest ownership blocks deletion for both meetings', t => {
  const f = fixture(t);
  f.write('shared.wav', 'raw');
  f.manifest.artifacts = [{ kind: 'audio', path: 'shared.wav' }];
  f.publish();
  const second = structuredClone(f.manifest);
  second.meetingId = 'meetey-1700000000001';
  atomicWriteManifest(manifestPath(f.dir, second.meetingId), second);
  for (const id of [f.id, second.meetingId]) {
    assert.ok(getRecording(f.dir, { sessionId: id }).manifestError);
    assert.match(deleteRecording(f.dir, { sessionId: id, confirm: true }).error, /blocked/);
  }
  assert.equal(readFileSync(join(f.dir, 'shared.wav'), 'utf8'), 'raw');
});
