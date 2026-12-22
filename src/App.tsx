import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  Compass,
  Cpu,
  Eraser,
  Eye,
  EyeOff,
  Layers,
  Radio,
  RotateCcw,
  Video,
} from 'lucide-react';
import { ArduinoIdePanel } from './components/ArduinoIdePanel';
import { ControlPanel } from './components/ControlPanel';
import { TelemetryPanel } from './components/TelemetryPanel';
import { ViewCube } from './components/ViewCube';
import { WaypointToolbar } from './components/WaypointToolbar';
import {
  compileArduinoSketch,
  createArduinoRuntime,
  type ArduinoRuntime,
  type CompileDiagnostic,
} from './sim/arduinoEngine';
import {
  ARDUINO_SKETCH_PRESETS,
  DEFAULT_ARDUINO_PINOUT,
  formatNanoPinShort,
  getPresetWithPinout,
  isSamePinout,
  loadPinoutFromStorage,
  rewriteSketchPinDefines,
  savePinoutToStorage,
  type ArduinoPinoutConfig,
} from './sim/arduinoSketches';
import {
  MAX_SAVED_SKETCHES,
  loadUserSketches,
  persistUserSketches,
  removeUserSketch,
  sanitizeInoFilename,
  saveAsUserSketch,
  upsertUserSketch,
  type SavedSketchFile,
} from './sim/sketchStorage';
import {
  generateArduinoFromBlocks,
  loadScratchWorkspaceFromStorage,
  saveScratchWorkspaceToStorage,
  type ScratchWorkspace,
} from './sim/scratchBlocks';
import { DEFAULT_ARENA_OBSTACLES, DEFAULT_WALL_FOLLOWER_CONFIG } from './sim/sensors';
import type {
  ControlMode,
  RobotTelemetry,
  TelemetrySample,
  ViewPreset,
  WallFollowerConfig,
  Waypoint,
} from './sim/types';
import {
  RobotStage,
  type ArduinoUiStatus,
  type SimulationCommandRef,
  type StageActions,
} from './three/RobotStage';

const INITIAL_TELEMETRY: RobotTelemetry = {
  pose: { x: 0, y: 0, theta: 0 },
  odometryPose: { x: 0, y: 0, theta: 0 },
  vLinear: 0,
  omega: 0,
  vLeft: 0,
  vRight: 0,
  omegaLeft: 0,
  omegaRight: 0,
  wheelAngleLeft: 0,
  wheelAngleRight: 0,
  ticksLeft: 0,
  ticksRight: 0,
  l298n: {
    enaPwm: 0,
    enbPwm: 0,
    in1: false,
    in2: false,
    in3: false,
    in4: false,
    leftSignedPwm: 0,
    rightSignedPwm: 0,
  },
  sensors: {
    left: { id: 'left', label: 'HC-SR04 Left (+45°)', mountAngleDeg: 45, distanceCm: 150, hitX: null, hitY: null, inAlert: false },
    front: { id: 'front', label: 'HC-SR04 Front (0°)', mountAngleDeg: 0, distanceCm: 140, hitX: null, hitY: null, inAlert: false },
    right: { id: 'right', label: 'HC-SR04 Right (-45°)', mountAngleDeg: -45, distanceCm: 150, hitX: null, hitY: null, inAlert: false },
  },
  waypointIndex: 0,
  totalWaypoints: 0,
  waypointStatus: 'idle',
  timestamp: 0,
};

export default function App() {
  // Panel visibility & pin states (start collapsed on mobile <768px so 3D stage is 100% unobstructed)
  const isDesktopInitial = typeof window !== 'undefined' ? window.innerWidth >= 768 : true;
  const [driveOpen, setDriveOpen] = useState(isDesktopInitial);
  const [drivePinned, setDrivePinned] = useState(true);
  const [telemetryOpen, setTelemetryOpen] = useState(isDesktopInitial);
  const [telemetryPinned, setTelemetryPinned] = useState(true);

  // Simulation controls state
  const [controlMode, setControlMode] = useState<ControlMode>('joystick');
  const [maxPwm, setMaxPwm] = useState(200);
  const [useDirectPwm, setUseDirectPwm] = useState(false);
  const [directPwmLeft, setDirectPwmLeft] = useState(0);
  const [directPwmRight, setDirectPwmRight] = useState(0);
  const [targetSpeedFraction, setTargetSpeedFraction] = useState(0.5);
  const [targetThetaDeg, setTargetThetaDeg] = useState(0);

  const [isFloating, setIsFloating] = useState(false);
  const [showTrajectory, setShowTrajectory] = useState(true);
  const [showSensors, setShowSensors] = useState(true);
  const [showObstacles, setShowObstacles] = useState(true);
  const [followRobot, setFollowRobot] = useState(true);
  const [autoOrbit, setAutoOrbit] = useState(false);

  const [waypoints, setWaypoints] = useState<Waypoint[]>([]);
  const [waypointRunning, setWaypointRunning] = useState(false);
  const [placingWaypoint, setPlacingWaypoint] = useState(false);
  const [wallFollowerConfig, setWallFollowerConfig] = useState<WallFollowerConfig>(
    DEFAULT_WALL_FOLLOWER_CONFIG,
  );

  const [telemetry, setTelemetry] = useState<RobotTelemetry>(INITIAL_TELEMETRY);
  const [samples, setSamples] = useState<TelemetrySample[]>([]);

  // Arduino Nano IDE & RnD mode state (default: clean built-in '0. Sketch Kosong' template)
  const defaultPreset =
    ARDUINO_SKETCH_PRESETS.find((p) => p.id === 'blank_l298n') ?? ARDUINO_SKETCH_PRESETS[0];

  const [arduinoPinout, setArduinoPinout] = useState<ArduinoPinoutConfig>(() =>
    loadPinoutFromStorage(),
  );
  const [arduinoEditorMode, setArduinoEditorMode] = useState<'code' | 'blocks'>('code');
  const [scratchWorkspace, setScratchWorkspace] = useState<ScratchWorkspace>(() =>
    loadScratchWorkspaceFromStorage(),
  );
  const [savedSketches, setSavedSketches] = useState<SavedSketchFile[]>(() => loadUserSketches());
  const [arduinoOpen, setArduinoOpen] = useState(true);
  const [arduinoPinned, setArduinoPinned] = useState(true);
  const [arduinoPresetId, setArduinoPresetId] = useState(defaultPreset.id);
  const [arduinoCode, setArduinoCode] = useState(() =>
    rewriteSketchPinDefines(defaultPreset.code, loadPinoutFromStorage()),
  );
  const [arduinoFilename, setArduinoFilename] = useState(defaultPreset.filename);
  const [savedArduinoCode, setSavedArduinoCode] = useState(() =>
    rewriteSketchPinDefines(defaultPreset.code, loadPinoutFromStorage()),
  );
  const [savedArduinoFilename, setSavedArduinoFilename] = useState(defaultPreset.filename);
  const [arduinoSavedNotice, setArduinoSavedNotice] = useState(false);
  const [arduinoRunning, setArduinoRunning] = useState(false);
  const [arduinoHasUploaded, setArduinoHasUploaded] = useState(false);
  const [arduinoUploading, setArduinoUploading] = useState(false);
  const [arduinoCompileLogs, setArduinoCompileLogs] = useState<string[]>([
    'Arduino Nano (ATmega328P) ready on COM3.',
    `Loaded default template: ${defaultPreset.filename}.`,
    'Click filename to rename, Save to add to list, or .ino to download.',
  ]);
  const [arduinoCompileOk, setArduinoCompileOk] = useState<boolean | null>(null);
  const [arduinoDiagnostics, setArduinoDiagnostics] = useState<CompileDiagnostic[]>([]);
  const [arduinoStatus, setArduinoStatus] = useState<ArduinoUiStatus | null>(null);

  const arduinoRuntimeRef = useRef<ArduinoRuntime | null>(null);
  const prevControlModeRef = useRef<Exclude<ControlMode, 'rnd'>>('joystick');
  const uploadTimerRef = useRef<number | null>(null);
  const savedNoticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (uploadTimerRef.current !== null) {
        window.clearTimeout(uploadTimerRef.current);
      }
      if (savedNoticeTimerRef.current !== null) {
        window.clearTimeout(savedNoticeTimerRef.current);
      }
    };
  }, []);

  const cubeElementsRef = useRef<Set<HTMLDivElement>>(new Set());
  const handleCubeRef = useCallback((el: HTMLDivElement | null) => {
    for (const node of cubeElementsRef.current) {
      if (!node.isConnected) cubeElementsRef.current.delete(node);
    }
    if (el) cubeElementsRef.current.add(el);
  }, []);
  const stageActionsRef = useRef<StageActions | null>(null);

  const simRef = useRef<SimulationCommandRef>({
    controlMode: 'joystick',
    joystickX: 0,
    joystickY: 0,
    maxPwm: 200,
    targetSpeedFraction: 0.5,
    targetThetaDeg: 0,
    directPwmLeft: 0,
    directPwmRight: 0,
    useDirectPwm: false,
    isFloating: false,
    showTrajectory: true,
    showSensors: true,
    showObstacles: true,
    followRobot: true,
    waypoints: [],
    waypointRunning: false,
    placingWaypoint: false,
    obstacles: DEFAULT_ARENA_OBSTACLES,
    wallFollower: DEFAULT_WALL_FOLLOWER_CONFIG,
    autoOrbit: false,
    arduinoRuntime: null,
    arduinoRunning: false,
    arduinoPinout: DEFAULT_ARDUINO_PINOUT,
  });

  // Sync reactive UI state to mutable simulation ref
  simRef.current.controlMode = controlMode;
  simRef.current.maxPwm = maxPwm;
  simRef.current.targetSpeedFraction = targetSpeedFraction;
  simRef.current.targetThetaDeg = targetThetaDeg;
  simRef.current.directPwmLeft = directPwmLeft;
  simRef.current.directPwmRight = directPwmRight;
  simRef.current.useDirectPwm = useDirectPwm;
  simRef.current.isFloating = isFloating;
  simRef.current.showTrajectory = showTrajectory;
  simRef.current.showSensors = showSensors;
  simRef.current.showObstacles = showObstacles;
  simRef.current.followRobot = followRobot;
  simRef.current.waypointRunning = waypointRunning;
  simRef.current.placingWaypoint = placingWaypoint;
  simRef.current.wallFollower = wallFollowerConfig;
  simRef.current.autoOrbit = autoOrbit;
  simRef.current.arduinoRuntime = arduinoRuntimeRef.current;
  simRef.current.arduinoRunning = arduinoRunning;
  simRef.current.arduinoPinout = arduinoPinout;

  const handleTelemetry = useCallback((nextTelemetry: RobotTelemetry, sample: TelemetrySample | null) => {
    setTelemetry(nextTelemetry);
    if (sample) {
      setSamples((prev) => {
        const next = prev.length >= 60 ? prev.slice(prev.length - 59) : prev;
        return [...next, sample];
      });
    }
  }, []);

  const handleJoystickChange = useCallback((x: number, y: number) => {
    simRef.current.joystickX = x;
    simRef.current.joystickY = y;
  }, []);

  const addWaypoint = useCallback((x: number, y: number) => {
    const newWp: Waypoint = {
      id: `wp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      x,
      y,
      reached: false,
    };
    setWaypoints((prev) => {
      const next = [...prev, newWp];
      simRef.current.waypoints = next;
      return next;
    });
  }, []);

  const handleWaypointReached = useCallback((index: number, allDone: boolean) => {
    setWaypoints((prev) =>
      prev.map((w, i) => (i === index ? { ...w, reached: true } : w)),
    );
    if (allDone) {
      setWaypointRunning(false);
    }
  }, []);

  const loadPresetPath = useCallback((preset: 'square' | 'triangle' | 'slalom') => {
    const coords: Record<'square' | 'triangle' | 'slalom', Array<[number, number]>> = {
      square: [
        [0.75, 0],
        [0.75, 0.75],
        [-0.75, 0.75],
        [-0.75, 0],
        [0, 0],
      ],
      triangle: [
        [0.85, 0],
        [0, 0.9],
        [-0.85, 0],
        [0, 0],
      ],
      slalom: [
        [0.4, 0.25],
        [0.85, -0.3],
        [0.2, -0.75],
        [-0.5, -0.3],
        [0, 0],
      ],
    };
    const next: Waypoint[] = coords[preset].map(([x, y], idx) => ({
      id: `preset-${preset}-${idx}-${Date.now()}`,
      x,
      y,
      reached: false,
    }));
    simRef.current.waypoints = next;
    setWaypoints(next);
    setWaypointRunning(false);
    setPlacingWaypoint(false);
  }, []);

  const removeLastWaypoint = useCallback(() => {
    const next = waypoints.slice(0, -1);
    simRef.current.waypoints = next;
    setWaypoints(next);
    if (next.length === 0) {
      setWaypointRunning(false);
      setPlacingWaypoint(false);
    }
  }, [waypoints]);

  const clearWaypoints = useCallback(() => {
    simRef.current.waypoints = [];
    setWaypoints([]);
    setWaypointRunning(false);
    setPlacingWaypoint(false);
  }, []);

  const handleToggleFloating = () => {
    const next = !isFloating;
    setIsFloating(next);
    if (next) {
      // Disable obstacle collision/running waypoints while inspecting wheel rotation vectors in floating lab
      setWaypointRunning(false);
    }
  };

  const handleToggleRnd = () => {
    if (controlMode === 'rnd') {
      setControlMode(prevControlModeRef.current);
      setArduinoRunning(false);
    } else {
      prevControlModeRef.current = controlMode;
      setControlMode('rnd');
      setWaypointRunning(false);
      setPlacingWaypoint(false);
      setArduinoOpen(true);
      if (window.innerWidth < 768) {
        setTelemetryOpen(false);
      }
    }
  };

  const handleVerifyArduino = () => {
    const source =
      arduinoEditorMode === 'blocks'
        ? generateArduinoFromBlocks(scratchWorkspace, arduinoPinout)
        : arduinoCode;
    if (arduinoEditorMode === 'blocks' && source !== arduinoCode) {
      setArduinoCode(source);
    }
    const compiled = compileArduinoSketch(source, arduinoFilename);
    setArduinoCompileOk(compiled.ok);
    setArduinoCompileLogs(compiled.compileLog);
    setArduinoDiagnostics(compiled.diagnostics);
  };

  const handleUploadArduino = () => {
    if (uploadTimerRef.current !== null) {
      window.clearTimeout(uploadTimerRef.current);
      uploadTimerRef.current = null;
    }

    const source =
      arduinoEditorMode === 'blocks'
        ? generateArduinoFromBlocks(scratchWorkspace, arduinoPinout)
        : arduinoCode;
    if (arduinoEditorMode === 'blocks' && source !== arduinoCode) {
      setArduinoCode(source);
    }

    const compiled = compileArduinoSketch(source, arduinoFilename);
    setArduinoCompileOk(compiled.ok);
    setArduinoDiagnostics(compiled.diagnostics);

    if (!compiled.ok) {
      setArduinoCompileLogs(compiled.compileLog);
      setArduinoRunning(false);
      simRef.current.arduinoRunning = false;
      setArduinoUploading(false);
      return;
    }

    setArduinoUploading(true);
    setArduinoRunning(false);
    simRef.current.arduinoRunning = false;
    setArduinoCompileLogs([
      ...compiled.compileLog,
      'avrdude: uploading to Arduino Nano (ATmega328P) on COM3...',
    ]);

    uploadTimerRef.current = window.setTimeout(() => {
      uploadTimerRef.current = null;
      const runtime = createArduinoRuntime(compiled, arduinoPinout);
      arduinoRuntimeRef.current = runtime;
      simRef.current.arduinoRuntime = runtime;
      setArduinoHasUploaded(true);
      setArduinoUploading(false);
      setArduinoRunning(true);
      simRef.current.arduinoRunning = true;
      setArduinoStatus({
        phase: runtime.phase,
        elapsedMs: 0,
        activeLine: runtime.activeLine,
        pins: {
          modes: { ...runtime.pins.modes },
          digital: { ...runtime.pins.digital },
          pwm: { ...runtime.pins.pwm },
        },
        serialLog: [],
        serialSeq: 0,
        runtimeError: null,
      });
      setArduinoCompileLogs([
        ...compiled.compileLog,
        'avrdude: writing flash (100%)...',
        'avrdude done.  Thank you.  Done uploading.',
      ]);
    }, 380);
  };

  const handleToggleArduinoPlay = () => {
    if (!arduinoHasUploaded || !arduinoRuntimeRef.current) return;
    if (arduinoRuntimeRef.current.phase === 'error' || arduinoRuntimeRef.current.phase === 'stopped') {
      const fresh = createArduinoRuntime(arduinoRuntimeRef.current.program, arduinoPinout);
      arduinoRuntimeRef.current = fresh;
      simRef.current.arduinoRuntime = fresh;
    }
    setArduinoRunning((prev) => !prev);
  };

  const handleStopResetArduino = () => {
    if (uploadTimerRef.current !== null) {
      window.clearTimeout(uploadTimerRef.current);
      uploadTimerRef.current = null;
      setArduinoUploading(false);
    }
    setArduinoRunning(false);
    simRef.current.arduinoRunning = false;
    if (arduinoRuntimeRef.current) {
      const fresh = createArduinoRuntime(arduinoRuntimeRef.current.program, arduinoPinout);
      arduinoRuntimeRef.current = fresh;
      simRef.current.arduinoRuntime = fresh;
      setArduinoStatus({
        phase: 'idle',
        elapsedMs: 0,
        activeLine: fresh.activeLine,
        pins: {
          modes: { ...fresh.pins.modes },
          digital: { ...fresh.pins.digital },
          pwm: { ...fresh.pins.pwm },
        },
        serialLog: [],
        serialSeq: 0,
        runtimeError: null,
      });
    }
  };

  const handleSelectArduinoPreset = (presetId: string) => {
    if (uploadTimerRef.current !== null) {
      window.clearTimeout(uploadTimerRef.current);
      uploadTimerRef.current = null;
      setArduinoUploading(false);
    }

    const savedMatch = savedSketches.find((s) => s.id === presetId);
    if (savedMatch) {
      setArduinoPresetId(savedMatch.id);
      setArduinoCode(savedMatch.code);
      setSavedArduinoCode(savedMatch.code);
      setArduinoFilename(savedMatch.filename);
      setSavedArduinoFilename(savedMatch.filename);
      setArduinoSavedNotice(false);
      setArduinoDiagnostics([]);
      setArduinoCompileOk(null);
      setArduinoRunning(false);
      setArduinoHasUploaded(false);
      simRef.current.arduinoRunning = false;
      setArduinoCompileLogs([
        `Loaded saved file: ${savedMatch.filename}`,
        'Edit, rename, Save, download (.ino), Delete, or Upload (→) to run.',
      ]);
      return;
    }

    const basePreset = ARDUINO_SKETCH_PRESETS.find((p) => p.id === presetId);
    if (!basePreset) return;
    const preset = getPresetWithPinout(basePreset, arduinoPinout);
    setArduinoPresetId(preset.id);
    setArduinoCode(preset.code);
    setSavedArduinoCode(preset.code);
    setArduinoFilename(preset.filename);
    setSavedArduinoFilename(preset.filename);
    setArduinoSavedNotice(false);
    setArduinoDiagnostics([]);
    setArduinoCompileOk(null);
    setArduinoRunning(false);
    setArduinoHasUploaded(false);
    simRef.current.arduinoRunning = false;
    setArduinoCompileLogs([
      `Loaded template: ${preset.filename}`,
      preset.description,
      'Saving creates a copy in File Tersimpan so templates stay clean.',
    ]);
  };

  const handleApplyPinout = (nextPinout: ArduinoPinoutConfig) => {
    const cleanPinout: ArduinoPinoutConfig = { ...nextPinout };
    setArduinoPinout(cleanPinout);
    simRef.current.arduinoPinout = cleanPinout;
    savePinoutToStorage(cleanPinout);

    if (arduinoRuntimeRef.current) {
      arduinoRuntimeRef.current.pinout = { ...cleanPinout };
    }
    if (arduinoRunning) {
      setArduinoRunning(false);
      simRef.current.arduinoRunning = false;
    }

    // Automatically adjust #define pins & wiring comments in active editor sketch or Scratch blocks
    const isPresetActive = ARDUINO_SKETCH_PRESETS.some((p) => p.id === arduinoPresetId);
    const updatedCode =
      arduinoEditorMode === 'blocks'
        ? generateArduinoFromBlocks(scratchWorkspace, cleanPinout)
        : rewriteSketchPinDefines(arduinoCode, cleanPinout);
    if (updatedCode !== arduinoCode) {
      setArduinoCode(updatedCode);
      if (isPresetActive && arduinoCode === savedArduinoCode) {
        setSavedArduinoCode(updatedCode);
      }
    }
    setArduinoDiagnostics([]);
    setArduinoCompileOk(null);

    const modeLabel = isSamePinout(cleanPinout, DEFAULT_ARDUINO_PINOUT)
      ? 'default'
      : 'custom';
    setArduinoCompileLogs([
      `Applied ${modeLabel} pin wiring: ENA=${formatNanoPinShort(cleanPinout.ENA)}, IN1=${formatNanoPinShort(cleanPinout.IN1)}, IN2=${formatNanoPinShort(cleanPinout.IN2)}, ENB=${formatNanoPinShort(cleanPinout.ENB)}, IN3=${formatNanoPinShort(cleanPinout.IN3)}, IN4=${formatNanoPinShort(cleanPinout.IN4)}.`,
      `HC-SR04: L(${formatNanoPinShort(cleanPinout.TRIG_LEFT)}/${formatNanoPinShort(cleanPinout.ECHO_LEFT)}), F(${formatNanoPinShort(cleanPinout.TRIG_FRONT)}/${formatNanoPinShort(cleanPinout.ECHO_FRONT)}), R(${formatNanoPinShort(cleanPinout.TRIG_RIGHT)}/${formatNanoPinShort(cleanPinout.ECHO_RIGHT)}) · LED=${formatNanoPinShort(cleanPinout.LED_BUILTIN)}.`,
      'Sketch example dan #define pin otomatis disesuaikan — klik Upload (→) untuk flash ulang.',
    ]);
  };

  const handleChangeArduinoEditorMode = (mode: 'code' | 'blocks') => {
    setArduinoEditorMode(mode);
    if (mode === 'blocks') {
      const hasBlocks =
        scratchWorkspace.setupBlocks.length > 0 || scratchWorkspace.loopBlocks.length > 0;
      if (hasBlocks) {
        setArduinoCode(generateArduinoFromBlocks(scratchWorkspace, arduinoPinout));
      }
      setArduinoDiagnostics([]);
      setArduinoCompileOk(null);
    }
  };

  const handleChangeScratchWorkspace = (nextWs: ScratchWorkspace) => {
    setScratchWorkspace(nextWs);
    saveScratchWorkspaceToStorage(nextWs);
    const generated = generateArduinoFromBlocks(nextWs, arduinoPinout);
    setArduinoCode(generated);
    setArduinoDiagnostics([]);
    if (arduinoCompileOk !== null) setArduinoCompileOk(null);
  };

  const handleRenameArduinoFilename = (rawName: string) => {
    const clean = sanitizeInoFilename(rawName, arduinoFilename);
    setArduinoFilename(clean);
    setArduinoSavedNotice(false);
    setArduinoCompileLogs((prev) => [
      ...prev.slice(-8),
      `Renamed active sketch to ${clean} (click Save to keep in list).`,
    ]);
  };

  const handleSaveArduino = () => {
    const { sketches: nextList, saved, created, limitReached } = upsertUserSketch(
      savedSketches,
      arduinoFilename,
      arduinoCode,
    );
    if (limitReached || !saved) {
      setArduinoCompileLogs((prev) => [
        ...prev.slice(-8),
        `Maksimal ${MAX_SAVED_SKETCHES} file tersimpan (${savedSketches.length}/${MAX_SAVED_SKETCHES}). Hapus salah satu file di dropdown terlebih dahulu atau pakai nama file yang sudah ada untuk menimpa.`,
      ]);
      return;
    }
    const ok = persistUserSketches(nextList);
    if (!ok) {
      setArduinoCompileLogs((prev) => [
        ...prev.slice(-8),
        'Failed to save sketch to browser storage.',
      ]);
      return;
    }
    setSavedSketches(nextList);
    setArduinoPresetId(saved.id);
    setArduinoFilename(saved.filename);
    setSavedArduinoFilename(saved.filename);
    setSavedArduinoCode(saved.code);
    setArduinoSavedNotice(true);
    if (savedNoticeTimerRef.current !== null) {
      window.clearTimeout(savedNoticeTimerRef.current);
    }
    savedNoticeTimerRef.current = window.setTimeout(() => {
      savedNoticeTimerRef.current = null;
      setArduinoSavedNotice(false);
    }, 1800);
    setArduinoCompileLogs((prev) => [
      ...prev.slice(-8),
      created
        ? `Saved new file ${saved.filename} (${nextList.length}/${MAX_SAVED_SKETCHES}) to File Tersimpan.`
        : `Overwrote ${saved.filename} (${nextList.length}/${MAX_SAVED_SKETCHES}) in File Tersimpan.`,
    ]);
  };

  const handleSaveAsArduino = () => {
    const { sketches: nextList, saved, limitReached } = saveAsUserSketch(
      savedSketches,
      arduinoFilename,
      arduinoCode,
    );
    if (limitReached || !saved) {
      setArduinoCompileLogs((prev) => [
        ...prev.slice(-8),
        `Maksimal ${MAX_SAVED_SKETCHES} file tersimpan (${savedSketches.length}/${MAX_SAVED_SKETCHES}). Hapus salah satu file di dropdown terlebih dahulu untuk Save As.`,
      ]);
      return;
    }
    const ok = persistUserSketches(nextList);
    if (!ok) {
      setArduinoCompileLogs((prev) => [
        ...prev.slice(-8),
        'Failed to save sketch copy to browser storage.',
      ]);
      return;
    }
    setSavedSketches(nextList);
    setArduinoPresetId(saved.id);
    setArduinoFilename(saved.filename);
    setSavedArduinoFilename(saved.filename);
    setSavedArduinoCode(saved.code);
    setArduinoSavedNotice(true);
    if (savedNoticeTimerRef.current !== null) {
      window.clearTimeout(savedNoticeTimerRef.current);
    }
    savedNoticeTimerRef.current = window.setTimeout(() => {
      savedNoticeTimerRef.current = null;
      setArduinoSavedNotice(false);
    }, 1800);
    setArduinoCompileLogs((prev) => [
      ...prev.slice(-8),
      `Saved As ${saved.filename} (${nextList.length}/${MAX_SAVED_SKETCHES}).`,
    ]);
  };

  const handleDeleteArduinoSketch = (id: string) => {
    const target = savedSketches.find((s) => s.id === id);
    if (!target) return;
    const nextList = removeUserSketch(savedSketches, id);
    persistUserSketches(nextList);
    setSavedSketches(nextList);

    // Always fall back cleanly to the untouched default blank template
    setArduinoPresetId(defaultPreset.id);
    setArduinoCode(defaultPreset.code);
    setSavedArduinoCode(defaultPreset.code);
    setArduinoFilename(defaultPreset.filename);
    setSavedArduinoFilename(defaultPreset.filename);
    setArduinoSavedNotice(false);
    setArduinoDiagnostics([]);
    setArduinoCompileOk(null);
    setArduinoRunning(false);
    setArduinoHasUploaded(false);
    simRef.current.arduinoRunning = false;
    setArduinoCompileLogs([
      `Deleted ${target.filename}.`,
      `Loaded default template: ${defaultPreset.filename}.`,
    ]);
  };

  const handleDownloadArduino = () => {
    const safeFilename = arduinoFilename.endsWith('.ino')
      ? arduinoFilename
      : `${arduinoFilename}.ino`;
    const blob = new Blob([arduinoCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = safeFilename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setArduinoCompileLogs((prev) => [
      ...prev.slice(-8),
      `Downloaded ${safeFilename} to your computer.`,
    ]);
  };

  const handleClearSerial = () => {
    if (arduinoRuntimeRef.current) {
      arduinoRuntimeRef.current.serialLog = [];
      arduinoRuntimeRef.current.serialPartial = '';
    }
    setArduinoStatus((prev) =>
      prev ? { ...prev, serialLog: [], serialSeq: prev.serialSeq + 1 } : null,
    );
  };

  const handleCanvasClickCollapse = () => {
    if (placingWaypoint) return;
    if (controlMode === 'rnd') {
      if (!arduinoPinned && arduinoOpen) setArduinoOpen(false);
    } else if (!drivePinned && driveOpen) {
      setDriveOpen(false);
    }
    if (!telemetryPinned && telemetryOpen) setTelemetryOpen(false);
  };

  const handleSelectView = (preset: ViewPreset) => {
    setAutoOrbit(false);
    if (preset === 'bottom' && !isFloating) {
      setIsFloating(true);
      simRef.current.isFloating = true;
      setWaypointRunning(false);
    }
    stageActionsRef.current?.setViewPreset(preset);
  };

  const handleOrbitDelta = (dAz: number, dPolar: number) => {
    setAutoOrbit(false);
    stageActionsRef.current?.orbitBy(dAz, dPolar);
  };

  const handleOrbitStep = (dAz: number, dPolar: number) => {
    setAutoOrbit(false);
    stageActionsRef.current?.orbitStep(dAz, dPolar);
  };

  const handleResetAll = () => {
    stageActionsRef.current?.resetRobotPose();
    setWaypointRunning(false);
    setDirectPwmLeft(0);
    setDirectPwmRight(0);
    if (controlMode === 'rnd') {
      handleStopResetArduino();
    }
    setWaypoints((prev) => {
      const reset = prev.map((w) => ({ ...w, reached: false }));
      simRef.current.waypoints = reset;
      return reset;
    });
  };

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#05080B] select-none"
      data-testid="simulator-root"
      data-mode={controlMode}
      data-floating={String(isFloating)}
      data-trajectory={String(showTrajectory)}
    >
      {/* Full-Viewport 3D Simulation Stage */}
      <div onPointerDown={handleCanvasClickCollapse} className="absolute inset-0">
        <RobotStage
          simRef={simRef}
          cubeElementsRef={cubeElementsRef}
          actionsRef={stageActionsRef}
          onTelemetry={handleTelemetry}
          onWaypointReached={handleWaypointReached}
          onAddWaypointFromFloor={addWaypoint}
          onArduinoStatus={(status) => {
            setArduinoStatus(status);
            if (status.phase === 'error' && simRef.current.arduinoRunning) {
              simRef.current.arduinoRunning = false;
              setArduinoRunning(false);
            }
          }}
        />
      </div>

      {/* Overlay Layer (pointer-events-none wrapper, children opt-in to pointer-events-auto) */}
      <div className="pointer-events-none absolute inset-0 z-10">
        {/* DESKTOP (md+): Independent Left & Right Columns so each panel adapts to exact available height */}
        <div className="hidden md:block absolute inset-0 p-4">
          {/* Left Column: Header (+ tablet WaypointToolbar) at top, Drive & Kinematics anchored to bottom */}
          <div className="absolute top-4 left-4 bottom-4 max-w-[calc(100vw-172px)] flex flex-col items-start justify-between gap-2.5 pointer-events-none">
            <div className="flex flex-col items-start gap-2 shrink-0 max-w-full">
              {/* Cyprox Top Header with Bean Electronics Lab Logo & Quick Actions */}
              <header className="pointer-events-auto flex flex-wrap items-center gap-2 sm:gap-3 rounded-2xl cyprox-surface px-3 sm:px-4 py-2 sm:py-2.5 max-w-full">
                <div className="flex items-center gap-2.5 pr-2.5 sm:border-r border-emerald-500/20">
                  <div className="bg-white/95 rounded-lg px-2 py-1 flex items-center justify-center shrink-0">
                    <img
                      src="/assets/bean-electronics-logo.png"
                      alt="Bean Electronics"
                      className="h-5 sm:h-6 w-auto object-contain"
                    />
                  </div>
                  <span className="text-xs sm:text-sm font-display font-bold tracking-tight text-white whitespace-nowrap shrink-0">
                    BeanBot 3D
                  </span>
                </div>

                {/* Ground vs Floating Mode Segmented Control */}
                <div
                  role="group"
                  aria-label="Robot Environment Mode"
                  className="flex items-center gap-1 rounded-xl bg-[#060A0D] p-1 border border-emerald-500/15"
                >
                  <button
                    type="button"
                    onClick={() => isFloating && handleToggleFloating()}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      !isFloating
                        ? 'bg-emerald-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Box className="h-3.5 w-3.5" />
                    <span>Ground</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => !isFloating && handleToggleFloating()}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isFloating
                        ? 'bg-cyan-400 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>Floating Lab</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleRnd}
                    aria-pressed={controlMode === 'rnd'}
                    title="Arduino Nano RnD Programming Mode"
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      controlMode === 'rnd'
                        ? 'bg-[#00979D] text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Cpu className="h-3.5 w-3.5" />
                    <span>RnD</span>
                  </button>
                </div>

                {/* Trajectory Controls: Show/Hide + Clear */}
                <div className="flex items-center gap-1 border-l border-emerald-500/20 pl-3">
                  <button
                    type="button"
                    onClick={() => setShowTrajectory((v) => !v)}
                    aria-label={showTrajectory ? 'Hide Trajectory' : 'Show Trajectory'}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      showTrajectory
                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                        : 'bg-[#060A0D] border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    {showTrajectory ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    <span>{showTrajectory ? 'Trajectory' : 'Traj Hidden'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => stageActionsRef.current?.clearTrajectory()}
                    aria-label="Clear Trajectory"
                    title="Clear recorded trajectory"
                    className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium bg-[#060A0D] border border-white/10 text-slate-300 hover:text-rose-300 hover:border-rose-400/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    <span>Clear</span>
                  </button>
                </div>

                {/* Sensors, Obstacles, Follow Cam & Reset */}
                <div className="hidden lg:flex items-center gap-1 border-l border-emerald-500/20 pl-3">
                  <button
                    type="button"
                    onClick={() => setShowSensors((v) => !v)}
                    aria-label="Toggle HC-SR04 Beams"
                    className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      showSensors
                        ? 'bg-white/10 border-emerald-500/30 text-white'
                        : 'bg-[#060A0D] border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Radio className="h-3.5 w-3.5 text-cyan-400" />
                    <span>Sensors</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowObstacles((v) => !v)}
                    aria-label="Toggle Arena Obstacles"
                    className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      showObstacles
                        ? 'bg-white/10 border-emerald-500/30 text-white'
                        : 'bg-[#060A0D] border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Compass className="h-3.5 w-3.5 text-yellow-400" />
                    <span>Obstacles</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFollowRobot((v) => !v)}
                    aria-label="Toggle Camera Follow"
                    className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      followRobot
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                        : 'bg-[#060A0D] border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Video className="h-3.5 w-3.5" />
                    <span>Follow</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetAll}
                    aria-label="Reset Robot Pose"
                    className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium bg-[#060A0D] border border-white/10 text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset</span>
                  </button>
                </div>
              </header>

              {/* Compact Waypoint Toolbar for Tablet / Medium Desktop (md..<xl) */}
              <WaypointToolbar
                waypointCount={waypoints.length}
                waypointRunning={waypointRunning}
                onRemoveLast={removeLastWaypoint}
                onClearAll={clearWaypoints}
                className="flex xl:hidden max-w-full"
              />
            </div>

            {/* Desktop Left Panel: Arduino IDE (RnD mode) or Drive & Kinematics (constrained by flex-1 min-h-0 so never clips) */}
            <div className="flex-1 min-h-0 w-auto max-w-full flex flex-col justify-end items-start">
              {controlMode === 'rnd' ? (
                <ArduinoIdePanel
                  open={arduinoOpen}
                  pinned={arduinoPinned}
                  onToggleOpen={() => setArduinoOpen((v) => !v)}
                  onTogglePin={() => setArduinoPinned((p) => !p)}
                  code={arduinoCode}
                  filename={arduinoFilename}
                  selectedPresetId={arduinoPresetId}
                  savedSketches={savedSketches}
                  isActiveSavedFile={savedSketches.some((s) => s.id === arduinoPresetId)}
                  onChangeCode={(next) => {
                    setArduinoCode(next);
                    setArduinoDiagnostics([]);
                    if (arduinoCompileOk !== null) setArduinoCompileOk(null);
                  }}
                  onRenameFilename={handleRenameArduinoFilename}
                  onSelectPreset={handleSelectArduinoPreset}
                  onDeleteSketch={handleDeleteArduinoSketch}
                  onVerify={handleVerifyArduino}
                  onUpload={handleUploadArduino}
                  onSave={handleSaveArduino}
                  onSaveAs={handleSaveAsArduino}
                  onDownload={handleDownloadArduino}
                  onTogglePlay={handleToggleArduinoPlay}
                  onStopReset={handleStopResetArduino}
                  onClearSerial={handleClearSerial}
                  uploading={arduinoUploading}
                  running={arduinoRunning}
                  hasUploaded={arduinoHasUploaded}
                  hasUnsavedChanges={
                    arduinoCode !== savedArduinoCode || arduinoFilename !== savedArduinoFilename
                  }
                  savedNotice={arduinoSavedNotice}
                  compileLogs={arduinoCompileLogs}
                  compileOk={arduinoCompileOk}
                  diagnostics={arduinoDiagnostics}
                  arduinoStatus={arduinoStatus}
                  pinout={arduinoPinout}
                  onApplyPinout={handleApplyPinout}
                  editorMode={arduinoEditorMode}
                  onChangeEditorMode={handleChangeArduinoEditorMode}
                  scratchWorkspace={scratchWorkspace}
                  onChangeScratchWorkspace={handleChangeScratchWorkspace}
                  isFloating={isFloating}
                  onToggleFloating={handleToggleFloating}
                />
              ) : (
                <ControlPanel
                  open={driveOpen}
                  pinned={drivePinned}
                  onToggleOpen={() => setDriveOpen((v) => !v)}
                  onTogglePin={() => setDrivePinned((p) => !p)}
                  controlMode={controlMode}
                  onChangeMode={(m) => {
                    setControlMode(m);
                    if (m !== 'waypoint') setPlacingWaypoint(false);
                  }}
                  maxPwm={maxPwm}
                  onChangeMaxPwm={setMaxPwm}
                  useDirectPwm={useDirectPwm}
                  directPwmLeft={directPwmLeft}
                  directPwmRight={directPwmRight}
                  onToggleDirectPwm={setUseDirectPwm}
                  onChangeDirectPwm={(l, r) => {
                    setDirectPwmLeft(l);
                    setDirectPwmRight(r);
                  }}
                  onJoystickChange={handleJoystickChange}
                  targetSpeedFraction={targetSpeedFraction}
                  targetThetaDeg={targetThetaDeg}
                  onChangeSpeedFraction={setTargetSpeedFraction}
                  onChangeTargetTheta={setTargetThetaDeg}
                  waypoints={waypoints}
                  waypointRunning={waypointRunning}
                  placingWaypoint={placingWaypoint}
                  onTogglePlacingWaypoint={() => setPlacingWaypoint((v) => !v)}
                  onAddWaypoint={addWaypoint}
                  onLoadPresetPath={loadPresetPath}
                  onToggleWaypointRun={() => {
                    setPlacingWaypoint(false);
                    if (isFloating) setIsFloating(false);
                    setWaypointRunning((r) => !r);
                  }}
                  onClearWaypoints={clearWaypoints}
                  onZeroOdometry={() => stageActionsRef.current?.zeroOdometry()}
                  wallFollowerConfig={wallFollowerConfig}
                  onChangeWallFollower={setWallFollowerConfig}
                />
              )}
            </div>
          </div>

          {/* Desktop Bottom-Center Dedicated Waypoint Toolbar (xl+) */}
          <div className="hidden xl:flex absolute bottom-4 left-1/2 -translate-x-1/2 pointer-events-none">
            <WaypointToolbar
              waypointCount={waypoints.length}
              waypointRunning={waypointRunning}
              onRemoveLast={removeLastWaypoint}
              onClearAll={clearWaypoints}
            />
          </div>

          {/* Right Column: Top-Right ViewCube + Telemetry & Sensors constrained to remaining height */}
          <div className="absolute top-4 right-4 bottom-4 flex flex-col items-end justify-between gap-2.5 pointer-events-none">
            <div className="shrink-0">
              <ViewCube
                cubeRef={handleCubeRef}
                autoOrbit={autoOrbit}
                onSelectView={handleSelectView}
                onOrbitDelta={handleOrbitDelta}
                onOrbitStep={handleOrbitStep}
                onToggleAutoOrbit={() => setAutoOrbit((v) => !v)}
                onResetCamera={() => handleSelectView('iso')}
              />
            </div>

            <div className="flex-1 min-h-0 flex flex-col justify-end items-end">
              <TelemetryPanel
                open={telemetryOpen}
                pinned={telemetryPinned}
                onToggleOpen={() => setTelemetryOpen((v) => !v)}
                onTogglePin={() => setTelemetryPinned((p) => !p)}
                telemetry={telemetry}
                samples={samples}
                isFloating={isFloating}
              />
            </div>
          </div>
        </div>

        {/* MOBILE (<md): Top Brand + ViewCube, Bottom WaypointToolbar + Sheet/Bar */}
        <div className="flex md:hidden h-full flex-col justify-between p-3">
          <div className="flex items-start justify-between gap-2">
            <header className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl cyprox-surface px-2.5 py-2 max-w-[calc(100vw-138px)]">
              <div className="bg-white/95 rounded-lg px-2 py-1 flex items-center justify-center shrink-0">
                <img
                  src="/assets/bean-electronics-logo.png"
                  alt="Bean Electronics"
                  className="h-5 w-auto object-contain"
                />
              </div>
              <div
                role="group"
                aria-label="Robot Environment Mode"
                className="flex items-center gap-1 rounded-xl bg-[#060A0D] p-1 border border-emerald-500/15"
              >
                <button
                  type="button"
                  onClick={() => isFloating && handleToggleFloating()}
                  className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    !isFloating
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Box className="h-3.5 w-3.5" />
                  <span>Ground</span>
                </button>
                <button
                  type="button"
                  onClick={() => !isFloating && handleToggleFloating()}
                  className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isFloating
                      ? 'bg-cyan-400 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>Floating Lab</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleRnd}
                  aria-pressed={controlMode === 'rnd'}
                  className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    controlMode === 'rnd'
                      ? 'bg-[#00979D] text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Cpu className="h-3.5 w-3.5" />
                  <span>RnD</span>
                </button>
              </div>
            </header>

            <ViewCube
              cubeRef={handleCubeRef}
              autoOrbit={autoOrbit}
              onSelectView={handleSelectView}
              onOrbitDelta={handleOrbitDelta}
              onOrbitStep={handleOrbitStep}
              onToggleAutoOrbit={() => setAutoOrbit((v) => !v)}
              onResetCamera={() => handleSelectView('iso')}
            />
          </div>

          <div className="flex flex-col items-stretch gap-2">
            <WaypointToolbar
              waypointCount={waypoints.length}
              waypointRunning={waypointRunning}
              onRemoveLast={removeLastWaypoint}
              onClearAll={clearWaypoints}
              className="self-center max-w-full"
            />
            {controlMode === 'rnd' && arduinoOpen && (
              <ArduinoIdePanel
                open={arduinoOpen}
                pinned={arduinoPinned}
                onToggleOpen={() => setArduinoOpen(false)}
                onTogglePin={() => setArduinoPinned((p) => !p)}
                code={arduinoCode}
                filename={arduinoFilename}
                selectedPresetId={arduinoPresetId}
                savedSketches={savedSketches}
                isActiveSavedFile={savedSketches.some((s) => s.id === arduinoPresetId)}
                onChangeCode={(next) => {
                  setArduinoCode(next);
                  setArduinoDiagnostics([]);
                  if (arduinoCompileOk !== null) setArduinoCompileOk(null);
                }}
                onRenameFilename={handleRenameArduinoFilename}
                onSelectPreset={handleSelectArduinoPreset}
                onDeleteSketch={handleDeleteArduinoSketch}
                onVerify={handleVerifyArduino}
                onUpload={handleUploadArduino}
                onSave={handleSaveArduino}
                onSaveAs={handleSaveAsArduino}
                onDownload={handleDownloadArduino}
                onTogglePlay={handleToggleArduinoPlay}
                onStopReset={handleStopResetArduino}
                onClearSerial={handleClearSerial}
                uploading={arduinoUploading}
                running={arduinoRunning}
                hasUploaded={arduinoHasUploaded}
                hasUnsavedChanges={
                  arduinoCode !== savedArduinoCode || arduinoFilename !== savedArduinoFilename
                }
                savedNotice={arduinoSavedNotice}
                compileLogs={arduinoCompileLogs}
                compileOk={arduinoCompileOk}
                diagnostics={arduinoDiagnostics}
                arduinoStatus={arduinoStatus}
                pinout={arduinoPinout}
                onApplyPinout={handleApplyPinout}
                editorMode={arduinoEditorMode}
                onChangeEditorMode={handleChangeArduinoEditorMode}
                scratchWorkspace={scratchWorkspace}
                onChangeScratchWorkspace={handleChangeScratchWorkspace}
                isFloating={isFloating}
                onToggleFloating={handleToggleFloating}
              />
            )}
            {controlMode !== 'rnd' && driveOpen && (
              <ControlPanel
                open={driveOpen}
                pinned={drivePinned}
                onToggleOpen={() => setDriveOpen(false)}
                onTogglePin={() => setDrivePinned((p) => !p)}
                controlMode={controlMode}
                onChangeMode={(m) => {
                  setControlMode(m);
                  if (m !== 'waypoint') setPlacingWaypoint(false);
                }}
                maxPwm={maxPwm}
                onChangeMaxPwm={setMaxPwm}
                useDirectPwm={useDirectPwm}
                directPwmLeft={directPwmLeft}
                directPwmRight={directPwmRight}
                onToggleDirectPwm={setUseDirectPwm}
                onChangeDirectPwm={(l, r) => {
                  setDirectPwmLeft(l);
                  setDirectPwmRight(r);
                }}
                onJoystickChange={handleJoystickChange}
                targetSpeedFraction={targetSpeedFraction}
                targetThetaDeg={targetThetaDeg}
                onChangeSpeedFraction={setTargetSpeedFraction}
                onChangeTargetTheta={setTargetThetaDeg}
                waypoints={waypoints}
                waypointRunning={waypointRunning}
                placingWaypoint={placingWaypoint}
                onTogglePlacingWaypoint={() => setPlacingWaypoint((v) => !v)}
                onAddWaypoint={addWaypoint}
                onLoadPresetPath={loadPresetPath}
                onToggleWaypointRun={() => {
                  setPlacingWaypoint(false);
                  if (isFloating) setIsFloating(false);
                  setWaypointRunning((r) => !r);
                }}
                onClearWaypoints={clearWaypoints}
                onZeroOdometry={() => stageActionsRef.current?.zeroOdometry()}
                wallFollowerConfig={wallFollowerConfig}
                onChangeWallFollower={setWallFollowerConfig}
              />
            )}
            {telemetryOpen && (
              <TelemetryPanel
                open={telemetryOpen}
                pinned={telemetryPinned}
                onToggleOpen={() => setTelemetryOpen(false)}
                onTogglePin={() => setTelemetryPinned((p) => !p)}
                telemetry={telemetry}
                samples={samples}
                isFloating={isFloating}
              />
            )}
            {((controlMode === 'rnd' ? !arduinoOpen : !driveOpen) && !telemetryOpen) && (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (controlMode === 'rnd') {
                      setArduinoOpen(true);
                    } else {
                      setDriveOpen(true);
                    }
                    setTelemetryOpen(false);
                  }}
                  className="pointer-events-auto flex-1 rounded-xl cyprox-surface py-2 px-3 text-xs font-medium text-white cursor-pointer"
                >
                  {controlMode === 'rnd' ? 'Arduino IDE' : 'Drive & Path'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTelemetryOpen(true);
                    setDriveOpen(false);
                    setArduinoOpen(false);
                  }}
                  className="pointer-events-auto flex-1 rounded-xl cyprox-surface py-2 px-3 text-xs font-medium text-emerald-300 cursor-pointer"
                >
                  Telemetry
                </button>
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="pointer-events-auto rounded-xl cyprox-surface py-2 px-3 text-xs font-medium text-slate-300 cursor-pointer"
                >
                  Reset
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
