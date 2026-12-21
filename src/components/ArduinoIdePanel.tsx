import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CopyPlus,
  Cpu,
  Download,
  EyeOff,
  FileCode2,
  Maximize2,
  Minimize2,
  Pause,
  Pencil,
  Pin,
  PinOff,
  Play,
  RotateCcw,
  Save,
  Square,
  Terminal,
  Trash2,
} from 'lucide-react';
import { ARDUINO_PINOUT, ARDUINO_SKETCH_PRESETS } from '../sim/arduinoSketches';
import type { CompileDiagnostic } from '../sim/arduinoEngine';
import {
  MAX_SAVED_SKETCHES,
  sanitizeInoFilename,
  type SavedSketchFile,
} from '../sim/sketchStorage';
import type { ArduinoUiStatus } from '../three/RobotStage';

interface ArduinoIdePanelProps {
  open: boolean;
  pinned: boolean;
  onToggleOpen: () => void;
  onTogglePin: () => void;
  code: string;
  filename: string;
  selectedPresetId: string;
  savedSketches: SavedSketchFile[];
  isActiveSavedFile: boolean;
  onChangeCode: (next: string) => void;
  onRenameFilename: (nextName: string) => void;
  onSelectPreset: (presetId: string) => void;
  onDeleteSketch: (id: string) => void;
  onVerify: () => void;
  onUpload: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onDownload: () => void;
  onTogglePlay: () => void;
  onStopReset: () => void;
  onClearSerial: () => void;
  uploading: boolean;
  running: boolean;
  hasUploaded: boolean;
  hasUnsavedChanges: boolean;
  savedNotice: boolean;
  compileLogs: string[];
  compileOk: boolean | null;
  diagnostics: CompileDiagnostic[];
  arduinoStatus: ArduinoUiStatus | null;
  isFloating: boolean;
  onToggleFloating: () => void;
}

const ARDUINO_TYPES = new Set([
  'void', 'int', 'long', 'short', 'byte', 'uint8_t', 'uint16_t', 'int16_t',
  'uint32_t', 'int32_t', 'float', 'double', 'bool', 'boolean', 'char', 'String',
  'const', 'unsigned', 'signed', 'static',
]);
const ARDUINO_CONTROL = new Set(['if', 'else', 'for', 'while', 'do', 'return', 'break', 'continue', 'true', 'false']);
const ARDUINO_FUNCS = new Set([
  'setup', 'loop', 'pinMode', 'digitalWrite', 'digitalRead', 'analogWrite', 'analogRead',
  'delay', 'delayMicroseconds', 'millis', 'micros', 'pulseIn', 'constrain', 'map',
  'abs', 'min', 'max', 'sqrt', 'pow', 'round', 'Serial', 'begin', 'print', 'println',
]);
const ARDUINO_CONSTS = new Set([
  'HIGH', 'LOW', 'INPUT', 'OUTPUT', 'INPUT_PULLUP', 'LED_BUILTIN',
  'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'PI',
]);

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function highlightArduinoLine(line: string): string {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('#')) {
    return `<span class="text-[#c586c0]">${escapeHtml(line)}</span>`;
  }

  // Regex tokenizer for comments, strings, numbers, identifiers
  const tokenRe = /(\/\/.*$|"[^"\\]*(?:\\.[^"\\]*)*"|'[^'\\]*(?:\\.[^'\\]*)*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b)/g;
  let result = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(line)) !== null) {
    result += escapeHtml(line.slice(lastIndex, match.index));
    const tok = match[0];
    if (tok.startsWith('//')) {
      result += `<span class="text-[#6a877d] italic">${escapeHtml(tok)}</span>`;
    } else if (tok.startsWith('"') || tok.startsWith("'")) {
      result += `<span class="text-[#4ec9b0]">${escapeHtml(tok)}</span>`;
    } else if (/^\d/.test(tok)) {
      result += `<span class="text-[#b5cea8]">${escapeHtml(tok)}</span>`;
    } else if (ARDUINO_TYPES.has(tok)) {
      result += `<span class="text-[#00a8b0] font-medium">${escapeHtml(tok)}</span>`;
    } else if (ARDUINO_CONTROL.has(tok)) {
      result += `<span class="text-[#c586c0]">${escapeHtml(tok)}</span>`;
    } else if (ARDUINO_FUNCS.has(tok)) {
      result += `<span class="text-[#dcdcaa]">${escapeHtml(tok)}</span>`;
    } else if (ARDUINO_CONSTS.has(tok)) {
      result += `<span class="text-[#f59e0b]">${escapeHtml(tok)}</span>`;
    } else {
      result += escapeHtml(tok);
    }
    lastIndex = tokenRe.lastIndex;
  }

  result += escapeHtml(line.slice(lastIndex));
  return result || '&nbsp;';
}

const PINOUT_ROWS = [
  { nanoPin: 'D5 (~PWM)', pinNum: ARDUINO_PINOUT.ENA, target: 'L298N ENA', wire: '#f97316', role: 'Speed Kiri (0–255)' },
  { nanoPin: 'D7', pinNum: ARDUINO_PINOUT.IN1, target: 'L298N IN1', wire: '#eab308', role: 'Arah Kiri A (+)' },
  { nanoPin: 'D8', pinNum: ARDUINO_PINOUT.IN2, target: 'L298N IN2', wire: '#22c55e', role: 'Arah Kiri B (-)' },
  { nanoPin: 'D6 (~PWM)', pinNum: ARDUINO_PINOUT.ENB, target: 'L298N ENB', wire: '#22d3ee', role: 'Speed Kanan (0–255)' },
  { nanoPin: 'D9 (~PWM)', pinNum: ARDUINO_PINOUT.IN3, target: 'L298N IN3', wire: '#3b82f6', role: 'Arah Kanan A (+)' },
  { nanoPin: 'D10 (~PWM)', pinNum: ARDUINO_PINOUT.IN4, target: 'L298N IN4', wire: '#a855f7', role: 'Arah Kanan B (-)' },
  { nanoPin: 'D13 (LED)', pinNum: ARDUINO_PINOUT.LED_BUILTIN, target: 'Board LED L', wire: '#facc15', role: 'Built-in LED' },
  { nanoPin: 'D2 / D3', pinNum: ARDUINO_PINOUT.ECHO_LEFT, target: 'HC-SR04 Left', wire: '#38bdf8', role: 'Trig D2 · Echo D3' },
  { nanoPin: 'D4 / D11', pinNum: ARDUINO_PINOUT.ECHO_FRONT, target: 'HC-SR04 Front', wire: '#2dd4bf', role: 'Trig D4 · Echo D11' },
  { nanoPin: 'D12 / A0', pinNum: ARDUINO_PINOUT.ECHO_RIGHT, target: 'HC-SR04 Right', wire: '#818cf8', role: 'Trig D12 · Echo A0' },
];

export const ArduinoIdePanel: React.FC<ArduinoIdePanelProps> = ({
  open,
  pinned,
  onToggleOpen,
  onTogglePin,
  code,
  filename,
  selectedPresetId,
  savedSketches,
  isActiveSavedFile,
  onChangeCode,
  onRenameFilename,
  onSelectPreset,
  onDeleteSketch,
  onVerify,
  onUpload,
  onSave,
  onSaveAs,
  onDownload,
  onTogglePlay,
  onStopReset,
  onClearSerial,
  uploading,
  running,
  hasUploaded,
  hasUnsavedChanges,
  savedNotice,
  compileLogs,
  compileOk,
  diagnostics,
  arduinoStatus,
  isFloating,
  onToggleFloating,
}) => {
  const [bottomTab, setBottomTab] = useState<'output' | 'serial' | 'pinout'>('output');
  const [expanded, setExpanded] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(filename);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const highlightRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const serialEndRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const startRename = () => {
    setDraftName(filename);
    setEditingName(true);
    window.requestAnimationFrame(() => {
      const inp = nameInputRef.current;
      if (inp) {
        inp.focus();
        const dotIdx = inp.value.toLowerCase().lastIndexOf('.ino');
        inp.setSelectionRange(0, dotIdx > 0 ? dotIdx : inp.value.length);
      }
    });
  };

  const commitRename = () => {
    setEditingName(false);
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== filename) {
      onRenameFilename(trimmed);
    }
  };

  const lines = useMemo(() => code.split('\n'), [code]);
  const errorLines = useMemo(() => new Set(diagnostics.map((d) => d.line)), [diagnostics]);

  const highlightedLines = useMemo(() => lines.map((l) => highlightArduinoLine(l)), [lines]);

  const handleScrollSync = (e: React.UIEvent<HTMLTextAreaElement>) => {
    const { scrollTop, scrollLeft } = e.currentTarget;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = scrollTop;
      highlightRef.current.scrollLeft = scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      onSave();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = code.slice(0, start) + '  ' + code.slice(end);
      onChangeCode(next);
      window.requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + 2;
          textareaRef.current.selectionEnd = start + 2;
        }
      });
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={onToggleOpen}
        aria-label="Show Arduino IDE"
        data-testid="open-arduino-ide"
        className="pointer-events-auto flex items-center gap-2 rounded-xl bg-[#0D1A1E] border border-[#00979D]/60 px-3.5 py-2.5 text-xs font-medium text-[#5eead4] hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-lg"
      >
        <Cpu className="h-4 w-4 text-[#00c4cc]" />
        <span>Arduino IDE</span>
      </button>
    );
  }

  const activeLine = running && arduinoStatus && arduinoStatus.phase === 'loop' ? arduinoStatus.activeLine : -1;
  const serialEntries = arduinoStatus?.serialLog ?? [];

  return (
    <aside
      aria-label="Arduino IDE Code Editor"
      data-testid="arduino-ide-panel"
      className={`pointer-events-auto flex flex-col rounded-2xl overflow-hidden bg-[#0e1518] border border-[#00979D]/45 shadow-2xl transition-[width] duration-200 max-h-[54vh] md:max-h-full w-full ${
        expanded ? 'md:w-[620px] lg:w-[700px]' : 'md:w-[488px] lg:w-[552px]'
      }`}
    >
      {/* Arduino IDE 2.x Top Toolbar */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#142024] border-b border-[#00979D]/30 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          {/* Verify (Checkmark) */}
          <button
            type="button"
            onClick={() => {
              setBottomTab('output');
              onVerify();
            }}
            title="Verify / Compile sketch"
            aria-label="Verify Arduino Code"
            className="flex h-7 w-7 items-center justify-center rounded-full bg-[#00979D]/20 border border-[#00979D]/60 text-[#2dd4bf] hover:bg-[#00979D] hover:text-slate-950 transition-colors cursor-pointer shrink-0"
          >
            <Check className="h-3.5 w-3.5 stroke-[2.6]" />
          </button>

          {/* Upload (Right Arrow) */}
          <button
            type="button"
            onClick={() => {
              setBottomTab('output');
              onUpload();
            }}
            disabled={uploading}
            title="Upload to Arduino Nano & Run"
            aria-label="Upload Arduino Code to Robot"
            className={`flex h-7 items-center gap-1 px-2.5 rounded-full border text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
              uploading
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-300 cursor-wait'
                : 'bg-[#00979D] border-[#2dd4bf] text-slate-950 hover:bg-[#00b5bd]'
            }`}
          >
            <ArrowRight className="h-3.5 w-3.5 stroke-[2.6]" />
            <span>{uploading ? 'Uploading...' : 'Upload'}</span>
          </button>

          {/* Play / Pause */}
          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!hasUploaded || uploading}
            title={running ? 'Pause sketch execution' : 'Play / Resume sketch'}
            aria-label={running ? 'Pause Arduino Sketch' : 'Play Arduino Sketch'}
            className={`flex h-7 w-7 items-center justify-center rounded-md border transition-colors shrink-0 ${
              !hasUploaded || uploading
                ? 'bg-[#0a1215] border-white/10 text-slate-600 cursor-not-allowed'
                : running
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-300 hover:bg-amber-500/30 cursor-pointer'
                  : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300 hover:bg-emerald-500/30 cursor-pointer'
            }`}
          >
            {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>

          {/* Stop / Reset Board */}
          <button
            type="button"
            onClick={onStopReset}
            title="Stop motors & reset Arduino Nano"
            aria-label="Stop and Reset Arduino Board"
            className="flex h-7 w-7 items-center justify-center rounded-md bg-[#0a1215] border border-white/10 text-slate-300 hover:text-rose-300 hover:border-rose-400/40 transition-colors cursor-pointer shrink-0"
          >
            {running ? <Square className="h-3 w-3" /> : <RotateCcw className="h-3.5 w-3.5" />}
          </button>

          {/* Save Sketch (same filename overwrites, renamed filename creates new file, max 5) */}
          {(() => {
            const normalizedName = sanitizeInoFilename(filename).toLowerCase();
            const willOverwrite = savedSketches.some(
              (s) => s.filename.toLowerCase() === normalizedName,
            );
            const saveBlockedByLimit = !willOverwrite && savedSketches.length >= MAX_SAVED_SKETCHES;
            return (
              <button
                type="button"
                onClick={onSave}
                title={
                  saveBlockedByLimit
                    ? `Batas maksimal ${MAX_SAVED_SKETCHES} file tersimpan tercapai — hapus file dulu atau pakai nama yang sudah ada`
                    : willOverwrite
                      ? `Timpa file ${filename} (${savedSketches.length}/${MAX_SAVED_SKETCHES} slot · Ctrl+S)`
                      : `Simpan sebagai file baru ${filename} (${savedSketches.length}/${MAX_SAVED_SKETCHES} slot · Ctrl+S)`
                }
                aria-label="Save Arduino Sketch"
                data-testid="save-arduino-sketch"
                className={`relative flex h-7 items-center gap-1 px-2 rounded-md border text-[10.5px] font-medium transition-colors cursor-pointer shrink-0 ${
                  savedNotice
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                    : saveBlockedByLimit
                      ? 'bg-rose-500/15 border-rose-400/40 text-rose-200 hover:bg-rose-500/25'
                      : hasUnsavedChanges
                        ? 'bg-amber-500/15 border-amber-400/45 text-amber-200 hover:bg-amber-500/25'
                        : 'bg-[#0a1215] border-white/10 text-slate-300 hover:text-white hover:border-[#00979D]/50'
                }`}
              >
                {savedNotice ? <Check className="h-3 w-3" /> : <Save className="h-3 w-3" />}
                <span className="hidden sm:inline">{savedNotice ? 'Saved' : 'Save'}</span>
              </button>
            );
          })()}

          {/* Save As (always saves a new copy with auto-numbering if name matches, max 5 files) */}
          <button
            type="button"
            onClick={onSaveAs}
            title={
              savedSketches.length >= MAX_SAVED_SKETCHES
                ? `Batas maksimal ${MAX_SAVED_SKETCHES} file tersimpan tercapai — hapus salah satu file dulu`
                : `Simpan sebagai file baru (${savedSketches.length}/${MAX_SAVED_SKETCHES})`
            }
            aria-label="Save As New Arduino Sketch"
            data-testid="save-as-arduino-sketch"
            className={`flex h-7 items-center gap-1 px-2 rounded-md border text-[10.5px] font-medium transition-colors cursor-pointer shrink-0 ${
              savedSketches.length >= MAX_SAVED_SKETCHES
                ? 'bg-rose-500/15 border-rose-400/40 text-rose-200 hover:bg-rose-500/25'
                : 'bg-[#0a1215] border-white/10 text-slate-300 hover:text-[#5eead4] hover:border-[#00979D]/50'
            }`}
          >
            <CopyPlus className="h-3 w-3" />
            <span className="hidden sm:inline">Save As</span>
          </button>

          {/* Download .ino to local computer */}
          <button
            type="button"
            onClick={onDownload}
            title={`Download ${filename} ke komputer lokal`}
            aria-label="Download Arduino Sketch (.ino)"
            data-testid="download-arduino-sketch"
            className="flex h-7 items-center gap-1 px-2 rounded-md bg-[#0a1215] border border-white/10 text-[10.5px] font-mono text-cyan-300 hover:text-white hover:border-cyan-400/50 transition-colors cursor-pointer shrink-0"
          >
            <Download className="h-3 w-3" />
            <span className="hidden sm:inline">.ino</span>
          </button>

          {/* Board selector badge */}
          <div className="hidden xl:flex items-center gap-1 px-1.5 py-1 rounded-md bg-[#091114] border border-white/10 shrink-0" title="Arduino Nano (ATmega328P) · COM3">
            <Cpu className="h-3 w-3 text-[#00c4cc] shrink-0" />
          </div>
        </div>

        {/* Right Controls: Expand, Pin, Hide */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            aria-label={expanded ? 'Narrow Editor' : 'Widen Editor'}
            title={expanded ? 'Ukuran Normal' : 'Lebarkan Editor'}
            className="hidden md:flex p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
          >
            {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onTogglePin}
            aria-label={pinned ? 'Unpin Arduino IDE' : 'Pin Arduino IDE'}
            className={`p-1 rounded-md transition-colors cursor-pointer ${
              pinned ? 'bg-[#00979D]/25 text-[#2dd4bf]' : 'text-slate-400 hover:text-white hover:bg-white/5'
            }`}
          >
            {pinned ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onToggleOpen}
            aria-label="Hide Arduino IDE"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
          >
            <EyeOff className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Sketch Tab Strip (Editable Filename) + Saved/Template Picker + Delete + Float Toggle */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#0a1114] border-b border-white/10 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-t-md bg-[#0e1518] border-t-2 border-t-[#00979D] border-x border-white/10 text-[10.5px] font-mono text-slate-100 whitespace-nowrap shrink-0 max-w-[180px]">
            <FileCode2 className="h-3 w-3 text-[#2dd4bf] shrink-0" />
            {editingName ? (
              <input
                ref={nameInputRef}
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitRename();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setEditingName(false);
                  }
                }}
                aria-label="Ubah Nama File Sketch"
                data-testid="rename-sketch-input"
                className="w-[125px] bg-[#080f12] text-[#5eead4] border border-[#00979D] rounded px-1 py-0 text-[10.5px] font-mono focus:outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={startRename}
                title="Klik untuk ganti nama file sketch"
                aria-label="Rename Sketch File"
                data-testid="rename-sketch-trigger"
                className="flex items-center gap-1 text-left text-slate-100 hover:text-[#5eead4] transition-colors cursor-pointer min-w-0"
              >
                <span className="truncate">{filename}</span>
                <Pencil className="h-2.5 w-2.5 text-slate-500 hover:text-[#5eead4] shrink-0" />
              </button>
            )}
            {hasUnsavedChanges && !editingName && (
              <span
                title="Perubahan belum disimpan"
                className="h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0"
              />
            )}
          </div>

          <select
            aria-label="Pilih Contoh Sketch Arduino"
            data-testid="arduino-sketch-select"
            value={selectedPresetId}
            onChange={(e) => {
              setEditingName(false);
              onSelectPreset(e.target.value);
            }}
            className="flex-1 min-w-0 rounded-md bg-[#121d21] border border-white/15 px-2 py-0.5 text-[10px] font-mono text-slate-200 focus:outline-none focus:border-[#00979D] cursor-pointer"
          >
            {savedSketches.length > 0 && (
              <optgroup
                label={`File Tersimpan (${savedSketches.length}/${MAX_SAVED_SKETCHES})`}
                className="bg-[#0e1518] text-[#5eead4]"
              >
                {savedSketches.map((s) => (
                  <option key={s.id} value={s.id} className="bg-[#0e1518] text-slate-100">
                    {s.filename}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Template & Contoh" className="bg-[#0e1518] text-slate-400">
              {ARDUINO_SKETCH_PRESETS.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#0e1518] text-slate-100">
                  {p.name}
                </option>
              ))}
            </optgroup>
          </select>

          {isActiveSavedFile && (
            <button
              type="button"
              onClick={() => onDeleteSketch(selectedPresetId)}
              title={`Hapus file ${filename}`}
              aria-label="Delete Saved Sketch"
              data-testid="delete-arduino-sketch"
              className="flex h-6 w-6 items-center justify-center rounded-md bg-[#121d21] border border-white/15 text-slate-400 hover:text-rose-300 hover:border-rose-400/50 hover:bg-rose-500/15 transition-colors cursor-pointer shrink-0"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleFloating}
          title="Angkat robot untuk uji arah putar roda CW/CCW di udara"
          className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            isFloating
              ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300'
              : 'bg-[#121d21] border-white/15 text-slate-300 hover:text-white'
          }`}
        >
          {isFloating ? 'Float: ON' : 'Ground'}
        </button>
      </div>

      {/* Syntax-Highlighted Code Editor Body */}
      <div className="relative flex-1 min-h-[175px] flex overflow-hidden bg-[#0c1316]">
        {/* Line Numbers Gutter */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-10 shrink-0 overflow-hidden bg-[#090f12] border-r border-white/10 py-2 px-1 text-right font-mono text-[11.5px] leading-[1.55] select-none"
        >
          {lines.map((_, idx) => {
            const ln = idx + 1;
            const isErr = errorLines.has(ln);
            const isAct = ln === activeLine;
            return (
              <div
                key={ln}
                className={`pr-1.5 rounded-sm ${
                  isErr
                    ? 'bg-rose-500/25 text-rose-300 font-semibold'
                    : isAct
                      ? 'bg-[#00979D]/30 text-[#5eead4] font-semibold'
                      : 'text-slate-600'
                }`}
              >
                {ln}
              </div>
            );
          })}
        </div>

        {/* Highlighted Overlay + Transparent Editable Textarea */}
        <div className="relative flex-1 min-w-0 overflow-hidden">
          <pre
            ref={highlightRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 m-0 py-2 px-3 overflow-hidden font-mono [font-variant-ligatures:none] text-[11.5px] leading-[1.55] whitespace-pre"
          >
            {highlightedLines.map((html, idx) => {
              const ln = idx + 1;
              const isErr = errorLines.has(ln);
              const isAct = ln === activeLine;
              return (
                <div
                  key={ln}
                  className={
                    isErr
                      ? 'bg-rose-500/15 -mx-3 px-3'
                      : isAct
                        ? 'bg-[#00979D]/15 -mx-3 px-3'
                        : ''
                  }
                  dangerouslySetInnerHTML={{ __html: html }}
                />
              );
            })}
          </pre>

          <textarea
            ref={textareaRef}
            aria-label="Arduino Sketch Code Editor"
            data-testid="arduino-code-editor"
            value={code}
            onChange={(e) => onChangeCode(e.target.value)}
            onScroll={handleScrollSync}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            wrap="off"
            className="relative z-10 w-full h-full resize-none bg-transparent py-2 px-3 font-mono [font-variant-ligatures:none] text-[11.5px] leading-[1.55] text-transparent caret-[#5eead4] selection:bg-[#00979D]/40 focus:outline-none overflow-auto cyprox-scroll whitespace-pre"
          />
        </div>
      </div>

      {/* Bottom Dock: Output | Serial Monitor | Live Pinout */}
      <div className="h-[168px] shrink-0 flex flex-col border-t border-[#00979D]/30 bg-[#080d10]">
        {/* Dock Tab Bar */}
        <div className="flex items-center justify-between gap-2 px-2.5 py-1 bg-[#0f181c] border-b border-white/10 shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setBottomTab('output')}
              className={`px-2 py-0.5 rounded text-[10px] font-mono font-medium transition-colors cursor-pointer ${
                bottomTab === 'output'
                  ? 'bg-[#00979D]/25 text-[#5eead4] border border-[#00979D]/45'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              Output
            </button>
            <button
              type="button"
              onClick={() => setBottomTab('serial')}
              className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-medium transition-colors cursor-pointer ${
                bottomTab === 'serial'
                  ? 'bg-[#00979D]/25 text-[#5eead4] border border-[#00979D]/45'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <Terminal className="h-3 w-3" />
              <span>Serial Monitor</span>
              {serialEntries.length > 0 && (
                <span className="text-[9px] text-amber-300">({serialEntries.length})</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setBottomTab('pinout')}
              className={`px-2 py-0.5 rounded text-[10px] font-mono font-medium transition-colors cursor-pointer ${
                bottomTab === 'pinout'
                  ? 'bg-[#00979D]/25 text-[#5eead4] border border-[#00979D]/45'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              Pinout &amp; Wiring
            </button>
          </div>

          <div className="flex items-center gap-2 text-[10px] font-mono">
            {bottomTab === 'serial' && (
              <button
                type="button"
                onClick={onClearSerial}
                aria-label="Clear Serial Monitor"
                className="flex items-center gap-1 text-slate-400 hover:text-rose-300 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                <span>Clear</span>
              </button>
            )}
            <span
              className={
                running
                  ? 'text-emerald-400'
                  : arduinoStatus?.phase === 'error'
                    ? 'text-rose-400'
                    : 'text-slate-500'
              }
            >
              {uploading
                ? 'Flashing...'
                : running
                  ? `RUN ${((arduinoStatus?.elapsedMs ?? 0) / 1000).toFixed(1)}s`
                  : compileOk === false
                    ? 'Compile Error'
                    : hasUploaded
                      ? 'Paused'
                      : 'Ready'}
            </span>
          </div>
        </div>

        {/* Dock Content */}
        <div className="flex-1 min-h-0 overflow-y-auto cyprox-scroll p-2 font-mono text-[10.5px] leading-relaxed">
          {bottomTab === 'output' && (
            <div className="space-y-0.5" data-testid="arduino-compile-output">
              {compileLogs.map((line, i) => (
                <div
                  key={i}
                  className={
                    line.includes('error') || line.includes('exit status 1')
                      ? 'text-rose-400'
                      : line.includes('Done uploading') || line.includes('Sketch uses')
                        ? 'text-emerald-300'
                        : 'text-slate-400'
                  }
                >
                  {line}
                </div>
              ))}
            </div>
          )}

          {bottomTab === 'serial' && (
            <div className="space-y-0.5" data-testid="arduino-serial-monitor">
              {serialEntries.length === 0 ? (
                <div className="text-slate-500">
                  9600 baud — Upload sketch untuk melihat output Serial.println() secara langsung...
                </div>
              ) : (
                serialEntries.map((entry) => (
                  <div key={entry.id} className="flex gap-2">
                    <span className="text-slate-600 shrink-0 tabular-nums">
                      {(entry.tMs / 1000).toFixed(2)}s
                    </span>
                    <span className="text-cyan-200 break-all">{entry.text}</span>
                  </div>
                ))
              )}
              <div ref={serialEndRef} />
            </div>
          )}

          {bottomTab === 'pinout' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1" data-testid="arduino-pinout-table">
              {PINOUT_ROWS.map((row) => {
                const dig = arduinoStatus?.pins.digital[row.pinNum] ?? 0;
                const pwm = arduinoStatus?.pins.pwm[row.pinNum];
                const isHigh = pwm !== null && pwm !== undefined ? pwm > 0 : dig === 1;
                return (
                  <div
                    key={row.nanoPin}
                    className="flex items-center justify-between gap-1.5 rounded bg-[#0d171b] border border-white/10 px-2 py-0.5 text-[9.5px]"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: row.wire }}
                      />
                      <span className="text-slate-200 font-semibold whitespace-nowrap">
                        {row.nanoPin}
                      </span>
                      <span className="text-slate-500 truncate">→ {row.target}</span>
                    </div>
                    <span
                      className={`text-[9.5px] font-semibold tabular-nums shrink-0 ${
                        isHigh ? 'text-emerald-300' : 'text-slate-500'
                      }`}
                    >
                      {pwm !== null && pwm !== undefined ? `PWM:${pwm}` : dig ? 'HIGH' : 'LOW'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
