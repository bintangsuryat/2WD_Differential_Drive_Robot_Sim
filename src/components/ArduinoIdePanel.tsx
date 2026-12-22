import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Blocks,
  Check,
  Code2,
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
  SlidersHorizontal,
  Square,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  ARDUINO_SKETCH_PRESETS,
  AVAILABLE_NANO_PINS,
  DEFAULT_ARDUINO_PINOUT,
  formatNanoPinLabel,
  formatNanoPinShort,
  isSamePinout,
  validatePinoutConfig,
  type ArduinoPinoutConfig,
} from '../sim/arduinoSketches';
import type { CompileDiagnostic } from '../sim/arduinoEngine';
import {
  MAX_SAVED_SKETCHES,
  sanitizeInoFilename,
  type SavedSketchFile,
} from '../sim/sketchStorage';
import type { ScratchWorkspace } from '../sim/scratchBlocks';
import type { ArduinoUiStatus } from '../three/RobotStage';
import { ScratchBlockEditor } from './ScratchBlockEditor';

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
  pinout: ArduinoPinoutConfig;
  onApplyPinout: (next: ArduinoPinoutConfig) => void;
  editorMode: 'code' | 'blocks';
  onChangeEditorMode: (mode: 'code' | 'blocks') => void;
  scratchWorkspace: ScratchWorkspace;
  onChangeScratchWorkspace: (ws: ScratchWorkspace) => void;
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

function buildPinoutRows(pinout: ArduinoPinoutConfig) {
  return [
    { nanoPin: formatNanoPinLabel(pinout.ENA), pinNum: pinout.ENA, target: 'L298N ENA', wire: '#f97316' },
    { nanoPin: formatNanoPinLabel(pinout.IN1), pinNum: pinout.IN1, target: 'L298N IN1', wire: '#eab308' },
    { nanoPin: formatNanoPinLabel(pinout.IN2), pinNum: pinout.IN2, target: 'L298N IN2', wire: '#22c55e' },
    { nanoPin: formatNanoPinLabel(pinout.ENB), pinNum: pinout.ENB, target: 'L298N ENB', wire: '#22d3ee' },
    { nanoPin: formatNanoPinLabel(pinout.IN3), pinNum: pinout.IN3, target: 'L298N IN3', wire: '#3b82f6' },
    { nanoPin: formatNanoPinLabel(pinout.IN4), pinNum: pinout.IN4, target: 'L298N IN4', wire: '#a855f7' },
    { nanoPin: formatNanoPinLabel(pinout.LED_BUILTIN), pinNum: pinout.LED_BUILTIN, target: 'Board LED L', wire: '#facc15' },
    {
      nanoPin: `${formatNanoPinShort(pinout.TRIG_LEFT)} / ${formatNanoPinShort(pinout.ECHO_LEFT)}`,
      pinNum: pinout.ECHO_LEFT,
      target: 'HC-SR04 Left',
      wire: '#38bdf8',
    },
    {
      nanoPin: `${formatNanoPinShort(pinout.TRIG_FRONT)} / ${formatNanoPinShort(pinout.ECHO_FRONT)}`,
      pinNum: pinout.ECHO_FRONT,
      target: 'HC-SR04 Front',
      wire: '#2dd4bf',
    },
    {
      nanoPin: `${formatNanoPinShort(pinout.TRIG_RIGHT)} / ${formatNanoPinShort(pinout.ECHO_RIGHT)}`,
      pinNum: pinout.ECHO_RIGHT,
      target: 'HC-SR04 Right',
      wire: '#818cf8',
    },
  ];
}

const SINGLE_PIN_EDIT_FIELDS: Array<{
  key: keyof ArduinoPinoutConfig;
  target: string;
  wire: string;
}> = [
  { key: 'ENA', target: 'L298N ENA', wire: '#f97316' },
  { key: 'IN1', target: 'L298N IN1', wire: '#eab308' },
  { key: 'IN2', target: 'L298N IN2', wire: '#22c55e' },
  { key: 'ENB', target: 'L298N ENB', wire: '#22d3ee' },
  { key: 'IN3', target: 'L298N IN3', wire: '#3b82f6' },
  { key: 'IN4', target: 'L298N IN4', wire: '#a855f7' },
  { key: 'LED_BUILTIN', target: 'Board LED L', wire: '#facc15' },
];

const SENSOR_PAIR_EDIT_FIELDS: Array<{
  label: string;
  trigKey: keyof ArduinoPinoutConfig;
  echoKey: keyof ArduinoPinoutConfig;
  wire: string;
}> = [
  { label: 'HC-SR04 Left', trigKey: 'TRIG_LEFT', echoKey: 'ECHO_LEFT', wire: '#38bdf8' },
  { label: 'HC-SR04 Front', trigKey: 'TRIG_FRONT', echoKey: 'ECHO_FRONT', wire: '#2dd4bf' },
  { label: 'HC-SR04 Right', trigKey: 'TRIG_RIGHT', echoKey: 'ECHO_RIGHT', wire: '#818cf8' },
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
  pinout,
  onApplyPinout,
  editorMode,
  onChangeEditorMode,
  scratchWorkspace,
  onChangeScratchWorkspace,
  isFloating,
  onToggleFloating,
}) => {
  const [bottomTab, setBottomTab] = useState<'output' | 'serial' | 'pinout'>('output');
  const [expanded, setExpanded] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(filename);
  const [editingPinout, setEditingPinout] = useState(false);
  const [draftPinout, setDraftPinout] = useState<ArduinoPinoutConfig>(pinout);

  const isCustomPinout = useMemo(() => !isSamePinout(pinout, DEFAULT_ARDUINO_PINOUT), [pinout]);
  const pinoutRows = useMemo(() => buildPinoutRows(pinout), [pinout]);
  const draftValidation = useMemo(() => validatePinoutConfig(draftPinout), [draftPinout]);

  const openPinoutEditor = () => {
    setDraftPinout({ ...pinout });
    setEditingPinout(true);
  };

  const applyDraftPinout = () => {
    if (!draftValidation.valid) return;
    onApplyPinout(draftPinout);
    setEditingPinout(false);
  };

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

  const jumpToLine = (lineNum: number) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const targetIdx = Math.max(0, Math.min(lines.length - 1, lineNum - 1));
    let charOffset = 0;
    for (let i = 0; i < targetIdx; i++) {
      charOffset += lines[i].length + 1;
    }
    const lineEnd = charOffset + lines[targetIdx].length;
    ta.focus();
    ta.setSelectionRange(charOffset, lineEnd);
    const lineHeight = 11.5 * 1.55;
    ta.scrollTop = Math.max(0, targetIdx * lineHeight - ta.clientHeight * 0.35);
    if (highlightRef.current) highlightRef.current.scrollTop = ta.scrollTop;
    if (gutterRef.current) gutterRef.current.scrollTop = ta.scrollTop;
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
        expanded ? 'md:w-[620px] lg:w-[700px]' : 'md:w-[488px] lg:w-[518px]'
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

      {/* Sketch Tab Strip (Editable Filename) + Saved/Template Picker + Mode Switcher + Float Toggle */}
      <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-[#0a1114] border-b border-white/10 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-t-md bg-[#0e1518] border-t-2 border-t-[#00979D] border-x border-white/10 text-[10.5px] font-mono text-slate-100 whitespace-nowrap shrink-0 max-w-[148px]">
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
                className="w-[105px] bg-[#080f12] text-[#5eead4] border border-[#00979D] rounded px-1 py-0 text-[10.5px] font-mono focus:outline-none"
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

          {editorMode === 'code' && (
            <>
              <select
                aria-label="Pilih Contoh Sketch Arduino"
                data-testid="arduino-sketch-select"
                value={selectedPresetId}
                onChange={(e) => {
                  setEditingName(false);
                  onSelectPreset(e.target.value);
                }}
                className="flex-1 min-w-0 rounded-md bg-[#121d21] border border-white/15 px-1.5 py-0.5 text-[10px] font-mono text-slate-200 focus:outline-none focus:border-[#00979D] cursor-pointer"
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
            </>
          )}
          {editorMode === 'blocks' && (
            <span className="hidden sm:inline-flex flex-1 min-w-0 truncate text-[9.5px] font-mono text-slate-400 px-1">
              Scratch Blocks → Auto C++
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Code vs Scratch Blocks Switcher */}
          <div
            role="group"
            aria-label="Mode Editor Pemrograman"
            className="flex items-center rounded-md bg-[#121d21] border border-white/15 p-0.5 shrink-0"
          >
            <button
              type="button"
              data-testid="ide-mode-code"
              onClick={() => onChangeEditorMode('code')}
              title="Editor Kode C++ Arduino (.ino)"
              className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[9.5px] font-medium transition-colors cursor-pointer ${
                editorMode === 'code'
                  ? 'bg-[#00979D] text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Code2 className="h-2.5 w-2.5" />
              <span>Code</span>
            </button>
            <button
              type="button"
              data-testid="ide-mode-blocks"
              onClick={() => onChangeEditorMode('blocks')}
              title="Block Programming gaya Scratch"
              className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[9.5px] font-medium transition-colors cursor-pointer ${
                editorMode === 'blocks'
                  ? 'bg-[#2563eb] text-white font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Blocks className="h-2.5 w-2.5" />
              <span>Blocks</span>
            </button>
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
      </div>

      {/* Main Editor Body: Scratch Block Workspace OR Syntax-Highlighted Code Editor */}
      {editorMode === 'blocks' ? (
        <ScratchBlockEditor
          workspace={scratchWorkspace}
          onChangeWorkspace={onChangeScratchWorkspace}
        />
      ) : (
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
      )}

      {/* Bottom Dock: Output | Serial Monitor | Live Pinout */}
      <div
        className={`shrink-0 flex flex-col border-t border-[#00979D]/30 bg-[#080d10] transition-[height] duration-150 ${
          bottomTab === 'pinout' ? (editingPinout ? 'h-[244px]' : 'h-[208px]') : 'h-[168px]'
        }`}
      >
        {/* Dock Tab Bar */}
        <div className="flex items-center justify-between gap-2 px-2.5 py-1 bg-[#0f181c] border-b border-white/10 shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setBottomTab('output')}
              className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-medium transition-colors cursor-pointer ${
                bottomTab === 'output'
                  ? 'bg-[#00979D]/25 text-[#5eead4] border border-[#00979D]/45'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <span>Output</span>
              {diagnostics.length > 0 && (
                <span className="text-[9px] font-semibold text-rose-400">({diagnostics.length})</span>
              )}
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
                  : arduinoStatus?.phase === 'error' || compileOk === false
                    ? 'text-rose-400'
                    : 'text-slate-500'
              }
            >
              {uploading
                ? 'Flashing...'
                : arduinoStatus?.phase === 'error'
                  ? 'Runtime Error'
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
              {compileLogs.map((line, i) => {
                const lineMatch = /:(\d+):\s*(?:error|warning):/.exec(line);
                const targetLine = lineMatch ? Number(lineMatch[1]) : null;
                const isError =
                  line.includes(': error:') ||
                  line.includes('exit status 1') ||
                  line.startsWith('Compilation error:');
                const isWarning = line.includes(': warning:');
                const isSuccess =
                  line.includes('Done uploading') || line.includes('Sketch uses');
                const cls = isError
                  ? 'text-rose-400'
                  : isWarning
                    ? 'text-amber-300'
                    : isSuccess
                      ? 'text-emerald-300'
                      : 'text-slate-400';

                if (targetLine !== null) {
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => jumpToLine(targetLine)}
                      title={`Lompat ke baris ${targetLine}`}
                      className={`block w-full text-left hover:underline cursor-pointer ${cls}`}
                    >
                      {line}
                    </button>
                  );
                }

                return (
                  <div key={i} className={cls}>
                    {line}
                  </div>
                );
              })}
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
            <div className="space-y-1.5" data-testid="arduino-pinout-table">
              {/* Compact Wiring Mode Toolbar */}
              <div className="flex items-center justify-between gap-2 pb-1 border-b border-white/10">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border ${
                      isCustomPinout
                        ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                        : 'bg-[#00979D]/15 border-[#00979D]/40 text-[#5eead4]'
                    }`}
                  >
                    {isCustomPinout ? 'Custom Wiring' : 'Default Wiring'}
                  </span>
                </div>

                {!editingPinout ? (
                  <button
                    type="button"
                    onClick={openPinoutEditor}
                    data-testid="edit-pinout-btn"
                    className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#121d21] border border-white/15 text-[9.5px] text-slate-200 hover:border-[#00979D]/60 hover:text-[#5eead4] transition-colors cursor-pointer"
                  >
                    <SlidersHorizontal className="h-2.5 w-2.5" />
                    <span>Custom Pin</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setDraftPinout({ ...DEFAULT_ARDUINO_PINOUT })}
                      data-testid="reset-pinout-default-btn"
                      title="Kembalikan ke wiring default"
                      className="px-1.5 py-0.5 rounded bg-[#121d21] border border-white/15 text-[9.5px] text-slate-300 hover:text-white hover:border-white/30 transition-colors cursor-pointer"
                    >
                      Default
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingPinout(false)}
                      className="px-1.5 py-0.5 rounded bg-[#121d21] border border-white/15 text-[9.5px] text-slate-400 hover:text-white transition-colors cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={applyDraftPinout}
                      disabled={!draftValidation.valid}
                      data-testid="apply-pinout-btn"
                      className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[9.5px] font-semibold transition-colors ${
                        draftValidation.valid
                          ? 'bg-[#00979D] border-[#2dd4bf] text-slate-950 hover:bg-[#00b5bd] cursor-pointer'
                          : 'bg-rose-500/15 border-rose-400/30 text-rose-300/70 cursor-not-allowed'
                      }`}
                    >
                      <Check className="h-2.5 w-2.5 stroke-[2.6]" />
                      <span>Apply</span>
                    </button>
                  </div>
                )}
              </div>

              {!editingPinout ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                  {pinoutRows.map((row) => {
                    const dig = arduinoStatus?.pins.digital[row.pinNum] ?? 0;
                    const pwm = arduinoStatus?.pins.pwm[row.pinNum];
                    const isHigh = pwm !== null && pwm !== undefined ? pwm > 0 : dig === 1;
                    return (
                      <div
                        key={row.target}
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
              ) : (
                <div className="space-y-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {SINGLE_PIN_EDIT_FIELDS.map((field) => {
                      const hasConflict = draftValidation.duplicateKeys.has(field.key);
                      const isNonPwmEnable =
                        (field.key === 'ENA' || field.key === 'ENB') &&
                        ![3, 5, 6, 9, 10, 11].includes(draftPinout[field.key]);
                      return (
                        <label
                          key={field.key}
                          className={`flex items-center justify-between gap-1 rounded border px-1.5 py-0.5 text-[9.5px] ${
                            hasConflict
                              ? 'bg-rose-500/15 border-rose-400/60'
                              : isNonPwmEnable
                                ? 'bg-amber-500/10 border-amber-400/45'
                                : 'bg-[#0d171b] border-white/10'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0 truncate text-slate-200">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: field.wire }}
                            />
                            <span className="truncate">{field.target}</span>
                          </span>
                          <select
                            aria-label={`Pin ${field.target}`}
                            data-testid={`pin-select-${field.key}`}
                            value={draftPinout[field.key]}
                            onChange={(e) =>
                              setDraftPinout((prev) => ({
                                ...prev,
                                [field.key]: Number(e.target.value),
                              }))
                            }
                            className="w-[92px] rounded bg-[#081014] border border-white/15 px-1 py-0 text-[9.5px] font-mono text-[#5eead4] focus:outline-none focus:border-[#00979D] cursor-pointer shrink-0"
                          >
                            {AVAILABLE_NANO_PINS.map((opt) => (
                              <option key={opt.value} value={opt.value} className="bg-[#0e1518] text-slate-100">
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      );
                    })}

                    {SENSOR_PAIR_EDIT_FIELDS.map((pair) => {
                      const trigConflict = draftValidation.duplicateKeys.has(pair.trigKey);
                      const echoConflict = draftValidation.duplicateKeys.has(pair.echoKey);
                      return (
                        <div
                          key={pair.label}
                          className={`flex items-center justify-between gap-1 rounded border px-1.5 py-0.5 text-[9.5px] ${
                            trigConflict || echoConflict
                              ? 'bg-rose-500/15 border-rose-400/60'
                              : 'bg-[#0d171b] border-white/10'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0 truncate text-slate-200">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: pair.wire }}
                            />
                            <span className="truncate">{pair.label}</span>
                          </span>
                          <span className="flex items-center gap-0.5 shrink-0">
                            <select
                              aria-label={`Pin ${pair.label} Trig`}
                              data-testid={`pin-select-${pair.trigKey}`}
                              value={draftPinout[pair.trigKey]}
                              onChange={(e) =>
                                setDraftPinout((prev) => ({
                                  ...prev,
                                  [pair.trigKey]: Number(e.target.value),
                                }))
                              }
                              className={`rounded bg-[#081014] border px-0.5 py-0 text-[9px] font-mono text-[#5eead4] focus:outline-none focus:border-[#00979D] cursor-pointer ${
                                trigConflict ? 'border-rose-400 text-rose-300' : 'border-white/15'
                              }`}
                            >
                              {AVAILABLE_NANO_PINS.map((opt) => (
                                <option key={opt.value} value={opt.value} className="bg-[#0e1518] text-slate-100">
                                  T:{opt.shortLabel}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label={`Pin ${pair.label} Echo`}
                              data-testid={`pin-select-${pair.echoKey}`}
                              value={draftPinout[pair.echoKey]}
                              onChange={(e) =>
                                setDraftPinout((prev) => ({
                                  ...prev,
                                  [pair.echoKey]: Number(e.target.value),
                                }))
                              }
                              className={`rounded bg-[#081014] border px-0.5 py-0 text-[9px] font-mono text-[#5eead4] focus:outline-none focus:border-[#00979D] cursor-pointer ${
                                echoConflict ? 'border-rose-400 text-rose-300' : 'border-white/15'
                              }`}
                            >
                              {AVAILABLE_NANO_PINS.map((opt) => (
                                <option key={opt.value} value={opt.value} className="bg-[#0e1518] text-slate-100">
                                  E:{opt.shortLabel}
                                </option>
                              ))}
                            </select>
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {draftValidation.errors.length > 0 && (
                    <div
                      data-testid="pinout-validation-error"
                      className="text-[9.5px] text-rose-400 leading-snug"
                    >
                      {draftValidation.errors.join(' · ')}
                    </div>
                  )}
                  {draftValidation.errors.length === 0 && draftValidation.warnings.length > 0 && (
                    <div className="text-[9.5px] text-amber-300 leading-snug">
                      Catatan: {draftValidation.warnings.join(' · ')}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
