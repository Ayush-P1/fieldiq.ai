import React from 'react';
import type { EvaluationResult } from '../types/field';
import { getScoreColor, getScoreBarColor } from '../utils/evaluationEngine';
import { Swords } from 'lucide-react';

interface FieldComparisonProps {
  userEval: EvaluationResult;
  aiEval: EvaluationResult;
  comparisonSummary: string;
}

interface CompareRowProps {
  label: string;
  userVal: number;
  aiVal: number;
}

function CompareRow({ label, userVal, aiVal }: CompareRowProps) {
  const diff = userVal - aiVal;
  return (
    <div className="mb-3">
      <div className="flex justify-between text-xs mb-1">
        <span className={`font-bold ${getScoreColor(userVal)}`}>{userVal}</span>
        <span className="text-slate-400">{label}</span>
        <span className={`font-bold ${getScoreColor(aiVal)}`}>{aiVal}</span>
      </div>
      <div className="flex gap-1 h-2">
        {/* User bar (left, fills right-to-left) */}
        <div className="flex-1 bg-slate-700/60 rounded-l-full overflow-hidden flex justify-end">
          <div
            className={`h-full rounded-l-full score-bar ${getScoreBarColor(userVal)}`}
            style={{ width: `${userVal}%` }}
          />
        </div>
        {/* Divider */}
        <div className="w-0.5 bg-slate-500" />
        {/* AI bar (right, fills left-to-right) */}
        <div className="flex-1 bg-slate-700/60 rounded-r-full overflow-hidden">
          <div
            className={`h-full rounded-r-full score-bar bg-yellow-500`}
            style={{ width: `${aiVal}%` }}
          />
        </div>
      </div>
      {Math.abs(diff) > 5 && (
        <p className="text-right text-xs mt-0.5 text-slate-400">
          {diff > 0 ? `You +${diff}` : `Optimal +${Math.abs(diff)}`}
        </p>
      )}
    </div>
  );
}

export default function FieldComparison({ userEval, aiEval, comparisonSummary }: FieldComparisonProps) {
  const scoreDiff = userEval.overallScore - aiEval.overallScore;

  return (
    <div className="card panel-fade">
      <div className="card-head">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-800/60">
            <Swords size={14} className="text-rose-400" />
          </div>
          <div className="min-w-0">
            <h2 className="card-title">Field Battle</h2>
            <p className="card-sub">Your field vs the optimal setup</p>
          </div>
        </div>
      </div>

      {/* Big score comparison */}
      <div className="tile mb-4">
        <div className="grid grid-cols-3 items-center gap-2">
          {/* User score */}
          <div className="text-center">
            <p className="label mb-1">Your field</p>
            <p className={`tabular font-mono text-2xl font-black ${getScoreColor(userEval.overallScore)}`}>
              {userEval.overallScore}
            </p>
            <p className="text-[11px] text-slate-500">/100</p>
          </div>

          {/* VS */}
          <div className="text-center">
            <p className="text-sm font-black tracking-wider text-slate-500">VS</p>
            <p className={`mt-1 text-[11px] font-semibold ${scoreDiff >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {scoreDiff > 0 ? `You +${scoreDiff}` : scoreDiff < 0 ? `Optimal +${Math.abs(scoreDiff)}` : 'Tied'}
            </p>
          </div>

          {/* AI score */}
          <div className="text-center">
            <p className="label mb-1">Optimal field</p>
            <p className="tabular font-mono text-2xl font-black text-amber-400">
              {aiEval.overallScore}
            </p>
            <p className="text-[11px] text-slate-500">/100</p>
          </div>
        </div>
      </div>

      {/* Stat comparison */}
      <div className="mb-4">
        <div className="flex justify-between text-xs text-slate-500 mb-2">
          <span className="text-green-300 font-semibold">You</span>
          <span>Metric</span>
          <span className="text-slate-300 font-semibold">Optimal</span>
        </div>
        <CompareRow label="Leg-Side" userVal={userEval.legSideCoverage} aiVal={aiEval.legSideCoverage} />
        <CompareRow label="Off-Side" userVal={userEval.offSideCoverage} aiVal={aiEval.offSideCoverage} />
        <CompareRow label="Boundary" userVal={userEval.boundaryProtection} aiVal={aiEval.boundaryProtection} />
        <CompareRow label="Inner Circle" userVal={userEval.innerCircleCoverage} aiVal={aiEval.innerCircleCoverage} />
      </div>

      {/* Exposed zones comparison */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <div>
          <p className="text-xs text-slate-500 mb-1.5">Your Exposed Zones</p>
          {userEval.exposedZones.length === 0 ? (
            <p className="text-xs text-green-400">✓ None critical</p>
          ) : (
            <div className="space-y-1">
              {userEval.exposedZones.map((z, i) => (
                <span key={i} className="block text-xs px-2 py-0.5 bg-red-900/30 text-red-300 rounded border border-red-800/30">
                  {z}
                </span>
              ))}
            </div>
          )}
        </div>
        <div>
          <p className="text-xs text-slate-500 mb-1.5">Optimal exposed zones</p>
          {aiEval.exposedZones.length === 0 ? (
            <p className="text-xs text-green-400">✓ None critical</p>
          ) : (
            <div className="space-y-1">
              {aiEval.exposedZones.map((z, i) => (
                <span key={i} className="block text-xs px-2 py-0.5 bg-yellow-900/30 text-yellow-300 rounded border border-yellow-800/30">
                  {z}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Summary */}
      <div className="tile tile-tight text-[11px] italic leading-relaxed text-slate-300">
        {comparisonSummary}
      </div>
    </div>
  );
}
