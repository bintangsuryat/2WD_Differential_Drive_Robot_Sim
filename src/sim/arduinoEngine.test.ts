import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileArduinoSketch,
  computeL298NFromArduinoPins,
  createArduinoRuntime,
  stepArduinoRuntime,
} from './arduinoEngine';
import { ARDUINO_PINOUT, ARDUINO_SKETCH_PRESETS } from './arduinoSketches';

const openSensors = { leftCm: 100, frontCm: 120, rightCm: 100 };

test('compileArduinoSketch accepts all bundled Arduino Nano sketch presets', () => {
  for (const preset of ARDUINO_SKETCH_PRESETS) {
    const compiled = compileArduinoSketch(preset.code);
    assert.equal(compiled.ok, true, `Preset "${preset.name}" failed: ${compiled.compileLog.join('\n')}`);
    assert.ok(compiled.flashBytes > 0 && compiled.flashBytes < 30720);
    assert.ok(compiled.sramBytes > 0 && compiled.sramBytes < 2048);
  }
});

test('compileArduinoSketch reports syntax error line numbers for missing semicolon or setup/loop', () => {
  const missingSemi = `
void setup() {
  pinMode(5, OUTPUT)
}
void loop() {}
`;
  const r1 = compileArduinoSketch(missingSemi);
  assert.equal(r1.ok, false);
  assert.ok(r1.diagnostics[0].line >= 3);

  const missingLoop = `void setup() { pinMode(5, OUTPUT); }`;
  const r2 = compileArduinoSketch(missingLoop);
  assert.equal(r2.ok, false);
  assert.match(r2.diagnostics[0].message, /loop/i);
});

test('Trial CW & CCW sketch drives Forward, Stop, Reverse, Left-only, and Right-only via real pins', () => {
  const preset = ARDUINO_SKETCH_PRESETS.find((p) => p.id === 'cw_ccw_trial')!;
  const compiled = compileArduinoSketch(preset.code);
  assert.equal(compiled.ok, true);
  const rt = createArduinoRuntime(compiled);

  // During initial setup delay(500), motors should be stopped
  stepArduinoRuntime(rt, 100, openSensors);
  let l298 = computeL298NFromArduinoPins(rt.pins);
  assert.equal(l298.leftSignedPwm, 0);
  assert.equal(l298.rightSignedPwm, 0);

  // After 600ms -> inside [1] MAJU (PWM 170)
  stepArduinoRuntime(rt, 500, openSensors);
  l298 = computeL298NFromArduinoPins(rt.pins);
  assert.equal(l298.in1, true);
  assert.equal(l298.in2, false);
  assert.equal(l298.leftSignedPwm, 170);
  assert.equal(l298.rightSignedPwm, 170);
  assert.equal(rt.pins.digital[ARDUINO_PINOUT.LED_BUILTIN], 1);

  // Advance 2100ms -> [2] STOP
  stepArduinoRuntime(rt, 2100, openSensors);
  l298 = computeL298NFromArduinoPins(rt.pins);
  assert.equal(l298.leftSignedPwm, 0);
  assert.equal(l298.rightSignedPwm, 0);

  // Advance 900ms -> [3] MUNDUR (IN1=LOW, IN2=HIGH, -160)
  stepArduinoRuntime(rt, 900, openSensors);
  l298 = computeL298NFromArduinoPins(rt.pins);
  assert.equal(l298.in1, false);
  assert.equal(l298.in2, true);
  assert.equal(l298.leftSignedPwm, -160);
  assert.equal(l298.rightSignedPwm, -160);
  assert.ok(rt.serialLog.some((e) => e.text.includes('MUNDUR')));
});

test('HC-SR04 pulseIn reads live obstacle distances and triggers turn in Arduino sketch', () => {
  const preset = ARDUINO_SKETCH_PRESETS.find((p) => p.id === 'hcsr04_avoid')!;
  const compiled = compileArduinoSketch(preset.code);
  const rt = createArduinoRuntime(compiled);

  // Obstacle straight ahead (<30cm), left clearer than right -> should pivot LEFT (-140, +140)
  stepArduinoRuntime(rt, 50, { leftCm: 95, frontCm: 18, rightCm: 35 });
  const l298 = computeL298NFromArduinoPins(rt.pins);
  assert.equal(l298.leftSignedPwm, -140);
  assert.equal(l298.rightSignedPwm, 140);
});

test('digitalWrite(ENA, HIGH) runs full 255 PWM and IN1=IN2 brakes safely', () => {
  const code = `
void setup() {
  pinMode(5, OUTPUT);
  pinMode(7, OUTPUT);
  pinMode(8, OUTPUT);
}
void loop() {
  digitalWrite(5, HIGH);
  digitalWrite(7, HIGH);
  digitalWrite(8, LOW);
  delay(200);
  digitalWrite(8, HIGH); // Both HIGH -> Brake!
  delay(200);
}
`;
  const rt = createArduinoRuntime(compileArduinoSketch(code));
  stepArduinoRuntime(rt, 20, openSensors);
  assert.equal(computeL298NFromArduinoPins(rt.pins).leftSignedPwm, 255);

  stepArduinoRuntime(rt, 220, openSensors);
  assert.equal(computeL298NFromArduinoPins(rt.pins).leftSignedPwm, 0);
});

test('infinite loop without delay yields safely without hanging execution', () => {
  const code = `
void setup() { pinMode(13, OUTPUT); }
void loop() {
  while (true) {
    digitalWrite(13, HIGH);
  }
}
`;
  const rt = createArduinoRuntime(compileArduinoSketch(code));
  stepArduinoRuntime(rt, 16, openSensors);
  assert.equal(rt.phase, 'loop');
  assert.equal(rt.pins.digital[13], 1);
});

test('blank L298N starter preset compiles cleanly, defines motor pins only, and runs safely', () => {
  const preset = ARDUINO_SKETCH_PRESETS.find((p) => p.id === 'blank_l298n')!;
  assert.ok(preset);
  assert.equal(preset.filename, 'sketch_kosong.ino');
  const compiled = compileArduinoSketch(preset.code);
  assert.equal(compiled.ok, true);
  assert.deepEqual(Object.keys(compiled.defines).sort(), ['ENA', 'ENB', 'IN1', 'IN2', 'IN3', 'IN4']);
  const rt = createArduinoRuntime(compiled);
  stepArduinoRuntime(rt, 50, openSensors);
  const l298 = computeL298NFromArduinoPins(rt.pins);
  assert.equal(l298.leftSignedPwm, 0);
  assert.equal(l298.rightSignedPwm, 0);
  assert.equal(rt.runtimeError, null);
});
