import React, { useEffect, useRef, useState } from 'react';

interface VirtualJoystickProps {
  onChange: (x: number, y: number) => void;
  disabled?: boolean;
}

const DIRECTION_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({ onChange, disabled = false }) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [pointerKnob, setPointerKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [kbKnob, setKbKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const draggingRef = useRef(false);
  const keysDownRef = useRef<Set<string>>(new Set());

  const radius = 56;

  useEffect(() => {
    const syncKeyboardKnob = () => {
      if (disabled) {
        setKbKnob({ x: 0, y: 0 });
        return;
      }
      const keys = keysDownRef.current;
      const kbY =
        (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
        (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      const kbX =
        (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
        (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);

      if (kbX === 0 && kbY === 0) {
        setKbKnob({ x: 0, y: 0 });
        return;
      }
      const mag = Math.hypot(kbX, kbY);
      setKbKnob({
        x: (kbX / mag) * radius,
        y: (-kbY / mag) * radius, // Up = negative screen Y
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!DIRECTION_KEYS.has(e.code)) return;
      if (keysDownRef.current.has(e.code)) return;
      keysDownRef.current.add(e.code);
      syncKeyboardKnob();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (!keysDownRef.current.has(e.code)) return;
      keysDownRef.current.delete(e.code);
      syncKeyboardKnob();
    };

    const onBlur = () => {
      if (keysDownRef.current.size === 0) return;
      keysDownRef.current.clear();
      syncKeyboardKnob();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [disabled]);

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
    setPointerKnob({ x: dx, y: dy });
    onChange(normX, normY);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (disabled) return;
    draggingRef.current = true;
    setDragging(true);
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
    setDragging(false);
    setPointerKnob({ x: 0, y: 0 });
    onChange(0, 0);
  };

  // Pointer drag takes precedence; otherwise mirror active WASD / Arrow keyboard input
  const activeKnob = dragging ? pointerKnob : kbKnob;
  const steer = activeKnob.x / radius;
  const throttle = -activeKnob.y / radius;

  const isFwd = throttle > 0.2;
  const isRev = throttle < -0.2;
  const isLeft = steer < -0.2;
  const isRight = steer > 0.2;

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

        {/* Cardinal directional hints (highlight when active via keyboard or drag) */}
        <span
          className={`pointer-events-none absolute top-1.5 left-1/2 -translate-x-1/2 text-[9px] font-mono transition-colors ${
            isFwd ? 'text-emerald-300 font-semibold' : 'text-slate-500'
          }`}
        >
          FWD
        </span>
        <span
          className={`pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 text-[9px] font-mono transition-colors ${
            isRev ? 'text-emerald-300 font-semibold' : 'text-slate-500'
          }`}
        >
          REV
        </span>
        <span
          className={`pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[9px] font-mono transition-colors ${
            isLeft ? 'text-emerald-300 font-semibold' : 'text-slate-500'
          }`}
        >
          L
        </span>
        <span
          className={`pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-mono transition-colors ${
            isRight ? 'text-emerald-300 font-semibold' : 'text-slate-500'
          }`}
        >
          R
        </span>

        {/* Draggable / keyboard-driven thumb puck */}
        <div
          data-testid="virtual-joystick-knob"
          style={{
            transform: `translate(calc(-50% + ${activeKnob.x}px), calc(-50% + ${activeKnob.y}px))`,
          }}
          className={`pointer-events-none absolute left-1/2 top-1/2 h-11 w-11 rounded-full border-2 border-emerald-300 bg-emerald-500 shadow-[0_0_18px_rgba(16,185,129,0.45)] flex items-center justify-center ${
            dragging ? '' : 'transition-transform duration-75 ease-out'
          }`}
        >
          <div className="h-2.5 w-2.5 rounded-full bg-slate-950" />
        </div>
      </div>

      <div className="flex items-center justify-between w-full text-[11px] font-mono text-slate-400 tabular-nums px-1">
        <span>Steer: {steer.toFixed(2)}</span>
        <span>Throttle: {throttle.toFixed(2)}</span>
      </div>
    </div>
  );
};
