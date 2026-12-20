import React, { useCallback, useRef, useState } from 'react';
import {
  Box,
  Compass,
  Eraser,
  Eye,
  EyeOff,
  Layers,
  Radio,
  RotateCcw,
  Video,
} from 'lucide-react';
import { ControlPanel } from './components/ControlPanel';
import { TelemetryPanel } from './components/TelemetryPanel';
import { ViewCube } from './components/ViewCube';
import { WaypointToolbar } from './components/WaypointToolbar';
import { DEFAULT_ARENA_OBSTACLES, DEFAULT_WALL_FOLLOWER_CONFIG } from './sim/sensors';
import type {
  ControlMode,
  RobotTelemetry,
  TelemetrySample,
  ViewPreset,
  WallFollowerConfig,
  Waypoint,
} from './sim/types';
import { RobotStage, type SimulationCommandRef, type StageActions } from './three/RobotStage';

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

  const handleCanvasClickCollapse = () => {
    if (placingWaypoint) return;
    if (!drivePinned && driveOpen) setDriveOpen(false);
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

            {/* Desktop Left Drive & Kinematics Panel (constrained by flex-1 min-h-0 so never clips) */}
            <div className="flex-1 min-h-0 w-[316px] flex flex-col justify-end items-start">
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
            {driveOpen && (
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
            {!driveOpen && !telemetryOpen && (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDriveOpen(true);
                    setTelemetryOpen(false);
                  }}
                  className="pointer-events-auto flex-1 rounded-xl cyprox-surface py-2 px-3 text-xs font-medium text-white cursor-pointer"
                >
                  Drive &amp; Path
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTelemetryOpen(true);
                    setDriveOpen(false);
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
