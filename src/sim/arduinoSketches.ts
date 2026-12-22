/**
 * Realistic Arduino Nano (ATmega328P) pinout mapping for BeanBot 3D
 * Matches physical Dupont jumper wires modeled in src/three/buildRobotModel.ts
 */
export interface ArduinoPinoutConfig {
  // L298N Dual H-Bridge Motor Driver
  ENA: number;
  IN1: number;
  IN2: number;
  ENB: number;
  IN3: number;
  IN4: number;

  // 3x HC-SR04 Ultrasonic Sensors
  TRIG_LEFT: number;
  ECHO_LEFT: number;
  TRIG_FRONT: number;
  ECHO_FRONT: number;
  TRIG_RIGHT: number;
  ECHO_RIGHT: number;

  // Built-in Board LED
  LED_BUILTIN: number;
}

export const DEFAULT_ARDUINO_PINOUT: ArduinoPinoutConfig = {
  // L298N Dual H-Bridge Motor Driver
  ENA: 5,  // D5 (Timer0 PWM ~) -> Left Motor Speed
  IN1: 7,  // D7                -> Left Motor Dir A (HIGH = Maju/FWD)
  IN2: 8,  // D8                -> Left Motor Dir B (HIGH = Mundur/REV)
  IN3: 9,  // D9 (Timer1 PWM ~) -> Right Motor Dir A (HIGH = Maju/FWD)
  IN4: 10, // D10 (Timer1 PWM ~)-> Right Motor Dir B (HIGH = Mundur/REV)
  ENB: 6,  // D6 (Timer0 PWM ~) -> Right Motor Speed

  // 3x HC-SR04 Ultrasonic Sensors
  TRIG_LEFT: 2,   // D2
  ECHO_LEFT: 3,   // D3 (PWM ~)
  TRIG_FRONT: 4,  // D4
  ECHO_FRONT: 11, // D11 (PWM ~)
  TRIG_RIGHT: 12, // D12
  ECHO_RIGHT: 14, // A0 (Digital 14)

  // Built-in Board LED
  LED_BUILTIN: 13, // D13
};

export const ARDUINO_PINOUT = DEFAULT_ARDUINO_PINOUT;

export const ARDUINO_PWM_PINS = new Set<number>([3, 5, 6, 9, 10, 11]);

export const ARDUINO_PINOUT_KEYS: ReadonlyArray<keyof ArduinoPinoutConfig> = [
  'ENA',
  'IN1',
  'IN2',
  'ENB',
  'IN3',
  'IN4',
  'LED_BUILTIN',
  'TRIG_LEFT',
  'ECHO_LEFT',
  'TRIG_FRONT',
  'ECHO_FRONT',
  'TRIG_RIGHT',
  'ECHO_RIGHT',
];

export const PINOUT_LABELS: Record<keyof ArduinoPinoutConfig, string> = {
  ENA: 'L298N ENA',
  IN1: 'L298N IN1',
  IN2: 'L298N IN2',
  ENB: 'L298N ENB',
  IN3: 'L298N IN3',
  IN4: 'L298N IN4',
  LED_BUILTIN: 'Board LED',
  TRIG_LEFT: 'Left Trig',
  ECHO_LEFT: 'Left Echo',
  TRIG_FRONT: 'Front Trig',
  ECHO_FRONT: 'Front Echo',
  TRIG_RIGHT: 'Right Trig',
  ECHO_RIGHT: 'Right Echo',
};

export interface NanoPinOption {
  value: number;
  shortLabel: string;
  label: string;
  isPwm: boolean;
}

/** Valid general-purpose GPIO pins on Arduino Nano (excludes D0/D1 UART and A6/A7 analog-only). */
export const AVAILABLE_NANO_PINS: NanoPinOption[] = [
  2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
].map((p) => {
  const isPwm = ARDUINO_PWM_PINS.has(p);
  const shortLabel = p >= 14 ? `A${p - 14}` : `D${p}`;
  const label = isPwm ? `${shortLabel} (~PWM)` : p === 13 ? `${shortLabel} (LED)` : shortLabel;
  return { value: p, shortLabel, label, isPwm };
});

export function formatNanoPinShort(pin: number): string {
  if (pin >= 14 && pin <= 21) return `A${pin - 14}`;
  return `D${pin}`;
}

export function formatNanoPinLabel(pin: number): string {
  const base = formatNanoPinShort(pin);
  if (ARDUINO_PWM_PINS.has(pin)) return `${base} (~PWM)`;
  if (pin === 13) return `${base} (LED)`;
  return base;
}

export function formatNanoPinCode(pin: number): string {
  if (pin >= 14 && pin <= 21) return `A${pin - 14}`;
  return String(pin);
}

export function isSamePinout(a: ArduinoPinoutConfig, b: ArduinoPinoutConfig): boolean {
  return ARDUINO_PINOUT_KEYS.every((k) => a[k] === b[k]);
}

export interface PinoutValidationResult {
  valid: boolean;
  duplicateKeys: Set<keyof ArduinoPinoutConfig>;
  errors: string[];
  warnings: string[];
}

export function validatePinoutConfig(config: ArduinoPinoutConfig): PinoutValidationResult {
  const ownersByPin = new Map<number, Array<keyof ArduinoPinoutConfig>>();
  for (const key of ARDUINO_PINOUT_KEYS) {
    const pin = config[key];
    const list = ownersByPin.get(pin) ?? [];
    list.push(key);
    ownersByPin.set(pin, list);
  }

  const duplicateKeys = new Set<keyof ArduinoPinoutConfig>();
  const errors: string[] = [];
  for (const [pin, keys] of ownersByPin.entries()) {
    if (keys.length > 1) {
      keys.forEach((k) => duplicateKeys.add(k));
      const names = keys.map((k) => PINOUT_LABELS[k]).join(' & ');
      errors.push(`Bentrok pin ${formatNanoPinShort(pin)}: ${names}`);
    }
  }

  const warnings: string[] = [];
  if (!ARDUINO_PWM_PINS.has(config.ENA)) {
    warnings.push(`ENA di ${formatNanoPinShort(config.ENA)} bukan pin PWM (~)`);
  }
  if (!ARDUINO_PWM_PINS.has(config.ENB)) {
    warnings.push(`ENB di ${formatNanoPinShort(config.ENB)} bukan pin PWM (~)`);
  }

  return {
    valid: errors.length === 0,
    duplicateKeys,
    errors,
    warnings,
  };
}

const DEFINE_KEY_MAP: Array<[string, keyof ArduinoPinoutConfig]> = [
  ['ENA', 'ENA'],
  ['IN1', 'IN1'],
  ['IN2', 'IN2'],
  ['ENB', 'ENB'],
  ['IN3', 'IN3'],
  ['IN4', 'IN4'],
  ['LED', 'LED_BUILTIN'],
  ['TRIG_L', 'TRIG_LEFT'],
  ['ECHO_L', 'ECHO_LEFT'],
  ['TRIG_F', 'TRIG_FRONT'],
  ['ECHO_F', 'ECHO_FRONT'],
  ['TRIG_R', 'TRIG_RIGHT'],
  ['ECHO_R', 'ECHO_RIGHT'],
];

/**
 * Rewrites pin #define directives and wiring header comments so sketches automatically
 * reflect the user's applied Arduino Nano pin wiring.
 */
export function rewriteSketchPinDefines(code: string, pinout: ArduinoPinoutConfig): string {
  const byMacro = new Map<string, keyof ArduinoPinoutConfig>(DEFINE_KEY_MAP);
  const lines = code.split('\n');

  const updated = lines.map((line) => {
    const defMatch = /^(\s*#define\s+)([A-Za-z_]\w*)(\s+)([^\s/]+)(.*)$/.exec(line);
    if (defMatch) {
      const [, prefix, macro, space, _oldVal, rest] = defMatch;
      const cfgKey = byMacro.get(macro);
      if (cfgKey) {
        const nextVal = formatNanoPinCode(pinout[cfgKey]);
        let nextRest = rest;
        if (macro === 'ENA' || macro === 'ENB') {
          const hasPwm = ARDUINO_PWM_PINS.has(pinout[cfgKey]);
          nextRest = nextRest.replace(/\(Timer\d PWM ~\)/g, hasPwm ? '(PWM ~)' : '(Non-PWM)');
          nextRest = nextRest.replace(/\(PWM ~\)/g, hasPwm ? '(PWM ~)' : '(Non-PWM)');
        }
        return `${prefix}${macro}${space}${nextVal}${nextRest}`;
      }
    }

    if (line.includes('// Wiring: Left(')) {
      return `// Wiring: Left(${formatNanoPinShort(pinout.TRIG_LEFT)}/${formatNanoPinShort(pinout.ECHO_LEFT)}), Front(${formatNanoPinShort(pinout.TRIG_FRONT)}/${formatNanoPinShort(pinout.ECHO_FRONT)}), Right(${formatNanoPinShort(pinout.TRIG_RIGHT)}/${formatNanoPinShort(pinout.ECHO_RIGHT)})`;
    }

    if (line.includes('PWM Speed Ramp Test (ENA=')) {
      return `// BeanBot 3D — PWM Speed Ramp Test (ENA=${formatNanoPinShort(pinout.ENA)}, ENB=${formatNanoPinShort(pinout.ENB)})`;
    }

    return line;
  });

  return updated.join('\n');
}

export const CUSTOM_PINOUT_STORAGE_KEY = 'beanbot_arduino_pinout_v1';

export function loadPinoutFromStorage(): ArduinoPinoutConfig {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_ARDUINO_PINOUT };
    }
    const raw = window.localStorage.getItem(CUSTOM_PINOUT_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ARDUINO_PINOUT };
    const parsed = JSON.parse(raw) as Partial<ArduinoPinoutConfig>;
    const candidate: ArduinoPinoutConfig = { ...DEFAULT_ARDUINO_PINOUT };
    for (const key of ARDUINO_PINOUT_KEYS) {
      const val = parsed[key];
      if (typeof val === 'number' && Number.isInteger(val) && val >= 2 && val <= 19) {
        candidate[key] = val;
      }
    }
    return validatePinoutConfig(candidate).valid ? candidate : { ...DEFAULT_ARDUINO_PINOUT };
  } catch {
    return { ...DEFAULT_ARDUINO_PINOUT };
  }
}

export function savePinoutToStorage(config: ArduinoPinoutConfig): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(CUSTOM_PINOUT_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota / privacy errors
  }
}

export function getPresetWithPinout(
  preset: ArduinoSketchPreset,
  pinout: ArduinoPinoutConfig,
): ArduinoSketchPreset {
  const code = rewriteSketchPinDefines(preset.code, pinout);
  let description = preset.description;
  if (!isSamePinout(pinout, DEFAULT_ARDUINO_PINOUT)) {
    description = `${preset.description} (Custom wiring aktif: ENA=${formatNanoPinShort(pinout.ENA)}, IN1=${formatNanoPinShort(pinout.IN1)}, IN2=${formatNanoPinShort(pinout.IN2)}, ENB=${formatNanoPinShort(pinout.ENB)}, IN3=${formatNanoPinShort(pinout.IN3)}, IN4=${formatNanoPinShort(pinout.IN4)}).`;
  }
  return { ...preset, code, description };
}

export interface ArduinoSketchPreset {
  id: string;
  name: string;
  filename: string;
  description: string;
  code: string;
}

export const ARDUINO_SKETCH_PRESETS: ArduinoSketchPreset[] = [
  {
    id: 'blank_l298n',
    name: '0. Sketch Kosong',
    filename: 'sketch_kosong.ino',
    description: 'Template kosong hanya berisi definisi pin Arduino Nano ke driver motor L298N, setup(), dan loop().',
    code: `#define ENA 5   // PWM Motor Kiri
#define IN1 7   // Arah Kiri A
#define IN2 8   // Arah Kiri B
#define ENB 6   // PWM Motor Kanan
#define IN3 9   // Arah Kanan A
#define IN4 10  // Arah Kanan B

void setup() {
  
}

void loop() {
  
}
`,
  },
  {
    id: 'cw_ccw_trial',
    name: '1. Trial Roda CW & CCW',
    filename: 'trial_roda_cw_ccw.ino',
    description: 'Uji arah putaran roda kiri & kanan (Maju/CW, Stop, Mundur/CCW, Putar di tempat) berbasis L298N.',
    code: `// BeanBot 3D — Trial Arah Putaran Roda (CW & CCW)
// Board: Arduino Nano (ATmega328P) + Driver L298N

#define ENA 5   // PWM Motor Kiri (Timer0 ~)
#define IN1 7   // Arah Kiri A
#define IN2 8   // Arah Kiri B
#define ENB 6   // PWM Motor Kanan (Timer0 ~)
#define IN3 9   // Arah Kanan A
#define IN4 10  // Arah Kanan B
#define LED 13  // Built-in LED (L)

void setMotorKiri(int pwm, bool maju) {
  if (pwm <= 0) {
    digitalWrite(IN1, LOW);
    digitalWrite(IN2, LOW);
    analogWrite(ENA, 0);
  } else if (maju) {
    digitalWrite(IN1, HIGH);
    digitalWrite(IN2, LOW);
    analogWrite(ENA, pwm);
  } else {
    digitalWrite(IN1, LOW);
    digitalWrite(IN2, HIGH);
    analogWrite(ENA, pwm);
  }
}

void setMotorKanan(int pwm, bool maju) {
  if (pwm <= 0) {
    digitalWrite(IN3, LOW);
    digitalWrite(IN4, LOW);
    analogWrite(ENB, 0);
  } else if (maju) {
    digitalWrite(IN3, HIGH);
    digitalWrite(IN4, LOW);
    analogWrite(ENB, pwm);
  } else {
    digitalWrite(IN3, LOW);
    digitalWrite(IN4, HIGH);
    analogWrite(ENB, pwm);
  }
}

void stopRobot() {
  setMotorKiri(0, true);
  setMotorKanan(0, true);
}

void setup() {
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(ENB, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);
  pinMode(LED, OUTPUT);

  Serial.begin(9600);
  Serial.println("=== BeanBot Nano Ready ===");
  stopRobot();
  delay(500);
}

void loop() {
  // 1. Kedua Roda MAJU (Kiri CCW / Kanan CW dari poros luar)
  digitalWrite(LED, HIGH);
  Serial.println("[1] MAJU | PWM: 170");
  setMotorKiri(170, true);
  setMotorKanan(170, true);
  delay(2000);

  // 2. Berhenti sebentar
  digitalWrite(LED, LOW);
  Serial.println("[2] STOP");
  stopRobot();
  delay(800);

  // 3. Kedua Roda MUNDUR (Kiri CW / Kanan CCW dari poros luar)
  digitalWrite(LED, HIGH);
  Serial.println("[3] MUNDUR | PWM: 160");
  setMotorKiri(160, false);
  setMotorKanan(160, false);
  delay(2000);

  // 4. Uji Roda Kiri SAJA (CW / Mundur)
  Serial.println("[4] UJI RODA KIRI SAJA (PWM 180)");
  setMotorKiri(180, false);
  setMotorKanan(0, true);
  delay(1500);

  // 5. Uji Roda Kanan SAJA (CW / Maju)
  Serial.println("[5] UJI RODA KANAN SAJA (PWM 180)");
  setMotorKiri(0, true);
  setMotorKanan(180, true);
  delay(1500);

  // 6. Putar di tempat (Spin Kanan)
  Serial.println("[6] SPIN KANAN DI TEMPAT");
  setMotorKiri(150, true);
  setMotorKanan(150, false);
  delay(1500);

  stopRobot();
  digitalWrite(LED, LOW);
  delay(1000);
}
`,
  },
  {
    id: 'square_demo',
    name: '2. Gerak Maju & Belok',
    filename: 'maju_belok_kotak.ino',
    description: 'Pola gerak maju lalu belok kanan 90 derajat berulang di lantai arena.',
    code: `// BeanBot 3D — Pola Maju & Belok 90 Derajat
// Gunakan mode Ground untuk melihat lintasan kotak di arena

#define ENA 5
#define IN1 7
#define IN2 8
#define ENB 6
#define IN3 9
#define IN4 10

int speedMaju = 165;
int speedBelok = 140;

void maju(int pwm) {
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);
  analogWrite(ENA, pwm);
  analogWrite(ENB, pwm);
}

void belokKanan(int pwm) {
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);
  analogWrite(ENA, pwm);
  analogWrite(ENB, pwm);
}

void berhenti() {
  analogWrite(ENA, 0);
  analogWrite(ENB, 0);
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);
}

void setup() {
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(ENB, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);
  Serial.begin(9600);
  Serial.println("Start Square Path Demo...");
}

void loop() {
  Serial.println("Maju...");
  maju(speedMaju);
  delay(1400);

  Serial.println("Belok kanan 90 deg...");
  belokKanan(speedBelok);
  delay(580);

  berhenti();
  delay(350);
}
`,
  },
  {
    id: 'hcsr04_avoid',
    name: '3. Obstacle Avoid HC-SR04',
    filename: 'obstacle_avoid_hcsr04.ino',
    description: 'Membaca 3 sensor ultrasonik HC-SR04 secara real-time menggunakan pulseIn().',
    code: `// BeanBot 3D — Obstacle Avoidance dengan 3x HC-SR04
// Wiring: Left(D2/D3), Front(D4/D11), Right(D12/A0)

#define ENA 5
#define IN1 7
#define IN2 8
#define ENB 6
#define IN3 9
#define IN4 10

#define TRIG_L 2
#define ECHO_L 3
#define TRIG_F 4
#define ECHO_F 11
#define TRIG_R 12
#define ECHO_R A0

long bacaJarakCm(int trigPin, int echoPin) {
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);
  long durasi = pulseIn(echoPin, HIGH);
  return durasi / 58;
}

void gerak(int kiri, int kanan) {
  if (kiri >= 0) {
    digitalWrite(IN1, HIGH);
    digitalWrite(IN2, LOW);
    analogWrite(ENA, constrain(kiri, 0, 255));
  } else {
    digitalWrite(IN1, LOW);
    digitalWrite(IN2, HIGH);
    analogWrite(ENA, constrain(-kiri, 0, 255));
  }

  if (kanan >= 0) {
    digitalWrite(IN3, HIGH);
    digitalWrite(IN4, LOW);
    analogWrite(ENB, constrain(kanan, 0, 255));
  } else {
    digitalWrite(IN3, LOW);
    digitalWrite(IN4, HIGH);
    analogWrite(ENB, constrain(-kanan, 0, 255));
  }
}

void setup() {
  pinMode(ENA, OUTPUT); pinMode(IN1, OUTPUT); pinMode(IN2, OUTPUT);
  pinMode(ENB, OUTPUT); pinMode(IN3, OUTPUT); pinMode(IN4, OUTPUT);
  pinMode(TRIG_L, OUTPUT); pinMode(ECHO_L, INPUT);
  pinMode(TRIG_F, OUTPUT); pinMode(ECHO_F, INPUT);
  pinMode(TRIG_R, OUTPUT); pinMode(ECHO_R, INPUT);
  Serial.begin(9600);
  Serial.println("HC-SR04 Avoid Active!");
}

void loop() {
  long dL = bacaJarakCm(TRIG_L, ECHO_L);
  long dF = bacaJarakCm(TRIG_F, ECHO_F);
  long dR = bacaJarakCm(TRIG_R, ECHO_R);

  Serial.print("L:"); Serial.print(dL);
  Serial.print(" F:"); Serial.print(dF);
  Serial.print(" R:"); Serial.println(dR);

  if (dF < 30) {
    if (dL > dR) {
      Serial.println("-> Obstacle! Belok KIRI");
      gerak(-140, 140);
    } else {
      Serial.println("-> Obstacle! Belok KANAN");
      gerak(140, -140);
    }
    delay(320);
  } else if (dL < 22) {
    gerak(160, 75);
    delay(120);
  } else if (dR < 22) {
    gerak(75, 160);
    delay(120);
  } else {
    gerak(155, 155);
    delay(120);
  }
}
`,
  },
  {
    id: 'pwm_ramp',
    name: '4. PWM Ramp Speed Test',
    filename: 'pwm_ramp_test.ino',
    description: 'Menaikkan dan menurunkan nilai PWM 0 → 255 → 0 bertahap menggunakan loop for().',
    code: `// BeanBot 3D — PWM Speed Ramp Test (ENA=D5, ENB=D6)
// Sangat cocok diamati pada mode Floating Lab

#define ENA 5
#define IN1 7
#define IN2 8
#define ENB 6
#define IN3 9
#define IN4 10
#define LED 13

void setup() {
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(ENB, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
  Serial.println("PWM Ramp 0 -> 255 -> 0");
}

void loop() {
  // Ramp Maju
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);
  digitalWrite(LED, HIGH);

  for (int pwm = 0; pwm <= 255; pwm += 25) {
    analogWrite(ENA, pwm);
    analogWrite(ENB, pwm);
    Serial.print("MAJU PWM = ");
    Serial.println(pwm);
    delay(300);
  }

  for (int pwm = 255; pwm >= 0; pwm -= 25) {
    analogWrite(ENA, pwm);
    analogWrite(ENB, pwm);
    Serial.print("MAJU PWM = ");
    Serial.println(pwm);
    delay(250);
  }

  // Ramp Mundur
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);
  digitalWrite(LED, LOW);

  for (int pwm = 0; pwm <= 255; pwm += 25) {
    analogWrite(ENA, pwm);
    analogWrite(ENB, pwm);
    Serial.print("MUNDUR PWM = ");
    Serial.println(pwm);
    delay(300);
  }

  analogWrite(ENA, 0);
  analogWrite(ENB, 0);
  delay(800);
}
`,
  },
];
