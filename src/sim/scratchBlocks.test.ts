import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileArduinoSketch,
  computeL298NFromArduinoPins,
  createArduinoRuntime,
  stepArduinoRuntime,
} from './arduinoEngine';
import { DEFAULT_ARDUINO_PINOUT } from './arduinoSketches';
import {
  SCRATCH_PRESETS,
  createBlock,
  generateArduinoFromBlocks,
  insertBlockAt,
  moveBlockById,
  moveBlockToContainer,
  removeBlockById,
  updateBlockParams,
  type ScratchWorkspace,
} from './scratchBlocks';

test('all bundled Scratch block presets compile cleanly with 0 errors and 0 warnings', () => {
  for (const preset of SCRATCH_PRESETS) {
    const code = generateArduinoFromBlocks(preset.workspace, DEFAULT_ARDUINO_PINOUT);
    const compiled = compileArduinoSketch(code, `${preset.id}.ino`);
    assert.equal(compiled.ok, true, `${preset.name} failed: ${compiled.compileLog.join('\n')}`);
    assert.equal(compiled.warnings?.length ?? 0, 0, `${preset.name} warnings: ${JSON.stringify(compiled.warnings)}`);
  }
});

test('generated Scratch block code obeys custom Arduino Nano pinout and drives motors/sensors', () => {
  const customPinout = {
    ...DEFAULT_ARDUINO_PINOUT,
    ENA: 3,
    ECHO_LEFT: 5,
    ENB: 11,
    ECHO_FRONT: 6,
  };
  const avoidPreset = SCRATCH_PRESETS.find((p) => p.id === 'scratch_avoid')!;
  const code = generateArduinoFromBlocks(avoidPreset.workspace, customPinout);

  assert.match(code, /#define ENA 3\b/);
  assert.match(code, /#define ENB 11\b/);
  assert.match(code, /#define ECHO_F 6\b/);

  const compiled = compileArduinoSketch(code, 'scratch_avoid.ino');
  assert.equal(compiled.ok, true);

  const rt = createArduinoRuntime(compiled, customPinout);
  stepArduinoRuntime(rt, 60, { leftCm: 90, frontCm: 15, rightCm: 80 });
  const l298 = computeL298NFromArduinoPins(rt.pins, customPinout);
  // Front obstacle < 30cm -> turns left (-145, +145)
  assert.equal(l298.leftSignedPwm, -145);
  assert.equal(l298.rightSignedPwm, 145);
});

test('Scratch workspace insert, update, move up/down, reparenting, and self-drop guard work cleanly', () => {
  let ws: ScratchWorkspace = { setupBlocks: [], loopBlocks: [] };
  const b1 = createBlock('move_robot', { action: 'forward', pwm: 180 });
  const b2 = createBlock('delay_ms', { ms: 500 });
  const rep = createBlock('repeat_times', { count: 3 });

  ws = insertBlockAt(ws, { kind: 'root', branch: 'loop' }, b1);
  ws = insertBlockAt(ws, { kind: 'root', branch: 'loop' }, b2);
  ws = insertBlockAt(ws, { kind: 'root', branch: 'loop' }, rep);
  assert.equal(ws.loopBlocks.length, 3);

  // Move delay up to index 0
  ws = moveBlockById(ws, b2.id, 'up');
  assert.equal(ws.loopBlocks[0].id, b2.id);

  // Reparent b1 inside repeat_times block
  ws = moveBlockToContainer(ws, b1.id, { kind: 'nested', parentId: rep.id, branch: 'then' });
  assert.equal(ws.loopBlocks.length, 2);
  assert.equal(ws.loopBlocks[1].children?.length, 1);
  assert.equal(ws.loopBlocks[1].children?.[0].id, b1.id);

  // Guard: dropping repeat_times inside itself must be a no-op
  const unchanged = moveBlockToContainer(ws, rep.id, { kind: 'nested', parentId: rep.id, branch: 'then' });
  assert.equal(unchanged.loopBlocks.length, 2);

  // Update parameter
  ws = updateBlockParams(ws, b1.id, { pwm: 210 });
  assert.equal(ws.loopBlocks[1].children?.[0].pwm, 210);

  // Remove nested block
  ws = removeBlockById(ws, b1.id);
  assert.equal(ws.loopBlocks[1].children?.length, 0);

  const generated = generateArduinoFromBlocks(ws, DEFAULT_ARDUINO_PINOUT);
  const compiled = compileArduinoSketch(generated, 'block_edit.ino');
  assert.equal(compiled.ok, true);
});
