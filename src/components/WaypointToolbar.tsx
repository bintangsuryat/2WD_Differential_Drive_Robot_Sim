import React from 'react';
import { MapPin, Trash2, Undo2 } from 'lucide-react';

interface WaypointToolbarProps {
  waypointCount: number;
  waypointRunning: boolean;
  onRemoveLast: () => void;
  onClearAll: () => void;
  className?: string;
}

export const WaypointToolbar: React.FC<WaypointToolbarProps> = ({
  waypointCount,
  waypointRunning,
  onRemoveLast,
  onClearAll,
  className = '',
}) => {
  const hasWaypoints = waypointCount > 0;

  return (
    <div
      role="toolbar"
      aria-label="Waypoint Management Toolbar"
      data-testid="waypoint-toolbar"
      className={`pointer-events-auto flex items-center gap-1.5 sm:gap-2 rounded-2xl cyprox-surface px-2.5 sm:px-3 py-1.5 shadow-lg ${className}`}
    >
      <div className="flex items-center gap-1.5 pr-1.5 border-r border-emerald-500/20">
        <MapPin
          className={`h-3.5 w-3.5 shrink-0 ${
            waypointRunning
              ? 'text-amber-400 animate-pulse'
              : hasWaypoints
                ? 'text-cyan-400'
                : 'text-slate-400'
          }`}
        />
        <span className="text-[11px] font-medium text-slate-300 whitespace-nowrap">
          Waypoints
        </span>
        <span
          data-testid="waypoint-toolbar-count"
          className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-md font-mono text-[11px] font-semibold ${
            hasWaypoints
              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/35'
              : 'bg-[#060A0D] text-slate-500 border border-white/10'
          }`}
        >
          {waypointCount}
        </span>
      </div>

      <button
        type="button"
        onClick={onRemoveLast}
        disabled={!hasWaypoints}
        aria-label="Remove Last Waypoint"
        title="Hapus waypoint terakhir"
        className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 ${
          hasWaypoints
            ? 'bg-[#060A0D] border-white/15 text-slate-200 hover:text-amber-300 hover:border-amber-400/40 cursor-pointer'
            : 'bg-[#060A0D]/60 border-white/5 text-slate-600 cursor-not-allowed'
        }`}
      >
        <Undo2 className="h-3.5 w-3.5" />
        <span>Undo</span>
      </button>

      <button
        type="button"
        onClick={onClearAll}
        disabled={!hasWaypoints}
        aria-label="Clear All Waypoints"
        title="Hapus semua waypoint"
        className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 ${
          hasWaypoints
            ? 'bg-rose-500/15 border-rose-500/40 text-rose-300 hover:bg-rose-500/25 hover:text-rose-200 cursor-pointer'
            : 'bg-[#060A0D]/60 border-white/5 text-slate-600 cursor-not-allowed'
        }`}
      >
        <Trash2 className="h-3.5 w-3.5" />
        <span>Clear Waypoints</span>
      </button>
    </div>
  );
};
