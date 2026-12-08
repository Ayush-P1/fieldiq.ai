import React from 'react';
import type { LeaderboardData } from '../types/over';
import { Trophy, TrendingUp, Award } from 'lucide-react';

interface LeaderboardPanelProps {
  data: LeaderboardData | null;
  aiScore: number;
  highlightId?: string | null;
}

export default function LeaderboardPanel({ data, aiScore, highlightId }: LeaderboardPanelProps) {
  if (!data) {
    return (
      <div className="card items-center justify-center py-4 text-center">
        <Trophy size={18} className="mx-auto text-amber-400" />
        <p className="mt-1 text-[11px] text-slate-400">Leaderboard unavailable.</p>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-head">
        <div className="flex min-w-0 items-center gap-2">
          <Trophy size={13} className="text-amber-400" />
          <h3 className="card-title truncate">Leaderboard</h3>
        </div>
        <span className="metadata-label">{data.count} overs</span>
      </div>

      <div className="leaderboard-summary mb-3 grid grid-cols-3 divide-x divide-slate-800">
        <div className="stat items-center px-2 text-center">
          <p className="label flex items-center justify-center gap-1">
            <Award size={8} /> Best
          </p>
          <p className="stat-value">{data.best_score}</p>
        </div>
        <div className="stat items-center px-2 text-center">
          <p className="label flex items-center justify-center gap-1">
            <TrendingUp size={8} /> Avg
          </p>
          <p className="stat-value text-slate-200">{data.average_score}</p>
        </div>
        <div className="stat items-center px-2 text-center">
          <p className="label flex items-center justify-center gap-1">
            Par
          </p>
          <p className="stat-value">{aiScore}</p>
        </div>
      </div>

      {data.rows.length === 0 ? (
        <p className="py-3 text-center text-[11px] text-slate-500">
          No overs completed yet — lock a field and start the over.
        </p>
      ) : (
        <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
          {data.rows.slice(0, 8).map((row, i) => (
            <div
              key={row.id}
              className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[11px] tabular ${
                row.id === highlightId
                  ? 'border-emerald-700/50 bg-emerald-950/40'
                  : 'border-slate-800/80 bg-slate-800/25'
              }`}
            >
              <span className="w-4 text-center font-mono text-slate-500">{i + 1}</span>
              <span className="flex-1 truncate text-slate-200 font-semibold">{row.captain}</span>
              <span className="font-mono text-slate-400">{row.score}</span>
              <span className="font-mono text-emerald-300 w-14 text-right">{row.points} pts</span>
            </div>
          ))}
        </div>
      )}
      <p className="mt-2 text-[11px] leading-snug text-slate-500">
        Points: captain score ×8 + xRP ×6 + prediction accuracy ×0.5 + 60 for a legal field.
      </p>
    </div>
  );
}
