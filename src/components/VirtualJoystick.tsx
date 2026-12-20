import React, { useRef, useState } from 'react';

interface VirtualJoystickProps {
  onChange: (x: number, y: number) => void;
  disabled?: boolean;
}

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({ onChange, disabled = false }) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const draggingRef = useRef(false);

  const radius = 56;

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > radius) {
      dx = (dx / dist) * radius;
      dy = (dy / dist) * radius;
    }

    const normX = Math.round((dx / radius) * 100) / 100;
    const normY = Math.round((-dy / radius) * 100) / 100; // Up = +1 forward
    setKnob({ x: dx, y: dy });
    onChange(normX, normY);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (disabled) return;
    draggingRef.current = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!draggingRef.current || disabled) return;
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setKnob({ x: 0, y: 0 });
    onChange(0, 0);
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        ref={padRef}
        role="application"
        aria-label="Robot Motion Joystick"
        data-testid="virtual-joystick"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative h-36 w-36 rounded-full border border-emerald-500/20 bg-[#060A0D] select-none touch-none ${
          disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-crosshair'
        }`}
      >
        {/* Precision crosshairs & concentric ring */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-4 rounded-full border border-dashed border-emerald-500/20"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 right-3 h-px bg-emerald-500/15"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-3 bottom-3 w-px bg-emerald-500/15"
        />

        {/* Cardinal directional hints */}
        <span className="pointer-events-none absolute top-1.5 left-1/2 -translate-x-1/2 text-[9px] font-mono text-slate-500">
          FWD
        </span>
        <span className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 text-[9px] font-mono text-slate-500">
          REV
        </span>
        <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[9px] font-mono text-slate-500">
          L
        </span>
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-mono text-slate-500">
          R
        </span>

        {/* Draggable thumb puck */}
        <div
          style={{
            transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))`,
          }}
          className="pointer-events-none absolute left-1/2 top-1/2 h-11 w-11 rounded-full border-2 border-emerald-300 bg-emerald-500 shadow-[0_0_18px_rgba(16,185,129,0.45)] flex items-center justify-center"
        >
          <div className="h-2.5 w-2.5 rounded-full bg-slate-950" />
        </div>
      </div>

      <div className="flex items-center justify-between w-full text-[11px] font-mono text-slate-400 tabular-nums px-1">
        <span>Steer: {(knob.x / radius).toFixed(2)}</span>
        <span>Throttle: {(-knob.y / radius).toFixed(2)}</span>
      </div>
    </div>
  );
};
