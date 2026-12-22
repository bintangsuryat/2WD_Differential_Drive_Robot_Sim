import {
  ARDUINO_PWM_PINS,
  DEFAULT_ARDUINO_PINOUT,
  formatNanoPinCode,
  type ArduinoPinoutConfig,
} from './arduinoSketches';

export type ScratchCategory = 'motion' | 'control' | 'pins' | 'serial';

export type MotionAction = 'forward' | 'backward' | 'left' | 'right' | 'stop';
export type MotorSide = 'left' | 'right';
export type SideAction = 'forward' | 'backward' | 'stop';
export type SensorDirection = 'front' | 'left' | 'right';
export type SensorOperator = '<' | '>';
export type PinLevel = 'HIGH' | 'LOW';

export type ScratchBlockType =
  | 'move_robot'
  | 'motor_side'
  | 'delay_ms'
  | 'repeat_times'
  | 'if_sensor'
  | 'set_led'
  | 'analog_write'
  | 'digital_write'
  | 'serial_println'
  | 'serial_sensor';

export interface ScratchBlock {
  id: string;
  type: ScratchBlockType;
  action?: MotionAction;
  side?: MotorSide;
  sideAction?: SideAction;
  pwm?: number;
  ms?: number;
  count?: number;
  sensor?: SensorDirection;
  op?: SensorOperator;
  cm?: number;
  showElse?: boolean;
  pin?: string;
  level?: PinLevel;
  text?: string;
  children?: ScratchBlock[];
  elseChildren?: ScratchBlock[];
}

export interface ScratchWorkspace {
  setupBlocks: ScratchBlock[];
  loopBlocks: ScratchBlock[];
}

export type BlockDropTarget =
  | { kind: 'root'; branch: 'setup' | 'loop' }
  | { kind: 'nested'; parentId: string; branch: 'then' | 'else' };

export interface ScratchPaletteItem {
  type: ScratchBlockType;
  category: ScratchCategory;
  label: string;
  hint: string;
}

export const SCRATCH_CATEGORIES: Array<{
  id: ScratchCategory;
  label: string;
  color: string;
  bgClass: string;
  borderClass: string;
  dotClass: string;
}> = [
  {
    id: 'motion',
    label: 'Gerak',
    color: '#3b82f6',
    bgClass: 'bg-[#2563eb]',
    borderClass: 'border-[#60a5fa]',
    dotClass: 'bg-[#3b82f6]',
  },
  {
    id: 'control',
    label: 'Kontrol',
    color: '#f59e0b',
    bgClass: 'bg-[#d97706]',
    borderClass: 'border-[#fbbf24]',
    dotClass: 'bg-[#f59e0b]',
  },
  {
    id: 'pins',
    label: 'Pin & LED',
    color: '#0d9488',
    bgClass: 'bg-[#0d9488]',
    borderClass: 'border-[#2dd4bf]',
    dotClass: 'bg-[#14b8a6]',
  },
  {
    id: 'serial',
    label: 'Serial',
    color: '#8b5cf6',
    bgClass: 'bg-[#7c3aed]',
    borderClass: 'border-[#a78bfa]',
    dotClass: 'bg-[#8b5cf6]',
  },
];

export const SCRATCH_PALETTE_ITEMS: ScratchPaletteItem[] = [
  { type: 'move_robot', category: 'motion', label: 'Gerak Robot (Maju/Belok/Stop)', hint: 'Kendalikan kedua motor L298N' },
  { type: 'motor_side', category: 'motion', label: 'Motor Kiri / Kanan', hint: 'Atur 1 sisi motor & PWM' },
  { type: 'delay_ms', category: 'control', label: 'Tunggu (ms)', hint: 'delay(ms)' },
  { type: 'repeat_times', category: 'control', label: 'Ulangi N kali', hint: 'Loop for() bersarang' },
  { type: 'if_sensor', category: 'control', label: 'Jika Sensor HC-SR04', hint: 'Percabangan jarak rintangan' },
  { type: 'set_led', category: 'pins', label: 'LED Board (L)', hint: 'Nyalakan/matikan LED D13' },
  { type: 'analog_write', category: 'pins', label: 'analogWrite PWM', hint: 'Tulis sinyal PWM 0–255' },
  { type: 'digital_write', category: 'pins', label: 'digitalWrite Pin', hint: 'Tulis HIGH / LOW ke pin' },
  { type: 'serial_println', category: 'serial', label: 'Serial.println Teks', hint: 'Cetak pesan ke Serial Monitor' },
  { type: 'serial_sensor', category: 'serial', label: 'Serial Jarak HC-SR04', hint: 'Kirim pembacaan sensor cm' },
];

export function getBlockCategory(type: ScratchBlockType): ScratchCategory {
  switch (type) {
    case 'move_robot':
    case 'motor_side':
      return 'motion';
    case 'delay_ms':
    case 'repeat_times':
    case 'if_sensor':
      return 'control';
    case 'set_led':
    case 'analog_write':
    case 'digital_write':
      return 'pins';
    case 'serial_println':
    case 'serial_sensor':
      return 'serial';
  }
}

let blockUidSeq = 1;
export function nextBlockId(prefix = 'blk'): string {
  return `${prefix}_${Date.now().toString(36)}_${(blockUidSeq++).toString(36)}`;
}

export function createBlock(type: ScratchBlockType, overrides?: Partial<ScratchBlock>): ScratchBlock {
  const id = nextBlockId(type);
  switch (type) {
    case 'move_robot':
      return { id, type, action: 'forward', pwm: 170, ...overrides };
    case 'motor_side':
      return { id, type, side: 'left', sideAction: 'forward', pwm: 170, ...overrides };
    case 'delay_ms':
      return { id, type, ms: 1000, ...overrides };
    case 'repeat_times':
      return { id, type, count: 4, children: [], ...overrides };
    case 'if_sensor':
      return {
        id,
        type,
        sensor: 'front',
        op: '<',
        cm: 30,
        showElse: false,
        children: [],
        elseChildren: [],
        ...overrides,
      };
    case 'set_led':
      return { id, type, level: 'HIGH', ...overrides };
    case 'analog_write':
      return { id, type, pin: 'ENA', pwm: 180, ...overrides };
    case 'digital_write':
      return { id, type, pin: 'IN1', level: 'HIGH', ...overrides };
    case 'serial_println':
      return { id, type, text: 'BeanBot Ready!', ...overrides };
    case 'serial_sensor':
      return { id, type, sensor: 'front', ...overrides };
  }
}

function cloneBlockWithFreshIds(b: ScratchBlock): ScratchBlock {
  return {
    ...b,
    id: nextBlockId(b.type),
    children: b.children ? b.children.map(cloneBlockWithFreshIds) : undefined,
    elseChildren: b.elseChildren ? b.elseChildren.map(cloneBlockWithFreshIds) : undefined,
  };
}

export function cloneWorkspace(ws: ScratchWorkspace): ScratchWorkspace {
  return {
    setupBlocks: ws.setupBlocks.map(cloneBlockWithFreshIds),
    loopBlocks: ws.loopBlocks.map(cloneBlockWithFreshIds),
  };
}

function containsId(blocks: ScratchBlock[], id: string): boolean {
  for (const b of blocks) {
    if (b.id === id) return true;
    if (b.children && containsId(b.children, id)) return true;
    if (b.elseChildren && containsId(b.elseChildren, id)) return true;
  }
  return false;
}

export function findBlockById(blocks: ScratchBlock[], id: string): ScratchBlock | null {
  for (const b of blocks) {
    if (b.id === id) return b;
    if (b.children) {
      const f = findBlockById(b.children, id);
      if (f) return f;
    }
    if (b.elseChildren) {
      const f = findBlockById(b.elseChildren, id);
      if (f) return f;
    }
  }
  return null;
}

function mapBlockTree(
  blocks: ScratchBlock[],
  fn: (list: ScratchBlock[]) => ScratchBlock[],
): ScratchBlock[] {
  const mapped = blocks.map((b) => ({
    ...b,
    children: b.children ? mapBlockTree(b.children, fn) : undefined,
    elseChildren: b.elseChildren ? mapBlockTree(b.elseChildren, fn) : undefined,
  }));
  return fn(mapped);
}

export function insertBlockAt(
  workspace: ScratchWorkspace,
  target: BlockDropTarget,
  block: ScratchBlock,
  index?: number,
): ScratchWorkspace {
  const insertInList = (list: ScratchBlock[]): ScratchBlock[] => {
    const copy = [...list];
    const idx = index === undefined ? copy.length : Math.max(0, Math.min(copy.length, index));
    copy.splice(idx, 0, block);
    return copy;
  };

  if (target.kind === 'root') {
    if (target.branch === 'setup') {
      return { ...workspace, setupBlocks: insertInList(workspace.setupBlocks) };
    }
    return { ...workspace, loopBlocks: insertInList(workspace.loopBlocks) };
  }

  const patchNested = (blocks: ScratchBlock[]): ScratchBlock[] =>
    blocks.map((b) => {
      if (b.id === target.parentId) {
        if (target.branch === 'else') {
          return {
            ...b,
            showElse: true,
            elseChildren: insertInList(b.elseChildren ?? []),
          };
        }
        return {
          ...b,
          children: insertInList(b.children ?? []),
        };
      }
      return {
        ...b,
        children: b.children ? patchNested(b.children) : undefined,
        elseChildren: b.elseChildren ? patchNested(b.elseChildren) : undefined,
      };
    });

  return {
    setupBlocks: patchNested(workspace.setupBlocks),
    loopBlocks: patchNested(workspace.loopBlocks),
  };
}

export function removeBlockById(workspace: ScratchWorkspace, id: string): ScratchWorkspace {
  const strip = (blocks: ScratchBlock[]): ScratchBlock[] =>
    blocks
      .filter((b) => b.id !== id)
      .map((b) => ({
        ...b,
        children: b.children ? strip(b.children) : undefined,
        elseChildren: b.elseChildren ? strip(b.elseChildren) : undefined,
      }));

  return {
    setupBlocks: strip(workspace.setupBlocks),
    loopBlocks: strip(workspace.loopBlocks),
  };
}

export function updateBlockParams(
  workspace: ScratchWorkspace,
  id: string,
  patch: Partial<ScratchBlock>,
): ScratchWorkspace {
  const patchList = (blocks: ScratchBlock[]): ScratchBlock[] =>
    blocks.map((b) => {
      if (b.id === id) {
        return { ...b, ...patch };
      }
      return {
        ...b,
        children: b.children ? patchList(b.children) : undefined,
        elseChildren: b.elseChildren ? patchList(b.elseChildren) : undefined,
      };
    });

  return {
    setupBlocks: patchList(workspace.setupBlocks),
    loopBlocks: patchList(workspace.loopBlocks),
  };
}

export function moveBlockById(
  workspace: ScratchWorkspace,
  id: string,
  direction: 'up' | 'down',
): ScratchWorkspace {
  const swapInList = (list: ScratchBlock[]): ScratchBlock[] => {
    const idx = list.findIndex((b) => b.id === id);
    if (idx === -1) return list;
    const nextIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (nextIdx < 0 || nextIdx >= list.length) return list;
    const copy = [...list];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    return copy;
  };

  return {
    setupBlocks: mapBlockTree(workspace.setupBlocks, swapInList),
    loopBlocks: mapBlockTree(workspace.loopBlocks, swapInList),
  };
}

export function moveBlockToContainer(
  workspace: ScratchWorkspace,
  sourceId: string,
  target: BlockDropTarget,
  index?: number,
): ScratchWorkspace {
  const src =
    findBlockById(workspace.setupBlocks, sourceId) ??
    findBlockById(workspace.loopBlocks, sourceId);
  if (!src) return workspace;

  // Prevent dropping a container block inside itself or its own descendant
  if (target.kind === 'nested') {
    if (target.parentId === sourceId) return workspace;
    if (
      (src.children && containsId(src.children, target.parentId)) ||
      (src.elseChildren && containsId(src.elseChildren, target.parentId))
    ) {
      return workspace;
    }
  }

  const withoutSrc = removeBlockById(workspace, sourceId);
  return insertBlockAt(withoutSrc, target, src, index);
}

function walkAllBlocks(ws: ScratchWorkspace, visitor: (b: ScratchBlock) => void): void {
  const visitList = (list: ScratchBlock[]) => {
    for (const b of list) {
      visitor(b);
      if (b.children) visitList(b.children);
      if (b.elseChildren) visitList(b.elseChildren);
    }
  };
  visitList(ws.setupBlocks);
  visitList(ws.loopBlocks);
}

function escapeCString(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r|\n/g, ' ');
}

function resolvePinExpr(pinName: string): string {
  const clean = pinName.trim();
  if (/^[A-Za-z_]\w*$/.test(clean) || /^\d+$/.test(clean)) return clean;
  return 'ENA';
}

function emitSensorCall(sensor: SensorDirection): string {
  if (sensor === 'left') return 'bacaJarakCm(TRIG_L, ECHO_L)';
  if (sensor === 'right') return 'bacaJarakCm(TRIG_R, ECHO_R)';
  return 'bacaJarakCm(TRIG_F, ECHO_F)';
}

/**
 * Generates clean, realistic Arduino Nano C++ code from Scratch blocks,
 * honoring the user's currently applied pinout configuration.
 */
export function generateArduinoFromBlocks(
  workspace: ScratchWorkspace,
  pinout: ArduinoPinoutConfig = DEFAULT_ARDUINO_PINOUT,
): string {
  let usesMotors = false;
  let usesSensors = false;
  let usesLed = false;
  let usesSerial = false;
  const writtenOutputPins = new Set<string>();

  walkAllBlocks(workspace, (b) => {
    if (b.type === 'move_robot' || b.type === 'motor_side') {
      usesMotors = true;
    } else if (b.type === 'if_sensor' || b.type === 'serial_sensor') {
      usesSensors = true;
      if (b.type === 'serial_sensor') usesSerial = true;
    } else if (b.type === 'set_led') {
      usesLed = true;
    } else if (b.type === 'serial_println') {
      usesSerial = true;
    } else if (b.type === 'analog_write' || b.type === 'digital_write') {
      const p = resolvePinExpr(b.pin ?? 'ENA');
      if (p === 'LED') usesLed = true;
      else if (['ENA', 'IN1', 'IN2', 'ENB', 'IN3', 'IN4'].includes(p)) usesMotors = true;
      else writtenOutputPins.add(p);
    }
  });

  const enaIsPwm = ARDUINO_PWM_PINS.has(pinout.ENA);
  const enbIsPwm = ARDUINO_PWM_PINS.has(pinout.ENB);

  const lines: string[] = [
    '// BeanBot 3D — Generated from Scratch Block Programming',
    `#define ENA ${formatNanoPinCode(pinout.ENA)}   // PWM Motor Kiri (${enaIsPwm ? 'PWM ~' : 'Non-PWM'})`,
    `#define IN1 ${formatNanoPinCode(pinout.IN1)}   // Arah Kiri A`,
    `#define IN2 ${formatNanoPinCode(pinout.IN2)}   // Arah Kiri B`,
    `#define ENB ${formatNanoPinCode(pinout.ENB)}   // PWM Motor Kanan (${enbIsPwm ? 'PWM ~' : 'Non-PWM'})`,
    `#define IN3 ${formatNanoPinCode(pinout.IN3)}   // Arah Kanan A`,
    `#define IN4 ${formatNanoPinCode(pinout.IN4)}   // Arah Kanan B`,
  ];

  if (usesLed) {
    lines.push(`#define LED ${formatNanoPinCode(pinout.LED_BUILTIN)}   // Built-in Board LED (L)`);
  }
  if (usesSensors) {
    lines.push(`#define TRIG_L ${formatNanoPinCode(pinout.TRIG_LEFT)}`);
    lines.push(`#define ECHO_L ${formatNanoPinCode(pinout.ECHO_LEFT)}`);
    lines.push(`#define TRIG_F ${formatNanoPinCode(pinout.TRIG_FRONT)}`);
    lines.push(`#define ECHO_F ${formatNanoPinCode(pinout.ECHO_FRONT)}`);
    lines.push(`#define TRIG_R ${formatNanoPinCode(pinout.TRIG_RIGHT)}`);
    lines.push(`#define ECHO_R ${formatNanoPinCode(pinout.ECHO_RIGHT)}`);
  }

  if (usesMotors) {
    lines.push(
      '',
      'void setMotorKiri(int pwm, bool maju) {',
      '  if (pwm <= 0) {',
      '    digitalWrite(IN1, LOW);',
      '    digitalWrite(IN2, LOW);',
      '    analogWrite(ENA, 0);',
      '  } else if (maju) {',
      '    digitalWrite(IN1, HIGH);',
      '    digitalWrite(IN2, LOW);',
      '    analogWrite(ENA, constrain(pwm, 0, 255));',
      '  } else {',
      '    digitalWrite(IN1, LOW);',
      '    digitalWrite(IN2, HIGH);',
      '    analogWrite(ENA, constrain(pwm, 0, 255));',
      '  }',
      '}',
      '',
      'void setMotorKanan(int pwm, bool maju) {',
      '  if (pwm <= 0) {',
      '    digitalWrite(IN3, LOW);',
      '    digitalWrite(IN4, LOW);',
      '    analogWrite(ENB, 0);',
      '  } else if (maju) {',
      '    digitalWrite(IN3, HIGH);',
      '    digitalWrite(IN4, LOW);',
      '    analogWrite(ENB, constrain(pwm, 0, 255));',
      '  } else {',
      '    digitalWrite(IN3, LOW);',
      '    digitalWrite(IN4, HIGH);',
      '    analogWrite(ENB, constrain(pwm, 0, 255));',
      '  }',
      '}',
    );
  }

  if (usesSensors) {
    lines.push(
      '',
      'long bacaJarakCm(int trigPin, int echoPin) {',
      '  digitalWrite(trigPin, LOW);',
      '  delayMicroseconds(2);',
      '  digitalWrite(trigPin, HIGH);',
      '  delayMicroseconds(10);',
      '  digitalWrite(trigPin, LOW);',
      '  return pulseIn(echoPin, HIGH) / 58;',
      '}',
    );
  }

  let loopDepth = 0;
  const emitBlockList = (blocks: ScratchBlock[], indent: string): string[] => {
    const out: string[] = [];
    for (const b of blocks) {
      switch (b.type) {
        case 'move_robot': {
          const pwm = Math.max(0, Math.min(255, Math.round(b.pwm ?? 170)));
          const act = b.action ?? 'forward';
          if (act === 'forward') {
            out.push(`${indent}setMotorKiri(${pwm}, true);`);
            out.push(`${indent}setMotorKanan(${pwm}, true);`);
          } else if (act === 'backward') {
            out.push(`${indent}setMotorKiri(${pwm}, false);`);
            out.push(`${indent}setMotorKanan(${pwm}, false);`);
          } else if (act === 'left') {
            out.push(`${indent}setMotorKiri(${pwm}, false);`);
            out.push(`${indent}setMotorKanan(${pwm}, true);`);
          } else if (act === 'right') {
            out.push(`${indent}setMotorKiri(${pwm}, true);`);
            out.push(`${indent}setMotorKanan(${pwm}, false);`);
          } else {
            out.push(`${indent}setMotorKiri(0, true);`);
            out.push(`${indent}setMotorKanan(0, true);`);
          }
          break;
        }
        case 'motor_side': {
          const pwm = Math.max(0, Math.min(255, Math.round(b.pwm ?? 170)));
          const fn = (b.side ?? 'left') === 'left' ? 'setMotorKiri' : 'setMotorKanan';
          const act = b.sideAction ?? 'forward';
          if (act === 'stop') out.push(`${indent}${fn}(0, true);`);
          else if (act === 'backward') out.push(`${indent}${fn}(${pwm}, false);`);
          else out.push(`${indent}${fn}(${pwm}, true);`);
          break;
        }
        case 'delay_ms': {
          const ms = Math.max(0, Math.round(b.ms ?? 1000));
          out.push(`${indent}delay(${ms});`);
          break;
        }
        case 'repeat_times': {
          const count = Math.max(1, Math.min(999, Math.round(b.count ?? 4)));
          const varName = `_rep${loopDepth++}`;
          out.push(`${indent}for (int ${varName} = 0; ${varName} < ${count}; ${varName}++) {`);
          out.push(...emitBlockList(b.children ?? [], indent + '  '));
          out.push(`${indent}}`);
          loopDepth--;
          break;
        }
        case 'if_sensor': {
          const sensor = b.sensor ?? 'front';
          const op = b.op ?? '<';
          const cm = Math.max(2, Math.min(250, Math.round(b.cm ?? 30)));
          out.push(`${indent}if (${emitSensorCall(sensor)} ${op} ${cm}) {`);
          out.push(...emitBlockList(b.children ?? [], indent + '  '));
          if (b.showElse) {
            out.push(`${indent}} else {`);
            out.push(...emitBlockList(b.elseChildren ?? [], indent + '  '));
          }
          out.push(`${indent}}`);
          break;
        }
        case 'set_led': {
          const lvl = b.level === 'LOW' ? 'LOW' : 'HIGH';
          out.push(`${indent}digitalWrite(LED, ${lvl});`);
          break;
        }
        case 'analog_write': {
          const p = resolvePinExpr(b.pin ?? 'ENA');
          const pwm = Math.max(0, Math.min(255, Math.round(b.pwm ?? 180)));
          out.push(`${indent}analogWrite(${p}, ${pwm});`);
          break;
        }
        case 'digital_write': {
          const p = resolvePinExpr(b.pin ?? 'IN1');
          const lvl = b.level === 'LOW' ? 'LOW' : 'HIGH';
          out.push(`${indent}digitalWrite(${p}, ${lvl});`);
          break;
        }
        case 'serial_println': {
          const msg = escapeCString(b.text ?? '');
          out.push(`${indent}Serial.println("${msg}");`);
          break;
        }
        case 'serial_sensor': {
          const sensor = b.sensor ?? 'front';
          const tag = sensor === 'left' ? 'Jarak Kiri (cm): ' : sensor === 'right' ? 'Jarak Kanan (cm): ' : 'Jarak Depan (cm): ';
          out.push(`${indent}Serial.print("${tag}");`);
          out.push(`${indent}Serial.println(${emitSensorCall(sensor)});`);
          break;
        }
      }
    }
    return out;
  };

  // void setup()
  lines.push('', 'void setup() {');
  if (usesMotors) {
    lines.push(
      '  pinMode(ENA, OUTPUT); pinMode(IN1, OUTPUT); pinMode(IN2, OUTPUT);',
      '  pinMode(ENB, OUTPUT); pinMode(IN3, OUTPUT); pinMode(IN4, OUTPUT);',
    );
  }
  if (usesLed) {
    lines.push('  pinMode(LED, OUTPUT);');
  }
  if (usesSensors) {
    lines.push(
      '  pinMode(TRIG_L, OUTPUT); pinMode(ECHO_L, INPUT);',
      '  pinMode(TRIG_F, OUTPUT); pinMode(ECHO_F, INPUT);',
      '  pinMode(TRIG_R, OUTPUT); pinMode(ECHO_R, INPUT);',
    );
  }
  for (const extraPin of writtenOutputPins) {
    lines.push(`  pinMode(${extraPin}, OUTPUT);`);
  }
  if (usesSerial) {
    lines.push('  Serial.begin(9600);');
  }
  const setupBody = emitBlockList(workspace.setupBlocks, '  ');
  lines.push(...setupBody);
  if (
    !usesMotors &&
    !usesLed &&
    !usesSensors &&
    writtenOutputPins.size === 0 &&
    !usesSerial &&
    setupBody.length === 0
  ) {
    lines.push('  ');
  }
  lines.push('}');

  // void loop()
  lines.push('', 'void loop() {');
  const loopBody = emitBlockList(workspace.loopBlocks, '  ');
  lines.push(...(loopBody.length > 0 ? loopBody : ['  ']));
  lines.push('}', '');

  return lines.join('\n');
}

export interface ScratchPreset {
  id: string;
  name: string;
  description: string;
  workspace: ScratchWorkspace;
}

export const SCRATCH_PRESETS: ScratchPreset[] = [
  {
    id: 'scratch_empty',
    name: '0. Kosong (Mulai dari 0)',
    description: 'Workspace Scratch kosong berisi blok Saat Mulai (setup) dan Selamanya (loop).',
    workspace: {
      setupBlocks: [],
      loopBlocks: [],
    },
  },
  {
    id: 'scratch_cw_ccw',
    name: '1. Trial Roda CW & CCW',
    description: 'Uji motor maju, stop, mundur, dan putar kanan menggunakan blok Scratch.',
    workspace: {
      setupBlocks: [
        { id: 'sb_cw_s1', type: 'serial_println', text: '=== BeanBot Block Mode ===' },
        { id: 'sb_cw_s2', type: 'move_robot', action: 'stop', pwm: 0 },
        { id: 'sb_cw_s3', type: 'delay_ms', ms: 400 },
      ],
      loopBlocks: [
        { id: 'sb_cw_l1', type: 'set_led', level: 'HIGH' },
        { id: 'sb_cw_l2', type: 'serial_println', text: '[1] MAJU PWM 170' },
        { id: 'sb_cw_l3', type: 'move_robot', action: 'forward', pwm: 170 },
        { id: 'sb_cw_l4', type: 'delay_ms', ms: 1600 },
        { id: 'sb_cw_l5', type: 'set_led', level: 'LOW' },
        { id: 'sb_cw_l6', type: 'serial_println', text: '[2] STOP' },
        { id: 'sb_cw_l7', type: 'move_robot', action: 'stop', pwm: 0 },
        { id: 'sb_cw_l8', type: 'delay_ms', ms: 600 },
        { id: 'sb_cw_l9', type: 'serial_println', text: '[3] MUNDUR PWM 160' },
        { id: 'sb_cw_l10', type: 'move_robot', action: 'backward', pwm: 160 },
        { id: 'sb_cw_l11', type: 'delay_ms', ms: 1400 },
        { id: 'sb_cw_l12', type: 'serial_println', text: '[4] PUTAR KANAN' },
        { id: 'sb_cw_l13', type: 'move_robot', action: 'right', pwm: 150 },
        { id: 'sb_cw_l14', type: 'delay_ms', ms: 1000 },
      ],
    },
  },
  {
    id: 'scratch_square',
    name: '2. Pola Kotak (Ulangi 4x)',
    description: 'Menggunakan blok Ulangi 4 kali untuk lintasan maju & belok kanan 90°.',
    workspace: {
      setupBlocks: [{ id: 'sb_sq_s1', type: 'serial_println', text: 'Start Square Block Demo' }],
      loopBlocks: [
        {
          id: 'sb_sq_l1',
          type: 'repeat_times',
          count: 4,
          children: [
            { id: 'sb_sq_c1', type: 'move_robot', action: 'forward', pwm: 165 },
            { id: 'sb_sq_c2', type: 'delay_ms', ms: 1200 },
            { id: 'sb_sq_c3', type: 'move_robot', action: 'right', pwm: 140 },
            { id: 'sb_sq_c4', type: 'delay_ms', ms: 580 },
            { id: 'sb_sq_c5', type: 'move_robot', action: 'stop', pwm: 0 },
            { id: 'sb_sq_c6', type: 'delay_ms', ms: 300 },
          ],
        },
        { id: 'sb_sq_l2', type: 'delay_ms', ms: 1000 },
      ],
    },
  },
  {
    id: 'scratch_avoid',
    name: '3. Obstacle Avoid HC-SR04',
    description: 'Membaca jarak sensor ultrasonik depan & belok otomatis jika ada rintangan.',
    workspace: {
      setupBlocks: [{ id: 'sb_av_s1', type: 'serial_println', text: 'HC-SR04 Block Avoid Ready!' }],
      loopBlocks: [
        { id: 'sb_av_l0', type: 'serial_sensor', sensor: 'front' },
        {
          id: 'sb_av_l1',
          type: 'if_sensor',
          sensor: 'front',
          op: '<',
          cm: 30,
          showElse: true,
          children: [
            { id: 'sb_av_t1', type: 'set_led', level: 'HIGH' },
            { id: 'sb_av_t2', type: 'serial_println', text: 'Rintangan! Belok Kiri' },
            { id: 'sb_av_t3', type: 'move_robot', action: 'left', pwm: 145 },
            { id: 'sb_av_t4', type: 'delay_ms', ms: 340 },
          ],
          elseChildren: [
            { id: 'sb_av_e1', type: 'set_led', level: 'LOW' },
            { id: 'sb_av_e2', type: 'move_robot', action: 'forward', pwm: 160 },
            { id: 'sb_av_e3', type: 'delay_ms', ms: 120 },
          ],
        },
      ],
    },
  },
];

export const SCRATCH_WORKSPACE_STORAGE_KEY = 'beanbot_scratch_workspace_v1';

export function loadScratchWorkspaceFromStorage(): ScratchWorkspace {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return cloneWorkspace(SCRATCH_PRESETS[0].workspace);
    }
    const raw = window.localStorage.getItem(SCRATCH_WORKSPACE_STORAGE_KEY);
    if (!raw) return cloneWorkspace(SCRATCH_PRESETS[0].workspace);
    const parsed = JSON.parse(raw) as Partial<ScratchWorkspace>;
    if (Array.isArray(parsed.setupBlocks) && Array.isArray(parsed.loopBlocks)) {
      return {
        setupBlocks: parsed.setupBlocks,
        loopBlocks: parsed.loopBlocks,
      };
    }
    return cloneWorkspace(SCRATCH_PRESETS[0].workspace);
  } catch {
    return cloneWorkspace(SCRATCH_PRESETS[0].workspace);
  }
}

export function saveScratchWorkspaceToStorage(ws: ScratchWorkspace): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(SCRATCH_WORKSPACE_STORAGE_KEY, JSON.stringify(ws));
  } catch {
    // ignore quota errors
  }
}
