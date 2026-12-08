import React from 'react';
import type { EvaluationResult } from '../types/field';
import { getScoreColor, getScoreBarColor } from '../utils/evaluationEngine';
import { AlertTriangle, CheckCircle2, TrendingUp, Map, ShieldCheck, Gauge } from 'lucide-react';

interface FieldAnalysisProps {
  evaluation: EvaluationResult;
  showHeatmap: boolean;
  onToggleHeatmap: () => void;
  prevScore?: number;
}

interface ScoreBarProps {
  label: string;
  value: number;
}

function ScoreBar({ label, value }: ScoreBarProps) {
  const barColor = getScoreBarColor(value);
  return (
    <div className="tile tile-tight">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="truncate text-[11px] font-medium text-slate-300">{label}</span>
        <span className={`tabular font-mono text-xs font-bold ${getScoreColor(value)}`}>
          {value}<span className="font-sans text-[11px] font-normal text-slate-500">/100</span>
        </span>
      </div>
      <div className="meter">
        <span className={`score-bar ${barColor}`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

export default function FieldAnalysis({ evaluation, showHeatmap, onToggleHeatmap, prevScore }: FieldAnalysisProps) {
  const scoreDiff = prevScore !== undefined ? evaluation.overallScore - prevScore : null;

  return (
    <div className="card panel-fade">
      {/* Header */}
      <div className="card-head">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-800/60">
            <TrendingUp size={14} className="text-sky-400" />
          </div>
          <div className="min-w-0">
            <h2 className="card-title">Live Field Metrics</h2>
            <p className="card-sub truncate">Real-time coverage &amp; analytics</p>
          </div>
        </div>
        <button
          onClick={onToggleHeatmap}
          className={`btn btn-sm ${showHeatmap ? 'btn-primary' : 'btn-ghost'}`}
        >
          <Map size={12} />
          {showHeatmap ? 'Heatmap on' : 'Heatmap off'}
        </button>
      </div>

      {/* Overall score card with tactical gauge */}
      <div className="mb-4 rounded-inner border border-slate-800/90 bg-gradient-to-b from-slate-800/40 to-slate-900/60 p-4 text-center">
        <div className="flex items-center justify-center gap-1.5 mb-1 text-slate-400">
          <Gauge size={13} className="text-slate-400" />
          <p className="text-[11px] font-bold uppercase tracking-wider">Overall Tactical Rating</p>
        </div>
        
        <div className="flex items-center justify-center gap-2 my-1">
          <span className={`text-5xl font-black font-mono tracking-tight ${getScoreColor(evaluation.overallScore)}`}>
            {evaluation.overallScore}
          </span>
          <div className="text-left">
            <span className="text-xl text-slate-500 font-light block leading-none">/100</span>
            {scoreDiff !== null && scoreDiff !== 0 && (
              <span className={`text-xs font-bold block mt-1 ${scoreDiff > 0 ? 'text-green-400' : 'text-red-400'}`}>
                {scoreDiff > 0 ? `▲ +${scoreDiff}` : `▼ ${scoreDiff}`}
              </span>
            )}
          </div>
        </div>

        {/* Qualitative label */}
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold mt-2 border" style={{
          backgroundColor: evaluation.overallScore >= 75 ? 'rgba(34,197,94,0.1)' : evaluation.overallScore >= 50 ? 'rgba(234,179,8,0.1)' : 'rgba(239,68,68,0.1)',
          borderColor: evaluation.overallScore >= 75 ? 'rgba(34,197,94,0.3)' : evaluation.overallScore >= 50 ? 'rgba(234,179,8,0.3)' : 'rgba(239,68,68,0.3)',
          color: evaluation.overallScore >= 75 ? '#4ade80' : evaluation.overallScore >= 50 ? '#facc15' : '#f87171'
        }}>
          <ShieldCheck size={13} />
          {evaluation.overallScore >= 80 ? 'Superior Captaincy'
            : evaluation.overallScore >= 65 ? 'Solid Tactical Setup'
            : evaluation.overallScore >= 50 ? 'Vulnerable Balance'
            : 'Dangerous Gaps Exposed'}
        </div>
      </div>

      {/* Score breakdown in 2x2 grid */}
      <div className="mb-3 grid grid-cols-2 gap-2">
        <ScoreBar label="Leg-Side" value={evaluation.legSideCoverage} />
        <ScoreBar label="Off-Side" value={evaluation.offSideCoverage} />
        <ScoreBar label="Boundary" value={evaluation.boundaryProtection} />
        <ScoreBar label="Inner Ring" value={evaluation.innerCircleCoverage} />
      </div>

      {/* Exposed zones alert */}
      {evaluation.exposedZones.length > 0 ? (
        <div className="mb-3 rounded-inner border border-red-900/50 bg-red-950/25 p-3">
          <div className="flex items-center gap-1.5 mb-2">
            <AlertTriangle size={13} className="text-red-400 flex-shrink-0" />
            <p className="text-xs font-bold text-red-300">Vulnerable Scoring Channels</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {evaluation.exposedZones.map((zone, i) => (
              <span
                key={i}
                className="text-[11px] font-medium px-2 py-0.5 bg-red-900/40 text-red-200 border border-red-800/60 rounded-md"
              >
                {zone}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="mb-3 flex items-center gap-2 rounded-inner border border-emerald-900/50 bg-emerald-950/25 p-3">
          <CheckCircle2 size={14} className="text-green-400" />
          <p className="text-xs font-semibold text-green-300">No major critical scoring zones left unprotected!</p>
        </div>
      )}

      {/* Top Zone coverage details */}
      {evaluation.zoneScores.length > 0 && (
        <div className="tile">
          <p className="label mb-2">Zone protection depth</p>
          <div className="space-y-1.5">
            {evaluation.zoneScores
              .sort((a, b) => b.probability - a.probability)
              .slice(0, 6)
              .map((zs, i) => {
                const pct = Math.round(zs.coverage * 100);
                return (
                  <div key={i} className="flex items-center gap-2 text-xs">
                    <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${zs.coverage >= 0.65 ? 'bg-green-500' : zs.coverage >= 0.35 ? 'bg-yellow-500' : 'bg-red-500'}`} />
                    <span className="flex-1 truncate text-slate-300">{zs.zoneName}</span>
                    <span className="tabular font-mono text-[11px] text-slate-500">{(zs.probability * 100).toFixed(0)}%</span>
                    <div className="meter w-12">
                      <span className={getScoreBarColor(pct)} style={{ width: `${pct}%` }} />
                    </div>
                    <span className={`tabular w-7 text-right font-mono text-[11px] font-bold ${getScoreColor(pct)}`}>{pct}</span>
                  </div>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );
}
