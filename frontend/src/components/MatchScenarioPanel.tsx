import React from 'react';
import type { Scenario } from '../types/field';
import { Target, Zap, Shield, Activity, Flame, Clock } from 'lucide-react';

interface MatchScenarioPanelProps {
  scenario: Scenario;
  scenarios: Scenario[];
  onScenarioChange: (id: string) => void;
}

export default function MatchScenarioPanel({ scenario, scenarios, onScenarioChange }: MatchScenarioPanelProps) {
  const formatBadgeColor = (format: string) => {
    switch (format) {
      case 'T20': return 'bg-slate-800 text-slate-300 border-slate-700';
      case 'ODI': return 'bg-slate-800 text-slate-300 border-slate-700';
      case 'Test': return 'bg-slate-800 text-slate-300 border-slate-700';
      default: return 'bg-slate-700 text-slate-300';
    }
  };

  return (
    <div className="card panel-fade">
      {/* Header with scenario tabs */}
      <div className="card-head">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-800/60">
            <Target size={14} className="text-emerald-400" />
          </div>
          <div className="min-w-0">
            <h2 className="card-title">Match Situation</h2>
            <p className="card-sub truncate">Select simulated scenario</p>
          </div>
        </div>
        <span className="chip chip-amber">Simulation</span>
      </div>

      {/* Scenario selector tabs */}
      <div className="mb-3 grid grid-cols-3 gap-1.5">
        {scenarios.map(s => {
          const isActive = scenario.id === s.id;
          return (
            <button
              key={s.id}
              onClick={() => onScenarioChange(s.id)}
              className={`py-2 px-2.5 rounded-xl text-xs font-semibold transition-colors text-center border ${
                isActive
                  ? 'bg-green-600 text-white border-green-500/80 shadow-sm'
                  : 'bg-slate-800/60 text-slate-400 hover:bg-slate-800 hover:text-slate-200 border-slate-700/60'
              }`}
            >
              {s.label}
            </button>
          );
        })}
      </div>

      {/* Match info grid */}
      <div className="mb-3 grid grid-cols-2 gap-2">
        <div className="tile">
          <p className="label mb-1">Match</p>
          <p className="text-xs font-bold text-slate-100 truncate">{scenario.match}</p>
        </div>
        <div className="tile flex items-start justify-between">
          <div>
            <p className="label mb-1">Format</p>
            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${formatBadgeColor(scenario.format)}`}>
              {scenario.format}
            </span>
          </div>
          <div className="text-right">
            <p className="label mb-1">Innings</p>
            <p className="text-xs font-semibold text-slate-200">{scenario.innings}</p>
          </div>
        </div>

        <div className="tile">
          <div className="mb-0.5 flex items-center gap-1.5">
            <Clock size={11} className="text-slate-400" />
            <p className="label">Score &amp; Overs</p>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="tabular font-mono text-lg font-black text-slate-100">{scenario.score}</span>
            <span className="text-xs font-medium text-slate-400">{scenario.overs} ov</span>
          </div>
        </div>
        <div className="tile">
          <p className="label mb-1">Context</p>
          <p className="line-clamp-2 text-[11px] font-medium leading-snug text-slate-300">{scenario.situation}</p>
        </div>
      </div>

      {/* Players */}
      <div className="mb-3 grid grid-cols-2 gap-2">
        <div className="tile flex items-start gap-2">
          <div className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border border-emerald-500/30 bg-emerald-500/15">
            <Target size={12} className="text-emerald-500" />
          </div>
          <div className="min-w-0">
            <p className="label text-slate-400">Batter at Crease</p>
            <p className="text-xs font-semibold text-slate-100 truncate">{scenario.batter}</p>
            <p className="text-[11px] text-green-400/90 font-medium">
              {scenario.batterHand === 'left' ? 'Left-Handed' : 'Right-Handed'}
            </p>
          </div>
        </div>
        <div className="tile flex items-start gap-2">
          <div className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border border-blue-500/30 bg-blue-500/15">
            <Zap size={12} className="text-slate-500" />
          </div>
          <div className="min-w-0">
            <p className="label text-slate-400">Active Bowler</p>
            <p className="text-xs font-semibold text-slate-100 truncate">{scenario.bowler}</p>
            <p className="text-[11px] text-blue-400/90 font-medium capitalize">
              {scenario.bowlerType.replace(/-/g, ' ')}
            </p>
          </div>
        </div>
      </div>

      {/* Batter tendency */}
      <div className="mb-2.5 rounded-inner border border-amber-900/50 bg-amber-950/25 p-3">
        <div className="flex items-center gap-1.5 mb-1">
          <Flame size={13} className="text-amber-400" />
          <p className="text-xs font-bold text-amber-300">Batter Tendency & Weaknesses</p>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">{scenario.batterTendency}</p>
      </div>

      {/* Recent form */}
      <div className="tile mb-3">
        <div className="flex items-center gap-1.5 mb-1">
          <Shield size={13} className="text-blue-400" />
          <p className="text-xs font-bold text-blue-300">Form & Striking Momentum</p>
        </div>
        <p className="text-xs text-slate-300">{scenario.recentPerformance}</p>
      </div>

      {/* Shot distribution preview */}
      <div className="tile">
        <p className="text-[11px] font-bold text-slate-400 mb-2.5 flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <Activity size={12} className="text-green-400" />
            Simulated Shot Frequency Matrix
          </span>
          <span className="text-[11px] font-normal text-slate-500">Prob. %</span>
        </p>
        <div className="space-y-2">
          {scenario.shotZones.slice(0, 5).map((zone, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="text-xs text-slate-300 w-32 truncate">{zone.name}</span>
              <div className="flex-1 bg-slate-800 rounded-full h-1.5 overflow-hidden">
                <div
                  className={`h-full rounded-full ${zone.isBoundary ? 'bg-amber-500' : 'bg-blue-500'}`}
                  style={{ width: `${zone.probability * 100}%` }}
                />
              </div>
              <span className="text-[11px] font-mono text-slate-400 w-8 text-right">
                {(zone.probability * 100).toFixed(0)}%
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
