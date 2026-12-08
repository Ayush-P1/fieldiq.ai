import React from 'react';
import { Lock, Unlock, RotateCcw, Activity, Users } from 'lucide-react';
interface FieldControlsProps {
  fielderCount: number;
  isLocked: boolean;
  hasAnalysis: boolean;
  isAnalysing: boolean;
  onLock: () => void;
  onUnlock: () => void;
  onReset: () => void;
  onAnalyse: () => void;
}

export default function FieldControls({
  fielderCount,
  isLocked,
  hasAnalysis,
  isAnalysing,
  onLock,
  onUnlock,
  onReset,
  onAnalyse,
}: FieldControlsProps) {
  return (
    <div className="tile flex flex-wrap items-center gap-3 px-4 py-3">
      {/* Fielder count + lock state */}
      <div className="flex items-center gap-2">
        <Users size={13} className="text-emerald-400" />
        <span className="tabular font-mono text-xs font-bold text-slate-200">{fielderCount}/9</span>
        <span className="text-[11px] text-slate-500">fielders</span>
        <span className={isLocked ? 'chip chip-amber' : 'chip chip-green'}>
          {isLocked ? 'Locked' : 'Editing'}
        </span>
      </div>

      <div className="flex-1" />

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={onReset} className="btn btn-ghost btn-sm">
          <RotateCcw size={12} />
          Reset
        </button>

        {!isLocked ? (
          <button onClick={onLock} className="btn btn-amber btn-sm">
            <Lock size={12} />
            Lock field
          </button>
        ) : (
          <button onClick={onUnlock} className="btn btn-ghost btn-sm">
            <Unlock size={12} />
            Unlock
          </button>
        )}

        <button onClick={onAnalyse} disabled={isAnalysing} className="btn btn-primary btn-sm">
          <Activity size={12} className={isAnalysing ? 'ai-thinking' : ''} />
          {isAnalysing ? 'Analysing…' : hasAnalysis ? 'Re-analyse' : 'Analyse my field'}
        </button>
      </div>
    </div>
  );
}
