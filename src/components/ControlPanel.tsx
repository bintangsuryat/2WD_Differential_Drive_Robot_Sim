import React, { useState } from 'react';
import {
  Compass,
  Crosshair,
  EyeOff,
  Gamepad2,
  MapPin,
  Pin,
  PinOff,
  Play,
  Plus,
  Route,
  SlidersHorizontal,
  Square,
  Trash2,
  Waves,
} from 'lucide-react';
import type { ControlMode, WallFollowerConfig, Waypoint } from '../sim/types';
import { VirtualJoystick } from './VirtualJoystick';

interface ControlPanelProps {
  open: boolean;
  pinned: boolean;
  onToggleOpen: () => void;
  onTogglePin: () => void;
  controlMode: ControlMode;
  onChangeMode: (mode: ControlMode) => void;
  maxPwm: number;
  onChangeMaxPwm: (pwm: number) => void;
  useDirectPwm: boolean;
  directPwmLeft: number;
  directPwmRight: number;
  onToggleDirectPwm: (val: boolean) => void;
  onChangeDirectPwm: (left: number, right: number) => void;
  onJoystickChange: (x: number, y: number) => void;
  targetSpeedFraction: number;
  targetThetaDeg: number;
  onChangeSpeedFraction: (val: number) => void;
  onChangeTargetTheta: (deg: number) => void;
  waypoints: Waypoint[];
  waypointRunning: boolean;
  placingWaypoint: boolean;
  onTogglePlacingWaypoint: () => void;
  onAddWaypoint: (x: number, y: number) => void;
  onLoadPresetPath: (preset: 'square' | 'triangle' | 'slalom') => void;
  onToggleWaypointRun: () => void;
  onClearWaypoints: () => void;
  onZeroOdometry: () => void;
  wallFollowerConfig: WallFollowerConfig;
  onChangeWallFollower: (next: WallFollowerConfig) => void;
}

export const ControlPanel: React.FC<ControlPanelProps> = ({
  open,
  pinned,
  onToggleOpen,
  onTogglePin,
  controlMode,
  onChangeMode,
  maxPwm,
  onChangeMaxPwm,
  useDirectPwm,
  directPwmLeft,
  directPwmRight,
  onToggleDirectPwm,
  onChangeDirectPwm,
  onJoystickChange,
  targetSpeedFraction,
  targetThetaDeg,
  onChangeSpeedFraction,
  onChangeTargetTheta,
  waypoints,
  waypointRunning,
  placingWaypoint,
  onTogglePlacingWaypoint,
  onAddWaypoint,
  onLoadPresetPath,
  onToggleWaypointRun,
  onClearWaypoints,
  onZeroOdometry,
  wallFollowerConfig,
  onChangeWallFollower,
}) => {
  const [wpX, setWpX] = useState('0.6');
  const [wpY, setWpY] = useState('0.4');

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const nx = Number.parseFloat(wpX);
    const ny = Number.parseFloat(wpY);
    if (Number.isFinite(nx) && Number.isFinite(ny)) {
      const clampedX = Math.max(-1.35, Math.min(1.35, nx));
      const clampedY = Math.max(-1.35, Math.min(1.35, ny));
      onAddWaypoint(clampedX, clampedY);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={onToggleOpen}
        aria-label="Show Drive Control Panel"
        data-testid="open-drive-panel"
        className="pointer-events-auto flex items-center gap-2 rounded-xl cyprox-surface px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:text-white hover:border-emerald-400/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <SlidersHorizontal className="h-4 w-4 text-emerald-400" />
        <span>Drive &amp; Path</span>
      </button>
    );
  }

  return (
    <aside
      aria-label="Drive and Path Control Panel"
      data-testid="drive-control-panel"
      className="pointer-events-auto w-full md:w-[316px] max-h-[46vh] md:max-h-full flex flex-col rounded-2xl cyprox-surface overflow-hidden"
    >
      {/* Panel Header with Pin & Hide controls */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-emerald-500/15 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Gamepad2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <h2 className="text-sm font-semibold text-white truncate font-display">
            Drive &amp; Kinematics
          </h2>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onTogglePin}
            aria-label={pinned ? 'Unpin Drive Panel' : 'Pin Drive Panel'}
            title={pinned ? 'Pinned (stays open)' : 'Unpinned (auto-hides on canvas click)'}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              pinned
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'text-slate-400 hover:text-white hover:bg-white/5'
            }`}
          >
            {pinned ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onToggleOpen}
            aria-label="Hide Drive Panel"
            title="Hide Panel"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
          >
            <EyeOff className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 p-4 space-y-4 overflow-y-auto cyprox-scroll">
        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#060A0D] p-1 border border-emerald-500/15">
          {([
            { id: 'joystick', label: 'Joystick', icon: Gamepad2 },
            { id: 'theta', label: 'Angle θ', icon: Compass },
            { id: 'waypoint', label: 'Waypoints', icon: Route },
            { id: 'wall_follower', label: 'Wall Follow', icon: Waves },
          ] as const).map((item) => {
            const Icon = item.icon;
            const active = controlMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeMode(item.id)}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-emerald-500 text-slate-950 font-semibold shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Max PWM Limiter */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="max-pwm-slider" className="text-slate-300 font-medium">
              L298N Max PWM Limit
            </label>
            <span className="font-mono tabular-nums text-emerald-400">
              {maxPwm} / 255 ({Math.round((maxPwm / 255) * 100)}%)
            </span>
          </div>
          <input
            id="max-pwm-slider"
            type="range"
            min={60}
            max={255}
            step={5}
            value={maxPwm}
            onChange={(e) => onChangeMaxPwm(Number(e.target.value))}
            className="w-full cyprox-range"
          />
        </div>

        {/* Mode 1: Virtual Joystick + Direct Motor Lab */}
        {controlMode === 'joystick' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-400">Drag pad or press WASD / Arrows</span>
              <button
                type="button"
                onClick={() => onToggleDirectPwm(!useDirectPwm)}
                className={`px-2 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                  useDirectPwm
                    ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                    : 'bg-[#060A0D] border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                {useDirectPwm ? 'Direct PWM: ON' : 'Direct PWM'}
              </button>
            </div>

            {!useDirectPwm ? (
              <VirtualJoystick onChange={onJoystickChange} />
            ) : (
              <div className="space-y-3 rounded-xl bg-[#060A0D] p-3 border border-white/10">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="direct-left-pwm" className="text-cyan-400 font-mono">
                      Left Wheel (ENA)
                    </label>
                    <span className="font-mono tabular-nums text-slate-200">{directPwmLeft}</span>
                  </div>
                  <input
                    id="direct-left-pwm"
                    type="range"
                    min={-255}
                    max={255}
                    step={5}
                    value={directPwmLeft}
                    onChange={(e) => onChangeDirectPwm(Number(e.target.value), directPwmRight)}
                    className="w-full cyprox-range"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="direct-right-pwm" className="text-emerald-400 font-mono">
                      Right Wheel (ENB)
                    </label>
                    <span className="font-mono tabular-nums text-slate-200">{directPwmRight}</span>
                  </div>
                  <input
                    id="direct-right-pwm"
                    type="range"
                    min={-255}
                    max={255}
                    step={5}
                    value={directPwmRight}
                    onChange={(e) => onChangeDirectPwm(directPwmLeft, Number(e.target.value))}
                    className="w-full cyprox-range"
                  />
                </div>

                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onChangeDirectPwm(180, 180)}
                    className="flex-1 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-mono text-slate-200 cursor-pointer"
                  >
                    Fwd
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeDirectPwm(-150, 150)}
                    className="flex-1 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-mono text-slate-200 cursor-pointer"
                  >
                    Spin L
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeDirectPwm(0, 0)}
                    className="flex-1 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-[11px] font-mono text-rose-300 cursor-pointer"
                  >
                    Stop
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Mode 2: Speed & Target Heading Theta */}
        {controlMode === 'theta' && (
          <div className="space-y-3.5 rounded-xl bg-[#060A0D] p-3.5 border border-white/10">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <label htmlFor="target-theta-slider" className="text-slate-300 font-medium">
                  Target Heading (θ)
                </label>
                <span className="font-mono tabular-nums text-emerald-400">{targetThetaDeg}°</span>
              </div>
              <input
                id="target-theta-slider"
                type="range"
                min={-180}
                max={180}
                step={5}
                value={targetThetaDeg}
                onChange={(e) => onChangeTargetTheta(Number(e.target.value))}
                className="w-full cyprox-range"
              />
              <div className="grid grid-cols-4 gap-1 pt-1">
                {[-90, 0, 90, 180].map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => onChangeTargetTheta(deg)}
                    className={`py-1 rounded text-[11px] font-mono cursor-pointer transition-colors ${
                      targetThetaDeg === deg
                        ? 'bg-emerald-500 text-slate-950 font-semibold'
                        : 'bg-white/5 text-slate-400 hover:text-white'
                    }`}
                  >
                    {deg}°
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <label htmlFor="speed-fraction-slider" className="text-slate-300 font-medium">
                  Linear Speed Throttle
                </label>
                <span className="font-mono tabular-nums text-cyan-400">
                  {Math.round(targetSpeedFraction * 100)}%
                </span>
              </div>
              <input
                id="speed-fraction-slider"
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={targetSpeedFraction}
                onChange={(e) => onChangeSpeedFraction(Number(e.target.value))}
                className="w-full cyprox-range"
              />
              <div className="flex gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onChangeSpeedFraction(0)}
                  className="flex-1 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-mono text-slate-300 cursor-pointer"
                >
                  Pivot Only (0%)
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSpeedFraction(0.65)}
                  className="flex-1 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-[11px] font-mono text-emerald-300 cursor-pointer"
                >
                  Cruise (65%)
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mode 3: Waypoint Odometry Path Planning (list scrolls above sticky footer!) */}
        {controlMode === 'waypoint' && (
          <div className="space-y-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onTogglePlacingWaypoint}
                className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  placingWaypoint
                    ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-300'
                    : 'bg-[#060A0D] border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span>{placingWaypoint ? 'Click 3D Floor...' : 'Pick on Floor'}</span>
              </button>
              <button
                type="button"
                onClick={onZeroOdometry}
                title="Align encoder odometry estimate to current pose"
                className="rounded-lg px-2.5 py-2 text-xs font-mono bg-[#060A0D] border border-white/10 text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
              >
                Zero Odo
              </button>
            </div>

            {/* Coordinate Form */}
            <form onSubmit={handleManualAdd} className="flex items-center gap-1.5">
              <label className="sr-only" htmlFor="wp-x">
                Waypoint X meters
              </label>
              <input
                id="wp-x"
                type="number"
                step="0.1"
                min="-1.35"
                max="1.35"
                value={wpX}
                onChange={(e) => setWpX(e.target.value)}
                placeholder="X (m)"
                className="w-20 rounded-lg bg-[#060A0D] border border-white/10 px-2 py-1.5 text-xs font-mono tabular-nums text-white focus:border-emerald-400 focus:outline-none"
              />
              <label className="sr-only" htmlFor="wp-y">
                Waypoint Y meters
              </label>
              <input
                id="wp-y"
                type="number"
                step="0.1"
                min="-1.35"
                max="1.35"
                value={wpY}
                onChange={(e) => setWpY(e.target.value)}
                placeholder="Y (m)"
                className="w-20 rounded-lg bg-[#060A0D] border border-white/10 px-2 py-1.5 text-xs font-mono tabular-nums text-white focus:border-emerald-400 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Add Waypoint"
                className="flex-1 flex items-center justify-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 py-1.5 text-xs font-medium text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </form>

            {/* Quick Circuits */}
            <div className="flex items-center gap-1 text-[11px] font-mono">
              <span className="text-slate-500 mr-1">Presets:</span>
              {(['square', 'triangle', 'slalom'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onLoadPresetPath(p)}
                  className="px-2 py-1 rounded bg-[#060A0D] border border-white/10 text-slate-300 hover:text-emerald-300 hover:border-emerald-400/50 capitalize cursor-pointer"
                >
                  {p}
                </button>
              ))}
            </div>

            {/* Waypoint List */}
            <div className="max-h-36 overflow-y-auto cyprox-scroll rounded-xl bg-[#060A0D] border border-white/10 divide-y divide-white/5">
              {waypoints.length === 0 ? (
                <p className="p-3 text-xs text-slate-500 text-center">
                  No waypoints queued. Pick on floor or load a preset.
                </p>
              ) : (
                waypoints.map((wp, idx) => (
                  <div
                    key={wp.id}
                    className="flex items-center justify-between px-3 py-1.5 text-xs font-mono tabular-nums"
                  >
                    <div className="flex items-center gap-2">
                      <MapPin
                        className={`h-3 w-3 ${wp.reached ? 'text-emerald-400' : 'text-cyan-400'}`}
                      />
                      <span className="text-slate-300">
                        WP{idx + 1}: ({wp.x.toFixed(2)}m, {wp.y.toFixed(2)}m)
                      </span>
                    </div>
                    <span className={wp.reached ? 'text-emerald-400' : 'text-slate-500'}>
                      {wp.reached ? 'Done' : 'Queued'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Mode 4: Configurable Left/Right Wall Follower */}
        {controlMode === 'wall_follower' && (
          <div className="rounded-xl bg-[#060A0D] p-3.5 border border-white/10 space-y-3.5 text-xs">
            {/* Wall Side Selector */}
            <div className="space-y-1.5">
              <span className="text-slate-300 font-medium block">Wall Follow Mode</span>
              <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#0A1116] p-1 border border-white/10">
                <button
                  type="button"
                  onClick={() =>
                    onChangeWallFollower({ ...wallFollowerConfig, side: 'left' })
                  }
                  className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    wallFollowerConfig.side === 'left'
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Susur Kiri
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeWallFollower({ ...wallFollowerConfig, side: 'right' })
                  }
                  className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    wallFollowerConfig.side === 'right'
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Susur Kanan
                </button>
              </div>
            </div>

            {/* Wall Distance Setpoint */}
            <div className="space-y-1.5">
              <div className="flex justify-between">
                <label htmlFor="wall-setpoint-slider" className="text-slate-300 font-medium">
                  Setpoint Jarak Dinding
                </label>
                <span className="font-mono tabular-nums text-emerald-400">
                  {wallFollowerConfig.wallSetpointCm} cm
                </span>
              </div>
              <input
                id="wall-setpoint-slider"
                type="range"
                min={15}
                max={80}
                step={1}
                value={wallFollowerConfig.wallSetpointCm}
                onChange={(e) =>
                  onChangeWallFollower({
                    ...wallFollowerConfig,
                    wallSetpointCm: Number(e.target.value),
                  })
                }
                className="w-full cyprox-range"
              />
            </div>

            {/* Front Obstacle Trigger Distance */}
            <div className="space-y-1.5">
              <div className="flex justify-between">
                <label htmlFor="front-threshold-slider" className="text-slate-300 font-medium">
                  Setpoint Obstacle Depan
                </label>
                <span className="font-mono tabular-nums text-cyan-400">
                  {wallFollowerConfig.frontThresholdCm} cm
                </span>
              </div>
              <input
                id="front-threshold-slider"
                type="range"
                min={15}
                max={80}
                step={1}
                value={wallFollowerConfig.frontThresholdCm}
                onChange={(e) =>
                  onChangeWallFollower({
                    ...wallFollowerConfig,
                    frontThresholdCm: Number(e.target.value),
                  })
                }
                className="w-full cyprox-range"
              />
            </div>

            {/* PID Controller Tuning */}
            <div className="space-y-2.5 border-t border-white/10 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-slate-300 font-medium">PID Controller (Telusur)</span>
                <button
                  type="button"
                  onClick={() =>
                    onChangeWallFollower({
                      ...wallFollowerConfig,
                      kp: 0.022,
                      ki: 0.004,
                      kd: 0.009,
                    })
                  }
                  className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10px] font-mono text-slate-300 cursor-pointer"
                >
                  Reset PID
                </button>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <label htmlFor="pid-kp-slider" className="text-slate-400 font-mono">
                    Kp (Proportional)
                  </label>
                  <span className="font-mono tabular-nums text-emerald-400">
                    {wallFollowerConfig.kp.toFixed(3)}
                  </span>
                </div>
                <input
                  id="pid-kp-slider"
                  type="range"
                  min={0.005}
                  max={0.06}
                  step={0.001}
                  value={wallFollowerConfig.kp}
                  onChange={(e) =>
                    onChangeWallFollower({
                      ...wallFollowerConfig,
                      kp: Number(e.target.value),
                    })
                  }
                  className="w-full cyprox-range"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <label htmlFor="pid-ki-slider" className="text-slate-400 font-mono">
                    Ki (Integral)
                  </label>
                  <span className="font-mono tabular-nums text-cyan-400">
                    {wallFollowerConfig.ki.toFixed(3)}
                  </span>
                </div>
                <input
                  id="pid-ki-slider"
                  type="range"
                  min={0}
                  max={0.025}
                  step={0.001}
                  value={wallFollowerConfig.ki}
                  onChange={(e) =>
                    onChangeWallFollower({
                      ...wallFollowerConfig,
                      ki: Number(e.target.value),
                    })
                  }
                  className="w-full cyprox-range"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <label htmlFor="pid-kd-slider" className="text-slate-400 font-mono">
                    Kd (Derivative)
                  </label>
                  <span className="font-mono tabular-nums text-amber-300">
                    {wallFollowerConfig.kd.toFixed(3)}
                  </span>
                </div>
                <input
                  id="pid-kd-slider"
                  type="range"
                  min={0}
                  max={0.03}
                  step={0.001}
                  value={wallFollowerConfig.kd}
                  onChange={(e) =>
                    onChangeWallFollower({
                      ...wallFollowerConfig,
                      kd: Number(e.target.value),
                    })
                  }
                  className="w-full cyprox-range"
                />
              </div>
            </div>

            <p className="text-[11px] font-mono text-slate-400 leading-relaxed border-t border-white/5 pt-2">
              {wallFollowerConfig.side === 'right'
                ? 'Susur Kanan aktif: PID menjaga jarak dinding, jika ada obstacle di depan robot belok KIRI.'
                : 'Susur Kiri aktif: PID menjaga jarak dinding, jika ada obstacle di depan robot belok KANAN.'}
            </p>
          </div>
        )}
      </div>

      {/* Sticky Footer for Waypoint Run/Clear (always visible even with 50+ waypoints!) */}
      {controlMode === 'waypoint' && (
        <div
          data-testid="waypoint-action-footer"
          className="shrink-0 border-t border-emerald-500/20 bg-[#080E12] px-4 py-3 flex items-center gap-2"
        >
          <button
            type="button"
            disabled={waypoints.length === 0}
            onClick={onToggleWaypointRun}
            className={`flex-1 flex items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap ${
              waypointRunning
                ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
            }`}
          >
            {waypointRunning ? (
              <>
                <Square className="h-3.5 w-3.5" />
                <span>Pause Path</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                <span>Run Odometry Path ({waypoints.length})</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClearWaypoints}
            aria-label="Clear all waypoints"
            className="p-2 rounded-xl bg-[#060A0D] border border-white/10 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer shrink-0"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )}
    </aside>
  );
};
