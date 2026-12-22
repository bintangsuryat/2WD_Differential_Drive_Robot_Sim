import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileArduinoSketch,
  computeL298NFromArduinoPins,
  createArduinoRuntime,
  stepArduinoRuntime,
} from './arduinoEngine';
import {
  ARDUINO_PINOUT,
  ARDUINO_SKETCH_PRESETS,
  DEFAULT_ARDUINO_PINOUT,
  getPresetWithPinout,
  validatePinoutConfig,
} from './arduinoSketches';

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

test('compileArduinoSketch catches misspelled functions like pinMod() at compile time with suggestion', () => {
  const code = `#define ENA 5
#define IN1 7
#define IN2 8
#define ENB 6
#define IN3 9
#define IN4 10

void setup() {
  pinMod();
}

void loop() {
}
`;
  const r = compileArduinoSketch(code, 'sketch_kosong.ino');
  assert.equal(r.ok, false);
  assert.equal(r.diagnostics[0].line, 9);
  assert.match(r.diagnostics[0].message, /'pinMod' was not declared/);
  assert.match(r.diagnostics[0].message, /did you mean 'pinMode'\?/);
  assert.ok(r.compileLog.some((l) => l.startsWith('sketch_kosong.ino:9: error:')));
});

test('compileArduinoSketch catches wrong arg counts, case typos, undeclared vars, and Serial typos', () => {
  const code = `
#define ENA 5
void setup() {
  pinMode(ENA);
  digitalWrit(ENA, HIG);
  Serial.printl("hi");
  serial.begin(9600);
  break;
}
void loop() {
  int x = delay(100);
}
`;
  const r = compileArduinoSketch(code, 'uji.ino');
  assert.equal(r.ok, false);
  const msgs = r.diagnostics.map((d) => `L${d.line}: ${d.message}`).join('\n');
  assert.match(msgs, /L4: too few arguments to function 'pinMode\(\)'/);
  assert.match(msgs, /L5: 'HIG' was not declared.*did you mean 'HIGH'/);
  assert.match(msgs, /L5: 'digitalWrit' was not declared.*did you mean 'digitalWrite'/);
  assert.match(msgs, /L6: 'class HardwareSerial' has no member named 'printl'.*did you mean 'print(?:ln)?'/);
  assert.match(msgs, /L7: 'serial' was not declared.*did you mean 'Serial'/);
  assert.match(msgs, /L8: break statement not within loop/);
  assert.equal(r.diagnostics.filter((d) => d.line === 11).length, 1);
  assert.match(msgs, /L11: void value not ignored/);
});

test('compileArduinoSketch reports missing semicolon on exact offending line', () => {
  const code = `#define ENA 5
void setup() {
  pinMode(ENA, OUTPUT)
}
void loop() {}
`;
  const r = compileArduinoSketch(code, 'semi.ino');
  assert.equal(r.ok, false);
  assert.equal(r.diagnostics[0].line, 3);
  assert.match(r.diagnostics[0].message, /expected ';'/);
});

test('compileArduinoSketch catches invalid preprocessor directives and warns on non-PWM analogWrite', () => {
  const badDir = `#defne ENA 5
void setup() {}
void loop() {}
`;
  const r1 = compileArduinoSketch(badDir, 'dir.ino');
  assert.equal(r1.ok, false);
  assert.equal(r1.diagnostics[0].line, 1);
  assert.match(r1.diagnostics[0].message, /invalid preprocessing directive #defne/);

  const nonPwm = `
void setup() {
  pinMode(7, OUTPUT);
}
void loop() {
  analogWrite(7, 180);
}
`;
  const r2 = compileArduinoSketch(nonPwm, 'pwm.ino');
  assert.equal(r2.ok, true);
  assert.ok(r2.warnings && r2.warnings.length > 0);
  assert.match(r2.warnings[0].message, /does not support hardware PWM/);
});

test('compileArduinoSketch accepts all bundled presets with zero errors and zero warnings', () => {
  for (const preset of ARDUINO_SKETCH_PRESETS) {
    const r = compileArduinoSketch(preset.code, preset.filename);
    assert.equal(r.ok, true, `${preset.filename} failed: ${r.compileLog.join('\n')}`);
    assert.equal(r.warnings?.length ?? 0, 0, `${preset.filename} had warnings: ${JSON.stringify(r.warnings)}`);
  }
});

test('validatePinoutConfig passes default, catches duplicate pin conflicts, and warns on non-PWM ENA', () => {
  const defRes = validatePinoutConfig(DEFAULT_ARDUINO_PINOUT);
  assert.equal(defRes.valid, true);
  assert.equal(defRes.errors.length, 0);
  assert.equal(defRes.warnings.length, 0);

  const dupRes = validatePinoutConfig({ ...DEFAULT_ARDUINO_PINOUT, IN1: DEFAULT_ARDUINO_PINOUT.ENA });
  assert.equal(dupRes.valid, false);
  assert.ok(dupRes.duplicateKeys.has('ENA') && dupRes.duplicateKeys.has('IN1'));
  assert.match(dupRes.errors[0], /Bentrok pin D5/);

  const nonPwmRes = validatePinoutConfig({ ...DEFAULT_ARDUINO_PINOUT, ENA: 7, IN1: 5 });
  assert.equal(nonPwmRes.valid, true);
  assert.ok(nonPwmRes.warnings.some((w) => w.includes('ENA di D7')));
});

test('custom pinout rewrites all sketch presets cleanly and drives motors & pulseIn on custom pins', () => {
  const customPinout = {
    ...DEFAULT_ARDUINO_PINOUT,
    ENA: 3,       // D3 ~PWM (swapped with ECHO_LEFT)
    ECHO_LEFT: 5, // D5 ~PWM
    ENB: 11,      // D11 ~PWM (swapped with ECHO_FRONT)
    ECHO_FRONT: 6,
    LED_BUILTIN: 15, // A1
  };
  assert.equal(validatePinoutConfig(customPinout).valid, true);

  for (const preset of ARDUINO_SKETCH_PRESETS) {
    const updated = getPresetWithPinout(preset, customPinout);
    assert.match(updated.code, /#define ENA 3\b/);
    assert.match(updated.code, /#define ENB 11\b/);
    const compiled = compileArduinoSketch(updated.code, updated.filename);
    assert.equal(compiled.ok, true, `${updated.filename} failed after custom pinout: ${compiled.compileLog.join('\n')}`);
  }

  // Verify HC-SR04 Avoid sketch header comment & LED/ECHO macros updated
  const hcsr = getPresetWithPinout(
    ARDUINO_SKETCH_PRESETS.find((p) => p.id === 'hcsr04_avoid')!,
    customPinout,
  );
  assert.match(hcsr.code, /\/\/ Wiring: Left\(D2\/D5\), Front\(D4\/D6\), Right\(D12\/A0\)/);
  assert.match(hcsr.code, /#define ECHO_L 5\b/);
  assert.match(hcsr.code, /#define ECHO_F 6\b/);

  // Verify PWM Ramp header comment updated
  const ramp = getPresetWithPinout(
    ARDUINO_SKETCH_PRESETS.find((p) => p.id === 'pwm_ramp')!,
    customPinout,
  );
  assert.match(ramp.code, /PWM Speed Ramp Test \(ENA=D3, ENB=D11\)/);
  assert.match(ramp.code, /#define LED A1\b/);

  // Verify runtime drives L298N & HC-SR04 on custom pins
  const rt = createArduinoRuntime(compileArduinoSketch(hcsr.code, hcsr.filename), customPinout);
  stepArduinoRuntime(rt, 50, { leftCm: 95, frontCm: 18, rightCm: 35 });
  const l298 = computeL298NFromArduinoPins(rt.pins, customPinout);
  assert.equal(l298.leftSignedPwm, -140);
  assert.equal(l298.rightSignedPwm, 140);
  assert.equal(computeL298NFromArduinoPins(rt.pins, DEFAULT_ARDUINO_PINOUT).leftSignedPwm, 0);
});

