import { clamp } from './kinematics';
import { ARDUINO_PINOUT, ARDUINO_PWM_PINS } from './arduinoSketches';
import type { L298NState } from './types';

export interface ArduinoPinSnapshot {
  modes: Record<number, 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP'>;
  digital: Record<number, number>; // 0 or 1
  pwm: Record<number, number | null>; // 0..255 if analogWrite was called, else null
}

export interface ArduinoSensorInputs {
  leftCm: number;
  frontCm: number;
  rightCm: number;
}

export interface CompileDiagnostic {
  line: number;
  message: string;
}

export interface CompiledArduinoProgram {
  ok: boolean;
  diagnostics: CompileDiagnostic[];
  flashBytes: number;
  sramBytes: number;
  compileLog: string[];
  defines: Record<string, Value>;
  globals: VarDeclStmt[];
  functions: Record<string, FuncDecl>;
}

export interface SerialEntry {
  id: number;
  tMs: number;
  text: string;
  newline: boolean;
}

export interface ArduinoRuntime {
  program: CompiledArduinoProgram;
  phase: 'setup' | 'loop' | 'error' | 'stopped';
  elapsedMs: number;
  waitRemainingMs: number;
  activeLine: number;
  pins: ArduinoPinSnapshot;
  serialLog: SerialEntry[];
  serialPartial: string;
  serialSeq: number;
  baudRate: number;
  txPulseMs: number;
  rxPulseMs: number;
  runtimeError: string | null;
  globalsEnv: Map<string, Value>;
  gen: Generator<VmYield, void, undefined> | null;
  sensorsRef: ArduinoSensorInputs;
}

type Value = number | string | boolean;

type TokenType =
  | 'ident'
  | 'number'
  | 'string'
  | 'char'
  | 'punct'
  | 'op'
  | 'eof';

interface Token {
  type: TokenType;
  value: string;
  line: number;
}

type Expr =
  | { kind: 'lit'; value: Value; line: number }
  | { kind: 'var'; name: string; line: number }
  | { kind: 'unary'; op: string; expr: Expr; line: number }
  | { kind: 'update'; op: '++' | '--'; name: string; prefix: boolean; line: number }
  | { kind: 'binary'; op: string; left: Expr; right: Expr; line: number }
  | { kind: 'ternary'; cond: Expr; thenExpr: Expr; elseExpr: Expr; line: number }
  | { kind: 'assign'; name: string; op: string; value: Expr; line: number }
  | { kind: 'call'; name: string; obj: string | null; args: Expr[]; line: number };

interface VarDeclStmt {
  kind: 'vardecl';
  varType: string;
  name: string;
  init: Expr | null;
  line: number;
}

type Stmt =
  | VarDeclStmt
  | { kind: 'block'; body: Stmt[]; line: number }
  | { kind: 'expr'; expr: Expr; line: number }
  | { kind: 'if'; cond: Expr; thenBranch: Stmt; elseBranch: Stmt | null; line: number }
  | { kind: 'while'; cond: Expr; body: Stmt; line: number }
  | { kind: 'dowhile'; body: Stmt; cond: Expr; line: number }
  | { kind: 'for'; init: Stmt | null; cond: Expr | null; update: Expr | null; body: Stmt; line: number }
  | { kind: 'return'; value: Expr | null; line: number }
  | { kind: 'break'; line: number }
  | { kind: 'continue'; line: number }
  | { kind: 'empty'; line: number };

interface FuncDecl {
  name: string;
  returnType: string;
  params: Array<{ type: string; name: string }>;
  body: Stmt[];
  line: number;
}

type VmYield = { type: 'delay'; ms: number; line: number } | { type: 'step'; line: number };

class ReturnSignal {
  value: Value;
  constructor(value: Value) {
    this.value = value;
  }
}
class BreakSignal {}
class ContinueSignal {}

const TYPE_KEYWORDS = new Set([
  'void', 'int', 'long', 'short', 'byte', 'uint8_t', 'int8_t', 'uint16_t', 'int16_t',
  'uint32_t', 'int32_t', 'size_t', 'float', 'double', 'bool', 'boolean', 'char', 'String',
]);
const QUALIFIERS = new Set(['const', 'unsigned', 'signed', 'static', 'volatile']);

const BUILTIN_CONSTANTS: Record<string, Value> = {
  HIGH: 1,
  LOW: 0,
  INPUT: 0,
  OUTPUT: 1,
  INPUT_PULLUP: 2,
  true: true,
  false: false,
  LED_BUILTIN: 13,
  A0: 14,
  A1: 15,
  A2: 16,
  A3: 17,
  A4: 18,
  A5: 19,
  A6: 20,
  A7: 21,
  PI: Math.PI,
  HALF_PI: Math.PI / 2,
  TWO_PI: Math.PI * 2,
};

function createEmptyPinSnapshot(): ArduinoPinSnapshot {
  const modes: Record<number, 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP'> = {};
  const digital: Record<number, number> = {};
  const pwm: Record<number, number | null> = {};
  for (let p = 0; p <= 21; p++) {
    modes[p] = 'INPUT';
    digital[p] = 0;
    pwm[p] = null;
  }
  return { modes, digital, pwm };
}

/**
 * Converts Arduino Nano pin states directly into L298N Dual H-Bridge outputs.
 * Matches realistic wiring: ENA=D5, IN1=D7, IN2=D8, ENB=D6, IN3=D9, IN4=D10
 */
export function computeL298NFromArduinoPins(pins: ArduinoPinSnapshot): L298NState {
  const getEnablePwm = (pin: number): number => {
    const analogVal = pins.pwm[pin];
    if (analogVal !== null && analogVal !== undefined) {
      return Math.round(clamp(analogVal, 0, 255));
    }
    return pins.digital[pin] ? 255 : 0;
  };

  const ena = getEnablePwm(ARDUINO_PINOUT.ENA);
  const enb = getEnablePwm(ARDUINO_PINOUT.ENB);
  const in1 = Boolean(pins.digital[ARDUINO_PINOUT.IN1]);
  const in2 = Boolean(pins.digital[ARDUINO_PINOUT.IN2]);
  const in3 = Boolean(pins.digital[ARDUINO_PINOUT.IN3]);
  const in4 = Boolean(pins.digital[ARDUINO_PINOUT.IN4]);

  let leftSignedPwm = 0;
  if (in1 && !in2) leftSignedPwm = ena;
  else if (!in1 && in2) leftSignedPwm = -ena;

  let rightSignedPwm = 0;
  if (in3 && !in4) rightSignedPwm = enb;
  else if (!in3 && in4) rightSignedPwm = -enb;

  return {
    enaPwm: ena,
    enbPwm: enb,
    in1,
    in2,
    in3,
    in4,
    leftSignedPwm,
    rightSignedPwm,
  };
}

/**
 * Preprocess comments & #define macros while keeping line numbers 1-to-1 accurate.
 */
function preprocessSource(source: string): {
  cleaned: string;
  defines: Record<string, Value>;
} {
  const defines: Record<string, Value> = {};
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  let inBlockComment = false;
  const outLines: string[] = [];

  for (const rawLine of lines) {
    let line = '';
    let i = 0;
    let inStr = false;
    while (i < rawLine.length) {
      const ch = rawLine[i];
      const next = rawLine[i + 1];
      if (inBlockComment) {
        if (ch === '*' && next === '/') {
          inBlockComment = false;
          i += 2;
        } else {
          i++;
        }
        continue;
      }
      if (inStr) {
        line += ch;
        if (ch === '\\' && next !== undefined) {
          line += next;
          i += 2;
          continue;
        }
        if (ch === '"') inStr = false;
        i++;
        continue;
      }
      if (ch === '/' && next === '/') break;
      if (ch === '/' && next === '*') {
        inBlockComment = true;
        i += 2;
        continue;
      }
      if (ch === '"') inStr = true;
      line += ch;
      i++;
    }

    const trimmed = line.trim();
    if (trimmed.startsWith('#define')) {
      const m = /^#define\s+([A-Za-z_]\w*)\s+(.+)$/.exec(trimmed);
      if (m) {
        const name = m[1];
        const rawVal = m[2].trim();
        if (rawVal in BUILTIN_CONSTANTS) {
          defines[name] = BUILTIN_CONSTANTS[rawVal];
        } else if (rawVal in defines) {
          defines[name] = defines[rawVal];
        } else if (/^-?\d+(\.\d+)?$/.test(rawVal)) {
          defines[name] = Number(rawVal);
        } else if (rawVal.startsWith('"') && rawVal.endsWith('"')) {
          defines[name] = rawVal.slice(1, -1);
        } else {
          defines[name] = rawVal;
        }
      }
      outLines.push('');
    } else if (trimmed.startsWith('#include') || trimmed.startsWith('#pragma')) {
      outLines.push('');
    } else {
      outLines.push(line);
    }
  }

  return { cleaned: outLines.join('\n'), defines };
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  const twoCharOps = new Set(['==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=']);
  const singleOps = new Set(['+', '-', '*', '/', '%', '=', '<', '>', '!', '&', '|', '?', ':']);
  const puncts = new Set(['(', ')', '{', '}', ';', ',', '.']);

  while (i < source.length) {
    const ch = source[i];
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (ch === '"') {
      let str = '';
      i++;
      while (i < source.length && source[i] !== '"') {
        if (source[i] === '\\' && i + 1 < source.length) {
          const esc = source[i + 1];
          str += esc === 'n' ? '\n' : esc === 't' ? '\t' : esc;
          i += 2;
        } else {
          if (source[i] === '\n') line++;
          str += source[i++];
        }
      }
      if (i >= source.length) throw { line, message: 'Unterminated string literal' };
      i++; // closing quote
      tokens.push({ type: 'string', value: str, line });
      continue;
    }

    if (ch === "'") {
      i++;
      let chVal = '';
      if (source[i] === '\\' && i + 1 < source.length) {
        chVal = source[i + 1];
        i += 2;
      } else {
        chVal = source[i++] ?? '';
      }
      if (source[i] !== "'") throw { line, message: 'Unterminated char literal' };
      i++;
      tokens.push({ type: 'char', value: chVal, line });
      continue;
    }

    if (/[0-9]/.test(ch)) {
      let num = '';
      while (i < source.length && /[0-9.]/.test(source[i])) {
        num += source[i++];
      }
      // skip optional UL / L / f numeric suffixes
      while (i < source.length && /[uUlLfF]/.test(source[i])) i++;
      tokens.push({ type: 'number', value: num, line });
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      let id = '';
      while (i < source.length && /[A-Za-z0-9_]/.test(source[i])) {
        id += source[i++];
      }
      tokens.push({ type: 'ident', value: id, line });
      continue;
    }

    const pair = source.slice(i, i + 2);
    if (twoCharOps.has(pair)) {
      tokens.push({ type: 'op', value: pair, line });
      i += 2;
      continue;
    }

    if (puncts.has(ch)) {
      tokens.push({ type: 'punct', value: ch, line });
      i++;
      continue;
    }

    if (singleOps.has(ch)) {
      tokens.push({ type: 'op', value: ch, line });
      i++;
      continue;
    }

    throw { line, message: `Unexpected character '${ch}'` };
  }

  tokens.push({ type: 'eof', value: '', line });
  return tokens;
}

class Parser {
  private tokens: Token[];
  private pos = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): Token {
    return this.tokens[this.pos + offset] ?? this.tokens[this.tokens.length - 1];
  }

  private next(): Token {
    const t = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos++;
    return t;
  }

  private match(type: TokenType, value?: string): boolean {
    const t = this.peek();
    if (t.type === type && (value === undefined || t.value === value)) {
      this.next();
      return true;
    }
    return false;
  }

  private expect(type: TokenType, value?: string, hint?: string): Token {
    const t = this.peek();
    if (t.type !== type || (value !== undefined && t.value !== value)) {
      throw {
        line: t.line,
        message: hint ?? `Expected '${value ?? type}', found '${t.value || 'end of file'}'`,
      };
    }
    return this.next();
  }

  private isTypeStart(): boolean {
    const t = this.peek();
    return t.type === 'ident' && (TYPE_KEYWORDS.has(t.value) || QUALIFIERS.has(t.value));
  }

  private parseType(): string {
    const parts: string[] = [];
    while (this.peek().type === 'ident' && QUALIFIERS.has(this.peek().value)) {
      parts.push(this.next().value);
    }
    const base = this.peek();
    if (base.type === 'ident' && TYPE_KEYWORDS.has(base.value)) {
      parts.push(this.next().value);
    } else if (parts.length === 0) {
      throw { line: base.line, message: `Expected type name, found '${base.value}'` };
    }
    return parts.join(' ');
  }

  parseProgram(): { globals: VarDeclStmt[]; functions: Record<string, FuncDecl> } {
    const globals: VarDeclStmt[] = [];
    const functions: Record<string, FuncDecl> = {};

    while (this.peek().type !== 'eof') {
      const startLine = this.peek().line;
      const typeName = this.parseType();
      const nameTok = this.expect('ident', undefined, 'Expected function or variable name');

      if (this.match('punct', '(')) {
        const params: Array<{ type: string; name: string }> = [];
        if (!this.match('punct', ')')) {
          do {
            const pType = this.parseType();
            const pName = this.expect('ident', undefined, 'Expected parameter name').value;
            params.push({ type: pType, name: pName });
          } while (this.match('punct', ','));
          this.expect('punct', ')', "Expected ')' after parameter list");
        }
        this.expect('punct', '{', `Expected '{' to begin function '${nameTok.value}'`);
        const body = this.parseBlockContents();
        functions[nameTok.value] = { name: nameTok.value, returnType: typeName, params, body, line: startLine };
      } else {
        // Support comma-separated globals e.g. int a = 1, b = 2;
        globals.push(this.finishVarDecl(typeName, nameTok.value, startLine));
        while (this.match('punct', ',')) {
          const extra = this.expect('ident', undefined, 'Expected variable name');
          globals.push(this.finishVarDecl(typeName, extra.value, extra.line));
        }
        this.expect('punct', ';', "Missing ';' after global variable declaration");
      }
    }

    return { globals, functions };
  }

  private finishVarDecl(varType: string, name: string, line: number): VarDeclStmt {
    let init: Expr | null = null;
    if (this.match('op', '=')) {
      init = this.parseExpr();
    }
    return { kind: 'vardecl', varType, name, init, line };
  }

  private parseBlockContents(): Stmt[] {
    const stmts: Stmt[] = [];
    while (this.peek().type !== 'eof' && !(this.peek().type === 'punct' && this.peek().value === '}')) {
      stmts.push(this.parseStmt());
    }
    this.expect('punct', '}', "Missing closing '}'");
    return stmts;
  }

  private parseStmt(): Stmt {
    const t = this.peek();
    if (this.match('punct', ';')) return { kind: 'empty', line: t.line };

    if (this.match('punct', '{')) {
      return { kind: 'block', body: this.parseBlockContents(), line: t.line };
    }

    if (t.type === 'ident' && t.value === 'if') {
      this.next();
      this.expect('punct', '(', "Expected '(' after 'if'");
      const cond = this.parseExpr();
      this.expect('punct', ')', "Expected ')' after if condition");
      const thenBranch = this.parseStmt();
      let elseBranch: Stmt | null = null;
      if (this.peek().type === 'ident' && this.peek().value === 'else') {
        this.next();
        elseBranch = this.parseStmt();
      }
      return { kind: 'if', cond, thenBranch, elseBranch, line: t.line };
    }

    if (t.type === 'ident' && t.value === 'while') {
      this.next();
      this.expect('punct', '(', "Expected '(' after 'while'");
      const cond = this.parseExpr();
      this.expect('punct', ')', "Expected ')' after while condition");
      const body = this.parseStmt();
      return { kind: 'while', cond, body, line: t.line };
    }

    if (t.type === 'ident' && t.value === 'do') {
      this.next();
      const body = this.parseStmt();
      this.expect('ident', 'while', "Expected 'while' after 'do' block");
      this.expect('punct', '(', "Expected '(' after 'while'");
      const cond = this.parseExpr();
      this.expect('punct', ')', "Expected ')' after condition");
      this.expect('punct', ';', "Missing ';' after do-while statement");
      return { kind: 'dowhile', body, cond, line: t.line };
    }

    if (t.type === 'ident' && t.value === 'for') {
      this.next();
      this.expect('punct', '(', "Expected '(' after 'for'");
      let init: Stmt | null = null;
      if (!this.match('punct', ';')) {
        if (this.isTypeStart()) {
          const vType = this.parseType();
          const nameTok = this.expect('ident');
          init = this.finishVarDecl(vType, nameTok.value, nameTok.line);
        } else {
          init = { kind: 'expr', expr: this.parseExpr(), line: this.peek().line };
        }
        this.expect('punct', ';', "Expected ';' after for-loop initializer");
      }
      let cond: Expr | null = null;
      if (!this.match('punct', ';')) {
        cond = this.parseExpr();
        this.expect('punct', ';', "Expected ';' after for-loop condition");
      }
      let update: Expr | null = null;
      if (!this.match('punct', ')')) {
        update = this.parseExpr();
        this.expect('punct', ')', "Expected ')' after for-loop header");
      }
      const body = this.parseStmt();
      return { kind: 'for', init, cond, update, body, line: t.line };
    }

    if (t.type === 'ident' && t.value === 'return') {
      this.next();
      let value: Expr | null = null;
      if (!(this.peek().type === 'punct' && this.peek().value === ';')) {
        value = this.parseExpr();
      }
      this.expect('punct', ';', "Missing ';' after return statement");
      return { kind: 'return', value, line: t.line };
    }

    if (t.type === 'ident' && t.value === 'break') {
      this.next();
      this.expect('punct', ';', "Missing ';' after break");
      return { kind: 'break', line: t.line };
    }

    if (t.type === 'ident' && t.value === 'continue') {
      this.next();
      this.expect('punct', ';', "Missing ';' after continue");
      return { kind: 'continue', line: t.line };
    }

    if (this.isTypeStart()) {
      const vType = this.parseType();
      const nameTok = this.expect('ident', undefined, 'Expected variable name');
      const first = this.finishVarDecl(vType, nameTok.value, nameTok.line);
      if (this.match('punct', ',')) {
        const list: Stmt[] = [first];
        do {
          const extra = this.expect('ident');
          list.push(this.finishVarDecl(vType, extra.value, extra.line));
        } while (this.match('punct', ','));
        this.expect('punct', ';', "Missing ';' after declaration");
        return { kind: 'block', body: list, line: t.line };
      }
      this.expect('punct', ';', "Missing ';' after variable declaration");
      return first;
    }

    const expr = this.parseExpr();
    this.expect('punct', ';', "Missing ';' before '" + (this.peek().value || 'end of block') + "'");
    return { kind: 'expr', expr, line: t.line };
  }

  private parseExpr(): Expr {
    return this.parseAssign();
  }

  private parseAssign(): Expr {
    const left = this.parseTernary();
    const opTok = this.peek();
    if (opTok.type === 'op' && ['=', '+=', '-=', '*=', '/=', '%='].includes(opTok.value)) {
      if (left.kind !== 'var') {
        throw { line: opTok.line, message: 'Invalid left-hand side of assignment' };
      }
      this.next();
      const value = this.parseAssign();
      return { kind: 'assign', name: left.name, op: opTok.value, value, line: opTok.line };
    }
    return left;
  }

  private parseTernary(): Expr {
    const cond = this.parseLogicalOr();
    if (this.match('op', '?')) {
      const thenExpr = this.parseExpr();
      this.expect('op', ':', "Expected ':' in ternary expression");
      const elseExpr = this.parseTernary();
      return { kind: 'ternary', cond, thenExpr, elseExpr, line: cond.line };
    }
    return cond;
  }

  private parseLogicalOr(): Expr {
    let left = this.parseLogicalAnd();
    while (this.match('op', '||')) {
      left = { kind: 'binary', op: '||', left, right: this.parseLogicalAnd(), line: left.line };
    }
    return left;
  }

  private parseLogicalAnd(): Expr {
    let left = this.parseEquality();
    while (this.match('op', '&&')) {
      left = { kind: 'binary', op: '&&', left, right: this.parseEquality(), line: left.line };
    }
    return left;
  }

  private parseEquality(): Expr {
    let left = this.parseRelational();
    while (this.peek().type === 'op' && (this.peek().value === '==' || this.peek().value === '!=')) {
      const op = this.next().value;
      left = { kind: 'binary', op, left, right: this.parseRelational(), line: left.line };
    }
    return left;
  }

  private parseRelational(): Expr {
    let left = this.parseAdditive();
    while (this.peek().type === 'op' && ['<', '<=', '>', '>='].includes(this.peek().value)) {
      const op = this.next().value;
      left = { kind: 'binary', op, left, right: this.parseAdditive(), line: left.line };
    }
    return left;
  }

  private parseAdditive(): Expr {
    let left = this.parseMultiplicative();
    while (this.peek().type === 'op' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.next().value;
      left = { kind: 'binary', op, left, right: this.parseMultiplicative(), line: left.line };
    }
    return left;
  }

  private parseMultiplicative(): Expr {
    let left = this.parseUnary();
    while (this.peek().type === 'op' && (this.peek().value === '*' || this.peek().value === '/' || this.peek().value === '%')) {
      const op = this.next().value;
      left = { kind: 'binary', op, left, right: this.parseUnary(), line: left.line };
    }
    return left;
  }

  private parseUnary(): Expr {
    const t = this.peek();
    if (t.type === 'op' && (t.value === '++' || t.value === '--')) {
      this.next();
      const target = this.expect('ident', undefined, `Expected variable after '${t.value}'`);
      return { kind: 'update', op: t.value, name: target.value, prefix: true, line: t.line };
    }
    if (t.type === 'op' && (t.value === '!' || t.value === '-' || t.value === '+')) {
      this.next();
      return { kind: 'unary', op: t.value, expr: this.parseUnary(), line: t.line };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): Expr {
    const t = this.peek();
    if (t.type === 'number') {
      this.next();
      return { kind: 'lit', value: Number(t.value), line: t.line };
    }
    if (t.type === 'string') {
      this.next();
      return { kind: 'lit', value: t.value, line: t.line };
    }
    if (t.type === 'char') {
      this.next();
      return { kind: 'lit', value: t.value.charCodeAt(0) || 0, line: t.line };
    }
    if (this.match('punct', '(')) {
      const inner = this.parseExpr();
      this.expect('punct', ')', "Missing closing ')'");
      return inner;
    }
    if (t.type === 'ident') {
      this.next();
      // Member call e.g. Serial.println(...)
      if (this.match('punct', '.')) {
        const method = this.expect('ident', undefined, 'Expected method name after "."');
        this.expect('punct', '(', `Expected '(' after '${t.value}.${method.value}'`);
        const args = this.parseArgs();
        return { kind: 'call', obj: t.value, name: method.value, args, line: t.line };
      }
      // Function call
      if (this.match('punct', '(')) {
        const args = this.parseArgs();
        return { kind: 'call', obj: null, name: t.value, args, line: t.line };
      }
      // Postfix ++ / --
      if (this.peek().type === 'op' && (this.peek().value === '++' || this.peek().value === '--')) {
        const op = this.next().value as '++' | '--';
        return { kind: 'update', op, name: t.value, prefix: false, line: t.line };
      }
      return { kind: 'var', name: t.value, line: t.line };
    }
    throw { line: t.line, message: `Unexpected token '${t.value || 'end of file'}'` };
  }

  private parseArgs(): Expr[] {
    const args: Expr[] = [];
    if (!this.match('punct', ')')) {
      do {
        args.push(this.parseExpr());
      } while (this.match('punct', ','));
      this.expect('punct', ')', "Expected ')' after arguments");
    }
    return args;
  }
}

export function compileArduinoSketch(source: string): CompiledArduinoProgram {
  const diagnostics: CompileDiagnostic[] = [];
  const { cleaned, defines } = preprocessSource(source);

  try {
    const tokens = tokenize(cleaned);
    const parser = new Parser(tokens);
    const { globals, functions } = parser.parseProgram();

    if (!functions.setup) {
      diagnostics.push({ line: 1, message: "undefined reference to 'setup()' — setiap sketch Arduino wajib memiliki void setup() {}" });
    }
    if (!functions.loop) {
      diagnostics.push({ line: 1, message: "undefined reference to 'loop()' — setiap sketch Arduino wajib memiliki void loop() {}" });
    }

    if (diagnostics.length > 0) {
      return {
        ok: false,
        diagnostics,
        flashBytes: 0,
        sramBytes: 0,
        compileLog: [
          'Using board: Arduino Nano (ATmega328P, Old Bootloader)',
          ...diagnostics.map((d) => `sketch.ino:${d.line}: error: ${d.message}`),
          'exit status 1',
        ],
        defines,
        globals,
        functions,
      };
    }

    const baseFlash = 1480;
    const baseSram = 188;
    const flashBytes = Math.min(30720, baseFlash + source.length * 2 + Object.keys(functions).length * 96);
    const sramBytes = Math.min(2048, baseSram + globals.length * 4 + (source.includes('Serial') ? 176 : 0));
    const flashPct = Math.round((flashBytes / 30720) * 100);
    const sramPct = Math.round((sramBytes / 2048) * 100);

    return {
      ok: true,
      diagnostics: [],
      flashBytes,
      sramBytes,
      compileLog: [
        'Compiling sketch for Arduino Nano (ATmega328P)...',
        `Sketch uses ${flashBytes} bytes (${flashPct}%) of program storage space. Maximum is 30720 bytes.`,
        `Global variables use ${sramBytes} bytes (${sramPct}%) of dynamic memory, leaving ${2048 - sramBytes} bytes for local variables. Maximum is 2048 bytes.`,
      ],
      defines,
      globals,
      functions,
    };
  } catch (err: unknown) {
    const diag =
      typeof err === 'object' && err !== null && 'message' in err
        ? { line: Number((err as { line?: number }).line ?? 1), message: String((err as { message: unknown }).message) }
        : { line: 1, message: String(err) };
    return {
      ok: false,
      diagnostics: [diag],
      flashBytes: 0,
      sramBytes: 0,
      compileLog: [
        'Using board: Arduino Nano (ATmega328P)',
        `sketch.ino:${diag.line}: error: ${diag.message}`,
        'exit status 1',
      ],
      defines,
      globals: [],
      functions: {},
    };
  }
}

export function createArduinoRuntime(program: CompiledArduinoProgram): ArduinoRuntime {
  const rt: ArduinoRuntime = {
    program,
    phase: program.ok ? 'setup' : 'error',
    elapsedMs: 0,
    waitRemainingMs: 0,
    activeLine: 1,
    pins: createEmptyPinSnapshot(),
    serialLog: [],
    serialPartial: '',
    serialSeq: 0,
    baudRate: 9600,
    txPulseMs: 0,
    rxPulseMs: 180, // brief RX blink when firmware is uploaded
    runtimeError: null,
    globalsEnv: new Map<string, Value>(),
    gen: null,
    sensorsRef: { leftCm: 100, frontCm: 100, rightCm: 100 },
  };

  if (program.ok) {
    for (const [k, v] of Object.entries(program.defines)) {
      rt.globalsEnv.set(k, v);
    }
    rt.gen = buildRootGenerator(rt);
  }
  return rt;
}

function toNum(v: Value): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function toBool(v: Value): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  return v.length > 0;
}

function lookupVar(rt: ArduinoRuntime, scopes: Array<Map<string, Value>>, name: string): Value {
  for (let i = scopes.length - 1; i >= 0; i--) {
    if (scopes[i].has(name)) return scopes[i].get(name)!;
  }
  if (rt.globalsEnv.has(name)) return rt.globalsEnv.get(name)!;
  if (name in BUILTIN_CONSTANTS) return BUILTIN_CONSTANTS[name];
  if (name in rt.program.defines) return rt.program.defines[name];
  throw new Error(`Variabel '${name}' belum dideklarasikan`);
}

function assignVar(rt: ArduinoRuntime, scopes: Array<Map<string, Value>>, name: string, value: Value): void {
  for (let i = scopes.length - 1; i >= 0; i--) {
    if (scopes[i].has(name)) {
      scopes[i].set(name, value);
      return;
    }
  }
  if (rt.globalsEnv.has(name)) {
    rt.globalsEnv.set(name, value);
    return;
  }
  throw new Error(`Variabel '${name}' belum dideklarasikan`);
}

function appendSerial(rt: ArduinoRuntime, text: string, newline: boolean): void {
  rt.txPulseMs = 110;
  rt.serialPartial += text;
  if (newline || rt.serialPartial.includes('\n')) {
    const parts = rt.serialPartial.split('\n');
    const last = parts.pop() ?? '';
    for (const part of parts) {
      rt.serialLog.push({ id: ++rt.serialSeq, tMs: Math.round(rt.elapsedMs), text: part, newline: true });
    }
    if (newline) {
      rt.serialLog.push({ id: ++rt.serialSeq, tMs: Math.round(rt.elapsedMs), text: last, newline: true });
      rt.serialPartial = '';
    } else {
      rt.serialPartial = last;
    }
    if (rt.serialLog.length > 80) {
      rt.serialLog = rt.serialLog.slice(rt.serialLog.length - 80);
    }
  }
}

function* evalExprGen(
  rt: ArduinoRuntime,
  scopes: Array<Map<string, Value>>,
  expr: Expr,
  depth: number,
): Generator<VmYield, Value, undefined> {
  if (depth > 20) throw new Error('Stack overflow (terlalu banyak rekursi fungsi)');
  switch (expr.kind) {
    case 'lit':
      return expr.value;
    case 'var':
      return lookupVar(rt, scopes, expr.name);
    case 'unary': {
      const val = yield* evalExprGen(rt, scopes, expr.expr, depth);
      if (expr.op === '!') return !toBool(val);
      if (expr.op === '-') return -toNum(val);
      return +toNum(val);
    }
    case 'update': {
      const cur = toNum(lookupVar(rt, scopes, expr.name));
      const next = expr.op === '++' ? cur + 1 : cur - 1;
      assignVar(rt, scopes, expr.name, next);
      return expr.prefix ? next : cur;
    }
    case 'assign': {
      const rhs = yield* evalExprGen(rt, scopes, expr.value, depth);
      if (expr.op === '=') {
        assignVar(rt, scopes, expr.name, rhs);
        return rhs;
      }
      const cur = toNum(lookupVar(rt, scopes, expr.name));
      const rn = toNum(rhs);
      let res = rn;
      if (expr.op === '+=') res = cur + rn;
      else if (expr.op === '-=') res = cur - rn;
      else if (expr.op === '*=') res = cur * rn;
      else if (expr.op === '/=') res = rn === 0 ? 0 : cur / rn;
      else if (expr.op === '%=') res = rn === 0 ? 0 : cur % rn;
      assignVar(rt, scopes, expr.name, res);
      return res;
    }
    case 'ternary': {
      const cond = yield* evalExprGen(rt, scopes, expr.cond, depth);
      return yield* evalExprGen(rt, scopes, toBool(cond) ? expr.thenExpr : expr.elseExpr, depth);
    }
    case 'binary': {
      if (expr.op === '&&') {
        const l = yield* evalExprGen(rt, scopes, expr.left, depth);
        if (!toBool(l)) return false;
        const r = yield* evalExprGen(rt, scopes, expr.right, depth);
        return toBool(r);
      }
      if (expr.op === '||') {
        const l = yield* evalExprGen(rt, scopes, expr.left, depth);
        if (toBool(l)) return true;
        const r = yield* evalExprGen(rt, scopes, expr.right, depth);
        return toBool(r);
      }
      const l = yield* evalExprGen(rt, scopes, expr.left, depth);
      const r = yield* evalExprGen(rt, scopes, expr.right, depth);
      if (expr.op === '+' && (typeof l === 'string' || typeof r === 'string')) {
        return String(l) + String(r);
      }
      const ln = toNum(l);
      const rn = toNum(r);
      switch (expr.op) {
        case '+': return ln + rn;
        case '-': return ln - rn;
        case '*': return ln * rn;
        case '/': return rn === 0 ? 0 : ln / rn;
        case '%': return rn === 0 ? 0 : ln % rn;
        case '==': return ln === rn;
        case '!=': return ln !== rn;
        case '<': return ln < rn;
        case '<=': return ln <= rn;
        case '>': return ln > rn;
        case '>=': return ln >= rn;
        default: return 0;
      }
    }
    case 'call': {
      const argVals: Value[] = [];
      for (const a of expr.args) {
        argVals.push(yield* evalExprGen(rt, scopes, a, depth));
      }

      // Serial.* calls
      if (expr.obj === 'Serial') {
        if (expr.name === 'begin') {
          rt.baudRate = Math.round(toNum(argVals[0] ?? 9600));
          return 0;
        }
        if (expr.name === 'print') {
          appendSerial(rt, argVals.map(String).join(''), false);
          return 0;
        }
        if (expr.name === 'println') {
          appendSerial(rt, argVals.map(String).join(''), true);
          return 0;
        }
        return 0;
      }

      // Built-in Arduino Hardware & Math Functions
      switch (expr.name) {
        case 'pinMode': {
          const pin = Math.round(toNum(argVals[0]));
          const modeVal = Math.round(toNum(argVals[1]));
          rt.pins.modes[pin] = modeVal === 1 ? 'OUTPUT' : modeVal === 2 ? 'INPUT_PULLUP' : 'INPUT';
          return 0;
        }
        case 'digitalWrite': {
          const pin = Math.round(toNum(argVals[0]));
          const val = toBool(argVals[1]) ? 1 : 0;
          rt.pins.digital[pin] = val;
          // In real Arduino, digitalWrite resets PWM timer output on that pin
          if (ARDUINO_PWM_PINS.has(pin)) {
            rt.pins.pwm[pin] = null;
          }
          return 0;
        }
        case 'digitalRead': {
          const pin = Math.round(toNum(argVals[0]));
          return rt.pins.digital[pin] ?? 0;
        }
        case 'analogWrite': {
          const pin = Math.round(toNum(argVals[0]));
          const val = Math.round(clamp(toNum(argVals[1]), 0, 255));
          rt.pins.pwm[pin] = val;
          rt.pins.digital[pin] = val > 0 ? 1 : 0;
          return 0;
        }
        case 'analogRead':
          return 0;
        case 'delay': {
          const ms = Math.max(0, toNum(argVals[0]));
          yield { type: 'delay', ms, line: expr.line };
          return 0;
        }
        case 'delayMicroseconds':
          return 0;
        case 'millis':
          return Math.floor(rt.elapsedMs);
        case 'micros':
          return Math.floor(rt.elapsedMs * 1000);
        case 'pulseIn': {
          const echoPin = Math.round(toNum(argVals[0]));
          let cm = 150;
          if (echoPin === ARDUINO_PINOUT.ECHO_LEFT) cm = rt.sensorsRef.leftCm;
          else if (echoPin === ARDUINO_PINOUT.ECHO_FRONT) cm = rt.sensorsRef.frontCm;
          else if (echoPin === ARDUINO_PINOUT.ECHO_RIGHT) cm = rt.sensorsRef.rightCm;
          // Standard HC-SR04 echo duration: distanceCm * 58 microseconds
          return Math.round(clamp(cm, 2, 250) * 58);
        }
        case 'constrain': {
          return clamp(toNum(argVals[0]), toNum(argVals[1]), toNum(argVals[2]));
        }
        case 'map': {
          const x = toNum(argVals[0]);
          const inMin = toNum(argVals[1]);
          const inMax = toNum(argVals[2]);
          const outMin = toNum(argVals[3]);
          const outMax = toNum(argVals[4]);
          return inMax === inMin ? outMin : ((x - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin;
        }
        case 'abs':
          return Math.abs(toNum(argVals[0]));
        case 'min':
          return Math.min(toNum(argVals[0]), toNum(argVals[1]));
        case 'max':
          return Math.max(toNum(argVals[0]), toNum(argVals[1]));
        case 'sqrt':
          return Math.sqrt(Math.max(0, toNum(argVals[0])));
        case 'pow':
          return Math.pow(toNum(argVals[0]), toNum(argVals[1]));
        case 'round':
          return Math.round(toNum(argVals[0]));
      }

      // User-defined function
      const fn = rt.program.functions[expr.name];
      if (!fn) {
        throw new Error(`Fungsi '${expr.name}()' tidak ditemukan`);
      }
      const fnScope = new Map<string, Value>();
      fn.params.forEach((p, idx) => {
        fnScope.set(p.name, argVals[idx] ?? 0);
      });
      try {
        yield* execBlockGen(rt, [...scopes, fnScope], fn.body, depth + 1);
      } catch (sig) {
        if (sig instanceof ReturnSignal) return sig.value;
        throw sig;
      }
      return 0;
    }
  }
}

function* execStmtGen(
  rt: ArduinoRuntime,
  scopes: Array<Map<string, Value>>,
  stmt: Stmt,
  depth: number,
): Generator<VmYield, void, undefined> {
  rt.activeLine = stmt.line;
  yield { type: 'step', line: stmt.line };

  switch (stmt.kind) {
    case 'empty':
      return;
    case 'vardecl': {
      const val = stmt.init ? yield* evalExprGen(rt, scopes, stmt.init, depth) : 0;
      scopes[scopes.length - 1].set(stmt.name, val);
      return;
    }
    case 'block': {
      const inner = new Map<string, Value>();
      yield* execBlockGen(rt, [...scopes, inner], stmt.body, depth);
      return;
    }
    case 'expr': {
      yield* evalExprGen(rt, scopes, stmt.expr, depth);
      return;
    }
    case 'if': {
      const cond = yield* evalExprGen(rt, scopes, stmt.cond, depth);
      if (toBool(cond)) {
        yield* execStmtGen(rt, scopes, stmt.thenBranch, depth);
      } else if (stmt.elseBranch) {
        yield* execStmtGen(rt, scopes, stmt.elseBranch, depth);
      }
      return;
    }
    case 'while': {
      while (toBool(yield* evalExprGen(rt, scopes, stmt.cond, depth))) {
        try {
          yield* execStmtGen(rt, scopes, stmt.body, depth);
        } catch (sig) {
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ContinueSignal) continue;
          throw sig;
        }
      }
      return;
    }
    case 'dowhile': {
      do {
        try {
          yield* execStmtGen(rt, scopes, stmt.body, depth);
        } catch (sig) {
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ContinueSignal) continue;
          throw sig;
        }
      } while (toBool(yield* evalExprGen(rt, scopes, stmt.cond, depth)));
      return;
    }
    case 'for': {
      const loopScope = new Map<string, Value>();
      const nextScopes = [...scopes, loopScope];
      if (stmt.init) {
        yield* execStmtGen(rt, nextScopes, stmt.init, depth);
      }
      while (stmt.cond === null || toBool(yield* evalExprGen(rt, nextScopes, stmt.cond, depth))) {
        try {
          yield* execStmtGen(rt, nextScopes, stmt.body, depth);
        } catch (sig) {
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ContinueSignal) {
            // fall through to update
          } else {
            throw sig;
          }
        }
        if (stmt.update) {
          yield* evalExprGen(rt, nextScopes, stmt.update, depth);
        }
      }
      return;
    }
    case 'return': {
      const val = stmt.value ? yield* evalExprGen(rt, scopes, stmt.value, depth) : 0;
      throw new ReturnSignal(val);
    }
    case 'break':
      throw new BreakSignal();
    case 'continue':
      throw new ContinueSignal();
  }
}

function* execBlockGen(
  rt: ArduinoRuntime,
  scopes: Array<Map<string, Value>>,
  stmts: Stmt[],
  depth: number,
): Generator<VmYield, void, undefined> {
  for (const s of stmts) {
    yield* execStmtGen(rt, scopes, s, depth);
  }
}

function* buildRootGenerator(rt: ArduinoRuntime): Generator<VmYield, void, undefined> {
  // Initialize globals
  for (const g of rt.program.globals) {
    const val = g.init ? yield* evalExprGen(rt, [], g.init, 0) : 0;
    rt.globalsEnv.set(g.name, val);
  }

  // Run setup() once
  rt.phase = 'setup';
  const setupFn = rt.program.functions.setup;
  if (setupFn) {
    try {
      yield* execBlockGen(rt, [new Map()], setupFn.body, 1);
    } catch (sig) {
      if (!(sig instanceof ReturnSignal)) throw sig;
    }
  }

  // Run loop() continuously
  rt.phase = 'loop';
  const loopFn = rt.program.functions.loop;
  while (true) {
    if (loopFn) {
      try {
        yield* execBlockGen(rt, [new Map()], loopFn.body, 1);
      } catch (sig) {
        if (!(sig instanceof ReturnSignal)) throw sig;
      }
    }
    // Safety yield per loop iteration so an empty loop() never locks the browser
    yield { type: 'delay', ms: 10, line: loopFn?.line ?? 1 };
  }
}

/**
 * Advances Arduino runtime deterministically by dtMs milliseconds.
 * Safe against infinite loops via a per-tick instruction budget.
 */
export function stepArduinoRuntime(
  rt: ArduinoRuntime,
  dtMs: number,
  sensors: ArduinoSensorInputs,
): void {
  rt.sensorsRef = sensors;
  rt.txPulseMs = Math.max(0, rt.txPulseMs - dtMs);
  rt.rxPulseMs = Math.max(0, rt.rxPulseMs - dtMs);

  if (!rt.gen || rt.phase === 'error' || rt.phase === 'stopped') return;

  rt.elapsedMs += dtMs;
  if (rt.waitRemainingMs > 0) {
    rt.waitRemainingMs -= dtMs;
    if (rt.waitRemainingMs > 0) return;
  }

  const MAX_STEPS_PER_TICK = 260;
  let steps = 0;

  try {
    while (steps < MAX_STEPS_PER_TICK) {
      steps++;
      const res = rt.gen.next();
      if (res.done) {
        rt.phase = 'stopped';
        return;
      }
      if (res.value.type === 'delay') {
        rt.waitRemainingMs += res.value.ms;
        if (rt.waitRemainingMs > 0) return;
      }
    }
  } catch (err: unknown) {
    rt.phase = 'error';
    rt.runtimeError = err instanceof Error ? err.message : String(err);
    appendSerial(rt, `[RUNTIME ERROR L${rt.activeLine}] ${rt.runtimeError}`, true);
  }
}
