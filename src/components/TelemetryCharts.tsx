import React, { useState } from 'react';
import type { TelemetrySample } from '../sim/types';

interface TelemetryChartsProps {
  samples: TelemetrySample[];
}

type ChartTab = 'pwm' | 'velocity' | 'sensors';

function buildPolyline(
  samples: TelemetrySample[],
  accessor: (s: TelemetrySample) => number,
  minVal: number,
  maxVal: number,
  width: number,
  height: number,
): string {
  if (samples.length < 2) return '';
  const span = Math.max(1e-5, maxVal - minVal);
  return samples
    .map((s, idx) => {
      const x = (idx / (samples.length - 1)) * width;
      const clamped = Math.max(minVal, Math.min(maxVal, accessor(s)));
      const norm = (clamped - minVal) / span;
      const y = height - norm * (height - 8) - 4;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export const TelemetryCharts: React.FC<TelemetryChartsProps> = ({ samples }) => {
  const [tab, setTab] = useState<ChartTab>('pwm');
  const w = 272;
  const h = 72;

  const latest = samples[samples.length - 1];

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-300">Live Signal Graph</span>
        <div className="flex items-center gap-0.5 rounded-lg bg-[#060A0D] p-0.5 border border-emerald-500/20">
          {([
            { id: 'pwm', label: 'PWM' },
            { id: 'velocity', label: 'Vel' },
            { id: 'sensors', label: 'HC-SR04' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-2 py-0.5 text-[10px] font-mono rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === t.id
                  ? 'bg-emerald-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-emerald-500/15 bg-[#060A0D] p-2">
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-16 overflow-visible" aria-label="Telemetry time-series chart">
          {/* Horizontal grid lines */}
          <line x1={0} y1={h / 2} x2={w} y2={h / 2} stroke="rgba(16,185,129,0.12)" strokeDasharray="3 3" />
          <line x1={0} y1={4} x2={w} y2={4} stroke="rgba(255,255,255,0.05)" />
          <line x1={0} y1={h - 4} x2={w} y2={h - 4} stroke="rgba(255,255,255,0.05)" />

          {tab === 'pwm' && (
            <>
              <polyline
                fill="none"
                stroke="#22D3EE"
                strokeWidth="1.75"
                points={buildPolyline(samples, (s) => s.pwmLeft, -255, 255, w, h)}
              />
              <polyline
                fill="none"
                stroke="#10B981"
                strokeWidth="1.75"
                points={buildPolyline(samples, (s) => s.pwmRight, -255, 255, w, h)}
              />
            </>
          )}

          {tab === 'velocity' && (
            <>
              <polyline
                fill="none"
                stroke="#10B981"
                strokeWidth="1.75"
                points={buildPolyline(samples, (s) => s.vLinear, -0.6, 0.6, w, h)}
              />
              <polyline
                fill="none"
                stroke="#22D3EE"
                strokeWidth="1.75"
                points={buildPolyline(samples, (s) => s.omega / 8, -0.6, 0.6, w, h)}
              />
            </>
          )}

          {tab === 'sensors' && (
            <>
              <polyline
                fill="none"
                stroke="#22D3EE"
                strokeWidth="1.6"
                points={buildPolyline(samples, (s) => s.frontCm, 0, 250, w, h)}
              />
              <polyline
                fill="none"
                stroke="#10B981"
                strokeWidth="1.4"
                points={buildPolyline(samples, (s) => s.leftCm, 0, 250, w, h)}
              />
              <polyline
                fill="none"
                stroke="#FACC15"
                strokeWidth="1.4"
                points={buildPolyline(samples, (s) => s.rightCm, 0, 250, w, h)}
              />
            </>
          )}
        </svg>

        {/* Legend with live values */}
        <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400 border-t border-white/5 pt-1.5">
          {tab === 'pwm' && (
            <>
              <span className="text-cyan-400">L: {latest ? latest.pwmLeft : 0}</span>
              <span className="text-slate-500">Range ±255</span>
              <span className="text-emerald-400">R: {latest ? latest.pwmRight : 0}</span>
            </>
          )}
          {tab === 'velocity' && (
            <>
              <span className="text-emerald-400">v: {latest ? latest.vLinear.toFixed(2) : '0.00'} m/s</span>
              <span className="text-cyan-400">ω: {latest ? latest.omega.toFixed(2) : '0.00'} rad/s</span>
            </>
          )}
          {tab === 'sensors' && (
            <>
              <span className="text-emerald-400">L: {latest ? latest.leftCm.toFixed(0) : 0}cm</span>
              <span className="text-cyan-400">F: {latest ? latest.frontCm.toFixed(0) : 0}cm</span>
              <span className="text-yellow-400">R: {latest ? latest.rightCm.toFixed(0) : 0}cm</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
