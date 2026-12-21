import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SAVED_SKETCHES,
  makeUniqueFilename,
  removeUserSketch,
  sanitizeInoFilename,
  saveAsUserSketch,
  upsertUserSketch,
  type SavedSketchFile,
} from './sketchStorage';

test('sanitizeInoFilename cleans invalid characters, replaces spaces, and enforces .ino', () => {
  assert.equal(sanitizeInoFilename('robot maju mundur'), 'robot_maju_mundur.ino');
  assert.equal(sanitizeInoFilename('test:bad/name?.INO'), 'testbadname.ino');
  assert.equal(sanitizeInoFilename('   ', 'sketch_kosong.ino'), 'sketch_kosong.ino');
});

test('makeUniqueFilename appends counter when filename already exists', () => {
  const existing: SavedSketchFile[] = [
    { id: 'user-1', filename: 'uji_roda.ino', code: '// a', updatedAt: 1 },
    { id: 'user-2', filename: 'uji_roda_2.ino', code: '// b', updatedAt: 2 },
  ];
  assert.equal(makeUniqueFilename('uji_roda.ino', existing), 'uji_roda_3.ino');
  assert.equal(makeUniqueFilename('uji_roda.ino', existing, 'user-1'), 'uji_roda.ino');
});

test('upsertUserSketch creates a new file when filename changes and overwrites when filename matches', () => {
  // 1. Save first file
  const r1 = upsertUserSketch([], 'robot_saya', 'void setup(){} void loop(){}', 100, 'user-1');
  assert.equal(r1.created, true);
  assert.equal(r1.limitReached, false);
  assert.equal(r1.saved?.id, 'user-1');
  assert.equal(r1.saved?.filename, 'robot_saya.ino');
  assert.equal(r1.sketches.length, 1);

  // 2. Rename to a new filename & Save -> creates a NEW file while keeping robot_saya.ino intact
  const r2 = upsertUserSketch(r1.sketches, 'robot_v2', 'void setup(){} // v2 void loop(){}', 200, 'user-2');
  assert.equal(r2.created, true);
  assert.equal(r2.limitReached, false);
  assert.equal(r2.saved?.id, 'user-2');
  assert.equal(r2.sketches.length, 2);
  assert.ok(r2.sketches.some((s) => s.filename === 'robot_saya.ino' && s.code === 'void setup(){} void loop(){}'));
  assert.ok(r2.sketches.some((s) => s.filename === 'robot_v2.ino' && s.code.includes('v2')));

  // 3. Save again with same filename (case-insensitive) -> OVERWRITES existing file in-place
  const r3 = upsertUserSketch(r2.sketches, 'ROBOT_SAYA.ino', '// overwritten code', 300, 'user-3');
  assert.equal(r3.created, false);
  assert.equal(r3.limitReached, false);
  assert.equal(r3.saved?.id, 'user-1');
  assert.equal(r3.saved?.filename, 'robot_saya.ino');
  assert.equal(r3.sketches.length, 2);
  assert.equal(r3.sketches.find((s) => s.id === 'user-1')?.code, '// overwritten code');

  // 4. Delete robot_saya.ino leaves robot_v2.ino intact
  const afterDelete = removeUserSketch(r3.sketches, 'user-1');
  assert.equal(afterDelete.length, 1);
  assert.equal(afterDelete[0].filename, 'robot_v2.ino');
});

test('upsertUserSketch allows overwriting existing name at max slots, blocks creating new beyond limit', () => {
  let list: SavedSketchFile[] = [];
  for (let i = 1; i <= MAX_SAVED_SKETCHES; i += 1) {
    const res = upsertUserSketch(list, `sketch_${i}`, `// v${i}`, i, `id-${i}`);
    assert.equal(res.limitReached, false);
    list = res.sketches;
  }
  assert.equal(list.length, MAX_SAVED_SKETCHES);

  // Overwriting an existing filename still works at max limit
  const overwrite = upsertUserSketch(list, 'sketch_3.ino', '// updated 3', 99);
  assert.equal(overwrite.limitReached, false);
  assert.equal(overwrite.created, false);
  assert.equal(overwrite.sketches.find((s) => s.filename === 'sketch_3.ino')?.code, '// updated 3');

  // New renamed filename is blocked when limit is full
  const blockedNew = upsertUserSketch(list, 'sketch_baru.ino', '// extra', 100);
  assert.equal(blockedNew.limitReached, true);
  assert.equal(blockedNew.saved, null);

  // saveAsUserSketch also honors limit
  const blockedAs = saveAsUserSketch(list, 'sketch_1.ino', '// copy', 101);
  assert.equal(blockedAs.limitReached, true);
  assert.equal(blockedAs.saved, null);
});
