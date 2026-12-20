import React from 'react';
import { BarChart3, EyeOff, Pin, PinOff, Radio } from 'lucide-react';
import { radToDeg } from '../sim/kinematics';
import type { RobotTelemetry, TelemetrySample } from '../sim/types';
import { TelemetryCharts } from './TelemetryCharts';

interface TelemetryPanelProps {
  open: boolean;
  pinned: boolean;
  onToggleOpen: () => void;
  onTogglePin: () => void;
  telemetry: RobotTelemetry;
  samples: TelemetrySample[];
  isFloating: boolean;
}

export const TelemetryPanel: React.FC<TelemetryPanelProps> = ({
  open,
  pinned,
  onToggleOpen,
  onTogglePin,
  telemetry,
  samples,
  isFloating,
}) => {
  if (!open) {
    return (
      <button
        type="button"
        onClick={onToggleOpen}
        aria-label="Show Telemetry and Graphs Panel"
        data-testid="open-telemetry-panel"
        className="pointer-events-auto flex items-center gap-2 rounded-xl cyprox-surface px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:text-white hover:border-emerald-400/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <BarChart3 className="h-4 w-4 text-emerald-400" />
        <span>Telemetry &amp; Charts</span>
      </button>
    );
  }

  const { pose, odometryPose, l298n, sensors } = telemetry;

  return (
    <aside
      aria-label="Telemetry and Sensor Graphs Panel"
      data-testid="telemetry-panel"
      className="pointer-events-auto w-full md:w-[318px] max-h-[46vh] md:max-h-full flex flex-col rounded-2xl cyprox-surface overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-emerald-500/15 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <BarChart3 className="h-4 w-4 text-emerald-400 shrink-0" />
          <h2 className="text-sm font-semibold text-white truncate font-display">
            Telemetry &amp; Sensors
          </h2>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onTogglePin}
            aria-label={pinned ? 'Unpin Telemetry Panel' : 'Pin Telemetry Panel'}
            title={pinned ? 'Pinned' : 'Unpinned'}
            className={`p-1 rounded-lg transition-colors cursor-pointer ${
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
            aria-label="Hide Telemetry Panel"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
          >
            <EyeOff className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Metrics & Live Charts (sized to fit cleanly without scrolling on desktop/laptop) */}
      <div className="flex-1 min-h-0 p-3 space-y-2.5 overflow-y-auto cyprox-scroll">
        {/* Differential Drive Kinematics */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium text-slate-300">Differential Kinematics</span>
            <span className="font-mono text-[11px] text-emerald-400/90">
              {isFloating ? 'Floating Vector Lab' : 'Ground Arena'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-center font-mono tabular-nums">
            <div className="rounded-lg bg-[#060A0D] border border-white/10 py-1 px-1">
              <div className="text-[10px] text-slate-500">Pose X</div>
              <div className="text-xs text-white">{pose.x.toFixed(2)}m</div>
            </div>
            <div className="rounded-lg bg-[#060A0D] border border-white/10 py-1 px-1">
              <div className="text-[10px] text-slate-500">Pose Y</div>
              <div className="text-xs text-white">{pose.y.toFixed(2)}m</div>
            </div>
            <div className="rounded-lg bg-[#060A0D] border border-white/10 py-1 px-1">
              <div className="text-[10px] text-slate-500">Heading θ</div>
              <div className="text-xs text-emerald-400">{Math.round(radToDeg(pose.theta))}°</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 font-mono tabular-nums text-[11px]">
            <div className="rounded-lg bg-[#060A0D] border border-white/10 px-2.5 py-1 flex justify-between">
              <span className="text-slate-500">v (m/s)</span>
              <span className="text-emerald-400">{telemetry.vLinear.toFixed(2)}</span>
            </div>
            <div className="rounded-lg bg-[#060A0D] border border-white/10 px-2.5 py-1 flex justify-between">
              <span className="text-slate-500">ω (rad/s)</span>
              <span className="text-cyan-400">{telemetry.omega.toFixed(2)}</span>
            </div>
          </div>

          <div className="text-[11px] font-mono tabular-nums text-slate-400 flex justify-between px-1">
            <span>Odo: ({odometryPose.x.toFixed(2)}, {odometryPose.y.toFixed(2)})</span>
            <span>Ticks: {telemetry.ticksLeft} / {telemetry.ticksRight}</span>
          </div>
        </div>

        {/* L298N Motor Driver State */}
        <div className="space-y-1.5 border-t border-white/10 pt-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">L298N H-Bridge Pins</span>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              ENA:{l298n.enaPwm} · ENB:{l298n.enbPwm}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1 font-mono text-[10px] text-center tabular-nums">
            {[
              { name: 'IN1', on: l298n.in1 },
              { name: 'IN2', on: l298n.in2 },
              { name: 'IN3', on: l298n.in3 },
              { name: 'IN4', on: l298n.in4 },
            ].map((pin) => (
              <div
                key={pin.name}
                className={`rounded-md py-0.5 border ${
                  pin.on
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                    : 'bg-[#060A0D] border-white/10 text-slate-500'
                }`}
              >
                {pin.name}: {pin.on ? '1' : '0'}
              </div>
            ))}
          </div>
        </div>

        {/* 3x HC-SR04 Ultrasonic Sensors */}
        <div className="space-y-1.5 border-t border-white/10 pt-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300 flex items-center gap-1.5">
              <Radio className="h-3.5 w-3.5 text-cyan-400" />
              3x HC-SR04 Ultrasonic
            </span>
            <span className="text-[11px] font-mono text-slate-500">2–250 cm</span>
          </div>

          <div className="space-y-1">
            {([sensors.left, sensors.front, sensors.right] as const).map((s) => {
              const pct = Math.min(100, (s.distanceCm / 250) * 100);
              return (
                <div key={s.id} className="space-y-0.5">
                  <div className="flex justify-between text-[11px] font-mono tabular-nums">
                    <span className="text-slate-400">{s.label}</span>
                    <span className={s.inAlert ? 'text-amber-400 font-semibold' : 'text-emerald-300'}>
                      {s.distanceCm.toFixed(1)} cm
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#060A0D] overflow-hidden border border-white/5">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full transition-all duration-100 ${
                        s.inAlert ? 'bg-amber-400' : 'bg-emerald-400'
                      }`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Signal Charts */}
        <div className="border-t border-white/10 pt-2">
          <TelemetryCharts samples={samples} />
        </div>
      </div>
    </aside>
  );
};
