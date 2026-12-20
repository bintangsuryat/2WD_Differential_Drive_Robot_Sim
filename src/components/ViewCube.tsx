import React, { useEffect, useRef } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Home,
  RefreshCw,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import type { ViewPreset } from '../sim/types';

interface ViewCubeProps {
  cubeRef: React.RefCallback<HTMLDivElement>;
  autoOrbit: boolean;
  onSelectView: (preset: ViewPreset) => void;
  onOrbitDelta: (dAzimuth: number, dPolar: number) => void;
  onOrbitStep: (dAzimuth: number, dPolar: number) => void;
  onToggleAutoOrbit: () => void;
  onResetCamera: () => void;
}

const CUBE_SIZE = 64;
const HALF = CUBE_SIZE / 2;

export const ViewCube: React.FC<ViewCubeProps> = ({
  cubeRef,
  autoOrbit,
  onSelectView,
  onOrbitDelta,
  onOrbitStep,
  onToggleAutoOrbit,
  onResetCamera,
}) => {
  const dragRef = useRef<{ active: boolean; moved: boolean; x: number; y: number }>({
    active: false,
    moved: false,
    x: 0,
    y: 0,
  });

  const holdRef = useRef<{ timeout: number | null; interval: number | null; held: boolean }>({
    timeout: null,
    interval: null,
    held: false,
  });

  const stopHold = () => {
    if (holdRef.current.timeout !== null) {
      window.clearTimeout(holdRef.current.timeout);
      holdRef.current.timeout = null;
    }
    if (holdRef.current.interval !== null) {
      window.clearInterval(holdRef.current.interval);
      holdRef.current.interval = null;
    }
  };

  // Use window-level drag listeners without calling setPointerCapture on pointerdown
  // so normal clicks on the child <button> faces always fire reliably!
  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      if (!dragRef.current.active) return;
      const dx = e.clientX - dragRef.current.x;
      const dy = e.clientY - dragRef.current.y;
      if (Math.hypot(dx, dy) > 4) {
        dragRef.current.moved = true;
      }
      if (dragRef.current.moved) {
        dragRef.current.x = e.clientX;
        dragRef.current.y = e.clientY;
        onOrbitDelta(-dx * 0.011, -dy * 0.011);
      }
    };

    const handleUp = () => {
      stopHold();
      if (!dragRef.current.active) return;
      dragRef.current.active = false;
      window.setTimeout(() => {
        dragRef.current.moved = false;
      }, 0);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      stopHold();
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [onOrbitDelta]);

  const handlePointerDown = (e: React.PointerEvent) => {
    dragRef.current = { active: true, moved: false, x: e.clientX, y: e.clientY };
  };

  const triggerFace = (e: React.MouseEvent, preset: ViewPreset) => {
    e.stopPropagation();
    if (dragRef.current.moved) return;
    onSelectView(preset);
  };

  const startArrowHold = (e: React.PointerEvent, dAz: number, dPol: number) => {
    e.stopPropagation();
    stopHold();
    holdRef.current.held = false;
    holdRef.current.timeout = window.setTimeout(() => {
      holdRef.current.held = true;
      holdRef.current.interval = window.setInterval(() => {
        onOrbitDelta(dAz * 0.055, dPol * 0.055);
      }, 16);
    }, 180);
  };

  const triggerArrowClick = (e: React.MouseEvent, stepAz: number, stepPol: number) => {
    e.stopPropagation();
    const wasHeld = holdRef.current.held;
    holdRef.current.held = false;
    stopHold();
    if (!wasHeld) {
      onOrbitStep(stepAz, stepPol);
    }
  };

  const faceBaseClass =
    'absolute inset-0 flex items-center justify-center select-none text-[10px] font-mono font-semibold tracking-wider uppercase border border-emerald-400/35 bg-[#0D171C]/95 text-slate-100 hover:bg-emerald-500 hover:text-slate-950 hover:border-emerald-300 transition-colors cursor-grab active:cursor-grabbing [backface-visibility:hidden]';

  const arrowBtnClass =
    'absolute z-20 flex h-5 w-5 items-center justify-center rounded-full bg-[#0A1318]/90 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500 hover:text-slate-950 hover:border-emerald-300 transition-colors cursor-pointer';

  return (
    <div
      className="pointer-events-auto flex flex-col items-end sm:items-center gap-1.5 select-none w-[112px] sm:w-auto scale-[0.86] sm:scale-100 origin-top-right"
      aria-label="3D ViewCube Navigation"
      data-testid="viewcube-widget"
    >
      {/* Top action strip: Home, Isometric, Top & Bottom */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onResetCamera}
          title="Home Isometric View"
          aria-label="Reset camera to home isometric view"
          className="flex h-6 w-6 items-center justify-center rounded-md cyprox-surface text-emerald-300 hover:text-white hover:border-emerald-400/60 transition-colors cursor-pointer"
        >
          <Home className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onSelectView('iso')}
          className="h-6 px-2 rounded-md cyprox-surface text-[10px] font-mono font-medium text-slate-200 hover:text-emerald-300 hover:border-emerald-400/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          ISO
        </button>
        <button
          type="button"
          onClick={() => onSelectView('top')}
          className="h-6 px-2 rounded-md cyprox-surface text-[10px] font-mono font-medium text-slate-200 hover:text-emerald-300 hover:border-emerald-400/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          TOP
        </button>
        <button
          type="button"
          onClick={() => onSelectView('bottom')}
          title="Bottom View (auto Floating Lab)"
          className="h-6 px-2 rounded-md cyprox-surface text-[10px] font-mono font-medium text-cyan-300 hover:text-white hover:border-cyan-400/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          BOT
        </button>
      </div>

      {/* Autodesk Inventor-style Draggable 3D Cube + 4-Way Orbit Ring */}
      <div
        className="relative flex items-center justify-center touch-none cursor-grab active:cursor-grabbing"
        style={{ width: 126, height: 126, perspective: 460 }}
        onPointerDown={handlePointerDown}
        onDragStart={(e) => e.preventDefault()}
        title="Drag kubus untuk memutar bebas 360°, atau klik sisi/panah"
      >
        {/* Compass orbit ring behind cube */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-2.5 rounded-full border border-emerald-500/20 z-0"
        />

        {/* 4 Cardinal Orbit Buttons (click to step, hold to spin smoothly) */}
        <button
          type="button"
          aria-label="Orbit Up"
          title="Putar kamera ke atas (tahan untuk memutar terus)"
          onPointerDown={(e) => startArrowHold(e, 0, -1)}
          onClick={(e) => triggerArrowClick(e, 0, -0.38)}
          className={`${arrowBtnClass} top-0 left-1/2 -translate-x-1/2`}
        >
          <ChevronUp className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          aria-label="Orbit Down"
          title="Putar kamera ke bawah (tahan untuk memutar terus)"
          onPointerDown={(e) => startArrowHold(e, 0, 1)}
          onClick={(e) => triggerArrowClick(e, 0, 0.38)}
          className={`${arrowBtnClass} bottom-0 left-1/2 -translate-x-1/2`}
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          aria-label="Orbit Left"
          title="Putar kamera ke kiri 45° (tahan untuk berputar 360°)"
          onPointerDown={(e) => startArrowHold(e, -1, 0)}
          onClick={(e) => triggerArrowClick(e, -Math.PI / 4, 0)}
          className={`${arrowBtnClass} left-0 top-1/2 -translate-y-1/2`}
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          aria-label="Orbit Right"
          title="Putar kamera ke kanan 45° (tahan untuk berputar 360°)"
          onPointerDown={(e) => startArrowHold(e, 1, 0)}
          onClick={(e) => triggerArrowClick(e, Math.PI / 4, 0)}
          className={`${arrowBtnClass} right-0 top-1/2 -translate-y-1/2`}
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>

        {/* 3D CSS Cube synced 1-to-1 with World axes & camera orientation */}
        <div
          ref={cubeRef}
          style={{
            width: CUBE_SIZE,
            height: CUBE_SIZE,
            transformStyle: 'preserve-3d',
            transform: 'rotateX(-28deg) rotateY(40deg)',
          }}
          className="relative z-10"
        >
          {/* FRONT (+X world) */}
          <button
            type="button"
            draggable={false}
            onDragStart={(e) => e.preventDefault()}
            onClick={(e) => triggerFace(e, 'front')}
            aria-label="Front View"
            className={faceBaseClass}
            style={{ transform: `rotateY(90deg) translateZ(${HALF}px)` }}
          >
            FRONT
          </button>

          {/* BACK (-X world) */}
          <button
            type="button"
            draggable={false}
            onDragStart={(e) => e.preventDefault()}
            onClick={(e) => triggerFace(e, 'back')}
            aria-label="Back View"
            className={faceBaseClass}
            style={{ transform: `rotateY(-90deg) translateZ(${HALF}px)` }}
          >
            BACK
          </button>

          {/* RIGHT (+Z world) */}
          <button
            type="button"
            draggable={false}
            onDragStart={(e) => e.preventDefault()}
            onClick={(e) => triggerFace(e, 'right')}
            aria-label="Right View"
            className={faceBaseClass}
            style={{ transform: `rotateY(0deg) translateZ(${HALF}px)` }}
          >
            RIGHT
          </button>

          {/* LEFT (-Z world) */}
          <button
            type="button"
            draggable={false}
            onDragStart={(e) => e.preventDefault()}
            onClick={(e) => triggerFace(e, 'left')}
            aria-label="Left View"
            className={faceBaseClass}
            style={{ transform: `rotateY(180deg) translateZ(${HALF}px)` }}
          >
            LEFT
          </button>

          {/* TOP (+Y world) */}
          <button
            type="button"
            draggable={false}
            onDragStart={(e) => e.preventDefault()}
            onClick={(e) => triggerFace(e, 'top')}
            aria-label="Top View"
            className={`${faceBaseClass} text-emerald-300`}
            style={{ transform: `rotateX(90deg) translateZ(${HALF}px)` }}
          >
            TOP
          </button>

          {/* BOTTOM (-Y world) */}
          <button
            type="button"
            draggable={false}
            onDragStart={(e) => e.preventDefault()}
            onClick={(e) => triggerFace(e, 'bottom')}
            aria-label="Bottom View"
            className={`${faceBaseClass} text-cyan-300`}
            style={{ transform: `rotateX(-90deg) translateZ(${HALF}px)` }}
          >
            BOT
          </button>
        </div>
      </div>

      {/* Bottom quick-rotate & 360 Auto-Spin strip */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onOrbitStep(-Math.PI / 4, 0)}
          aria-label="Rotate Left 45 Degrees"
          title="Putar 45° ke kiri"
          className="flex items-center gap-0.5 px-1.5 py-0.5 rounded cyprox-surface text-[10px] font-mono text-slate-300 hover:text-emerald-300 hover:border-emerald-400/50 transition-colors cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
          <span>45°</span>
        </button>

        <button
          type="button"
          onClick={onToggleAutoOrbit}
          aria-label={autoOrbit ? 'Stop Auto-Spin 360' : 'Start Auto-Spin 360'}
          aria-pressed={autoOrbit}
          title="Putar otomatis 360° melihat seluruh sisi robot"
          className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-mono transition-colors cursor-pointer ${
            autoOrbit
              ? 'bg-emerald-500 border-emerald-400 text-slate-950 font-semibold'
              : 'cyprox-surface text-slate-300 hover:text-cyan-300 hover:border-cyan-400/50'
          }`}
        >
          <RefreshCw className={`h-3 w-3 ${autoOrbit ? 'animate-spin' : ''}`} />
          <span>360°</span>
        </button>

        <button
          type="button"
          onClick={() => onOrbitStep(Math.PI / 4, 0)}
          aria-label="Rotate Right 45 Degrees"
          title="Putar 45° ke kanan"
          className="flex items-center gap-0.5 px-1.5 py-0.5 rounded cyprox-surface text-[10px] font-mono text-slate-300 hover:text-emerald-300 hover:border-emerald-400/50 transition-colors cursor-pointer"
        >
          <span>45°</span>
          <RotateCw className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
};
