import React from 'react';
import type { OverScenarioData, StrikerHand } from '../types/over';
import { Target, Activity, Wind, ChevronRight, User, Zap, AlertTriangle } from 'lucide-react';

interface MatchContextPanelProps {
  data: OverScenarioData;
  strikerHand: StrikerHand;
  onStrikerHandChange: (hand: StrikerHand) => void;
  locked: boolean;
}

const HandButton = ({
  hand,
  active,
  disabled,
  onClick,
}: {
  hand: StrikerHand;
  active: boolean;
  disabled: boolean;
  onClick: () => void;
}) => (
  <button
    onClick={onClick}
    disabled={disabled}
    className={`px-2 py-1 rounded-md text-[11px] font-bold border transition-colors disabled:opacity-50 ${
      active
        ? 'bg-emerald-600/30 text-emerald-300 border-emerald-600/60'
        : 'bg-slate-800/70 text-slate-400 border-slate-700 hover:text-slate-200'
    }`}
  >
    {hand === 'right' ? 'RHB' : 'LHB'}
  </button>
);

export default function MatchContextPanel({
  data,
  strikerHand,
  onStrikerHandChange,
  locked,
}: MatchContextPanelProps) {
  const m = data.match;
  const ballsBowledInOver = m.balls_bowled % 6;

  return (
    <div className="flex flex-col gap-4">
      {/* Match state */}
      <div className="card">
        <div className="card-head">
          <div className="min-w-0">
            <h3 className="card-title">Match State</h3>
            <p className="card-sub truncate">{m.competition} · Sample scenario</p>
          </div>
          <span className="chip chip-slate">{m.format}</span>
        </div>
        <p className="mb-3 text-[11px] font-semibold text-slate-300">
          {m.teams} <span className="font-normal text-slate-500">· {m.innings}</span>
        </p>

        <div className="flex items-end gap-2">
          <span className="text-4xl font-black font-mono text-white leading-none">
            {m.score_runs}
            <span className="text-slate-500 text-2xl">/{m.wickets}</span>
          </span>
          <span className="text-xs text-slate-400 mb-1 font-mono">
            {m.over}.{ballsBowledInOver} / {m.overs_limit} ov
          </span>
        </div>

        <div className="match-metrics mt-3 grid grid-cols-3">
          <div className="py-1 pr-2">
            <p className="label">Target</p>
            <p className="value value-sm">{m.target}</p>
          </div>
          <div className="px-2 py-1">
            <p className="label">Need</p>
            <p className="value value-sm">{m.runs_required}</p>
          </div>
          <div className="py-1 pl-2">
            <p className="label">RRR</p>
            <p className="value value-sm">{m.required_rate.toFixed(2)}</p>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
          <span className="flex items-center gap-1">
            <Target size={10} /> {m.balls_remaining} balls remaining
          </span>
          <span>CRR {m.current_rate.toFixed(2)}</span>
        </div>
      </div>

      {/* Striker */}
      <div className="card">
        <div className="card-head">
          <div className="flex items-center gap-1.5">
            <User size={13} className="text-emerald-400" />
            <h3 className="card-title">On Strike</h3>
          </div>
          <div className="flex items-center gap-1">
            <HandButton
              hand="right"
              active={strikerHand === 'right'}
              disabled={locked}
              onClick={() => onStrikerHandChange('right')}
            />
            <HandButton
              hand="left"
              active={strikerHand === 'left'}
              disabled={locked}
              onClick={() => onStrikerHandChange('left')}
            />
          </div>
        </div>

        <p className="text-sm font-bold text-white">{data.striker.name}</p>
        <p className="text-[11px] text-slate-400 mb-2">
          {strikerHand === 'right' ? 'Right' : 'Left'}-handed · {data.striker.form}
        </p>

        <div className="space-y-1 mb-2">
          {data.striker.strengths.slice(0, 2).map((s) => (
            <p key={s} className="text-[11px] text-emerald-300/90 flex gap-1.5">
              <Zap size={10} className="mt-0.5 flex-shrink-0" /> {s}
            </p>
          ))}
          {data.striker.weaknesses.slice(0, 2).map((s) => (
            <p key={s} className="text-[11px] text-red-300/80 flex gap-1.5">
              <AlertTriangle size={10} className="mt-0.5 flex-shrink-0" /> {s}
            </p>
          ))}
        </div>

        <p className="batter-note mt-2 border-t border-slate-800 pt-2 text-[11px] leading-relaxed text-slate-400">{data.striker.tendency}</p>

        <p className="text-[11px] text-slate-500 mt-2">
          Switching hands re-mirrors the shot model and field recommendations — your fielders do not move.
        </p>

        <div className="mt-3 pt-2.5 border-t border-slate-800">
          <p className="label mb-0.5">Non-striker</p>
          <p className="text-xs text-slate-300 font-semibold">
            {data.non_striker.name}{' '}
            <span className="text-slate-500 font-normal">({data.non_striker.hand === 'left' ? 'L' : 'R'}HB)</span>
          </p>
        </div>
      </div>

      {/* Bowler */}
      <div className="card">
        <div className="card-head">
          <div className="flex items-center gap-1.5">
          <Activity size={13} className="text-slate-400" />
            <h3 className="card-title">Bowler</h3>
          </div>
          <span className="chip chip-slate">{data.bowler.pace}</span>
        </div>
        <p className="text-xs font-bold text-white">{data.bowler.name}</p>
        <p className="mb-2 text-[11px] text-slate-400">{data.bowler.style}</p>
        <div className="space-y-1">
          {data.bowler.strengths.slice(0, 2).map((s) => (
            <p key={s} className="text-[11px] text-slate-300 flex gap-1.5">
          <ChevronRight size={10} className="mt-0.5 text-slate-500 flex-shrink-0" /> {s}
            </p>
          ))}
        </div>
        <p className="text-[11px] text-slate-500 mt-2">{data.bowler.economy} · {data.bowler.overs_left} over left</p>
      </div>

      {/* Pitch + previous over */}
      <div className="card">
        <div className="card-head">
          <div className="flex items-center gap-1.5">
            <Wind size={13} className="text-sky-400" />
            <h3 className="card-title">Conditions</h3>
          </div>
        </div>
        <div className="mb-2 flex flex-wrap gap-1.5">
          <span className="chip chip-slate">{data.pitch.type} pitch</span>
          <span className="chip chip-slate">{data.pitch.outfield} outfield</span>
          <span className="chip chip-slate">{data.pitch.dew} dew</span>
        </div>
        <p className="text-[11px] text-slate-400 leading-relaxed">{data.pitch.notes}</p>

        <div className="mt-3 border-t border-slate-800/80 pt-3">
          <p className="label mb-1">
            Previous over ({data.previous_over.over}) · {data.previous_over.runs} runs,{' '}
            {data.previous_over.wickets} wkt
          </p>
          <p className="text-[11px] leading-relaxed text-slate-400">{data.previous_over.summary}</p>
        </div>
      </div>
    </div>
  );
}
