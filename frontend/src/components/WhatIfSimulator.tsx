import React from 'react';
import type { EvaluationResult } from '../types/field';
import { getScoreColor } from '../utils/evaluationEngine';
import { FlaskConical, RotateCcw, History } from 'lucide-react';

interface WhatIfSimulatorProps {
  originalScore: EvaluationResult | null;
  currentScore: EvaluationResult;
  onRestoreOriginal: () => void;
  hasOriginal: boolean;
}

export default function WhatIfSimulator({
  originalScore,
  currentScore,
  onRestoreOriginal,
  hasOriginal,
}: WhatIfSimulatorProps) {
  const improvement = originalScore
    ? currentScore.overallScore - originalScore.overallScore
    : 0;

  return (
    <div className="card panel-fade">
      <div className="card-head">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-800/60">
            <FlaskConical size={14} className="text-cyan-400" />
          </div>
          <div className="min-w-0">
            <h2 className="card-title">What-If Simulator</h2>
            <p className="card-sub">Every move, re-scored live</p>
          </div>
        </div>
        {hasOriginal && (
          <button onClick={onRestoreOriginal} className="btn btn-ghost btn-sm">
            <RotateCcw size={11} />
            Restore
          </button>
        )}
      </div>

      <p className="mb-4 text-[11px] leading-relaxed text-slate-400">
        Drag fielders on the ground to experiment with placements. Scores update in real-time as you move fielders.
      </p>

      {/* Score comparison */}
      <div className="mb-4 grid grid-cols-2 gap-2">
        {/* Current score */}
        <div className="tile text-center">
          <p className="label mb-1">Current score</p>
          <p className={`tabular font-mono text-xl font-black ${getScoreColor(currentScore.overallScore)}`}>
            {currentScore.overallScore}
          </p>
          <p className="text-[11px] text-slate-500">/100</p>
        </div>

        {/* Original or improvement */}
        {originalScore ? (
          <div className="tile text-center">
            <p className="label mb-1 flex items-center justify-center gap-1">
              <History size={10} className="text-slate-500" /> Original score
            </p>
            <p className="tabular font-mono text-xl font-black text-slate-400">
              {originalScore.overallScore}
            </p>
            <p className="text-[11px] text-slate-500">/100</p>
          </div>
        ) : (
          <div className="tile text-center">
            <p className="label mb-1">Improvement</p>
            <p className="tabular font-mono text-xl font-black text-slate-500">—</p>
            <p className="text-[11px] leading-tight text-slate-500">Move a fielder to track</p>
          </div>
        )}
      </div>

      {/* Improvement banner */}
      {hasOriginal && (
        <div className={`mb-4 rounded-inner border p-3 text-center ${
          improvement > 0
            ? 'bg-green-950/30 border-green-900/40'
            : improvement < 0
            ? 'bg-red-950/30 border-red-900/40'
            : 'bg-slate-700/30 border-slate-600/30'
        }`}>
          <p className={`text-sm font-bold ${
            improvement > 0 ? 'text-green-400' : improvement < 0 ? 'text-red-400' : 'text-slate-400'
          }`}>
            {improvement > 0
              ? `▲ Score improved by ${improvement} points`
              : improvement < 0
              ? `▼ Score dropped by ${Math.abs(improvement)} points`
              : 'No change from original'}
          </p>
          {improvement !== 0 && (
            <p className="text-xs text-slate-400 mt-0.5">
              {improvement > 0
                ? 'Great adjustment! Your field is improving.'
                : 'Consider reverting this change.'}
            </p>
          )}
        </div>
      )}

      {/* Metric changes */}
      {originalScore && (
        <div className="space-y-2">
          <p className="label">Metric changes</p>
          {[
            { label: 'Leg-Side', orig: originalScore.legSideCoverage, curr: currentScore.legSideCoverage },
            { label: 'Off-Side', orig: originalScore.offSideCoverage, curr: currentScore.offSideCoverage },
            { label: 'Boundary', orig: originalScore.boundaryProtection, curr: currentScore.boundaryProtection },
            { label: 'Inner Circle', orig: originalScore.innerCircleCoverage, curr: currentScore.innerCircleCoverage },
          ].map(({ label, orig, curr }) => {
            const diff = curr - orig;
            return (
              <div key={label} className="flex items-center gap-2 text-xs">
                <span className="text-slate-400 w-20">{label}</span>
                <span className="text-slate-500">{orig}</span>
                <span className="text-slate-600">→</span>
                <span className={getScoreColor(curr)}>{curr}</span>
                {diff !== 0 && (
                  <span className={`ml-auto font-semibold ${diff > 0 ? 'text-green-400' : 'text-red-400'}`}>
                    {diff > 0 ? `+${diff}` : diff}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Instructions */}
      <div className="tile tile-tight mt-4">
        <p className="label mb-1.5">How to use</p>
        <ul className="space-y-1 text-[11px] text-slate-400">
          <li>• Drag any fielder (numbered circles) to reposition</li>
          <li>• Scores update automatically after each move</li>
          <li>Run an analysis to compare field coverage</li>
          <li>Use Auto-set to try the optimal arrangement</li>
        </ul>
      </div>
    </div>
  );
}
