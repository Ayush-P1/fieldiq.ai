import React from 'react';
import type { DeliveryResult, OverSummary } from '../types/over';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  ChevronsRight,
  Ruler,
  Timer,
  Crosshair,
  ArrowUpRight,
} from 'lucide-react';

interface DeliveryPanelProps {
  over: OverSummary;
  index: number;
  playing: boolean;
  finished: boolean;
  onSelect: (index: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onTogglePlay: () => void;
  onReplay: () => void;
  onFinish: () => void;
}

// Tones are resolved by `.ball-chip` in index.css so the strip keeps reading
// boundaries and wickets apart inside the monochrome theme.
const outcomeTone = (d: DeliveryResult) => {
  if (d.outcome.wicket) return 'wicket';
  if (d.outcome.six) return 'six';
  if (d.outcome.four) return 'boundary';
  if (d.outcome.runs === 0) return 'dot';
  return 'runs';
};

function MetricCell({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="tile tile-tight px-2">
      <p className="label flex items-center gap-1 truncate">
        {icon} {label}
      </p>
      <p className="value value-sm">{value}</p>
    </div>
  );
}

export default function DeliveryPanel({
  over,
  index,
  playing,
  finished,
  onSelect,
  onPrev,
  onNext,
  onTogglePlay,
  onReplay,
  onFinish,
}: DeliveryPanelProps) {
  const current = over.deliveries[index];
  if (!current) return null;
  const p = current.primary_interception;

  return (
    <div className="card">
      <div className="card-head">
        <h3 className="card-title">Ball by Ball</h3>
        <span className="chip chip-slate">{current.over_ball}</span>
      </div>

      {/* Ball strip */}
      <div className="grid grid-cols-6 gap-1.5">
        {over.deliveries.map((d, i) => (
          <button
            key={d.index}
            type="button"
            onClick={() => onSelect(i)}
            data-tone={outcomeTone(d)}
            data-active={i === index}
            aria-pressed={i === index}
            aria-label={`Ball ${d.over_ball}: ${d.outcome.label}`}
            className="ball-chip"
            title={d.narrative}
          >
            {d.outcome.wicket ? 'W' : d.outcome.runs === 0 ? '•' : d.outcome.runs}
          </button>
        ))}
      </div>

      {/* Controls */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={onPrev}
          disabled={index === 0}
          className="p-1.5 rounded-lg bg-slate-800/70 hover:bg-slate-700 disabled:opacity-30 text-slate-300"
        >
          <SkipBack size={13} />
        </button>
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={playing ? 'Pause over' : 'Play over'}
          className="transport-main flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-bold"
        >
          {playing ? <Pause size={12} /> : <Play size={12} />}
          <span>{playing ? 'Pause' : 'Play over'}</span>
        </button>
        <button
          onClick={onReplay}
          className="p-1.5 rounded-lg bg-slate-800/70 hover:bg-slate-700 text-slate-300"
          title="Replay this ball"
        >
          <RotateCcw size={13} />
        </button>
        <button
          onClick={onNext}
          disabled={index >= over.deliveries.length - 1}
          className="p-1.5 rounded-lg bg-slate-800/70 hover:bg-slate-700 disabled:opacity-30 text-slate-300"
        >
          <SkipForward size={13} />
        </button>
        <button
          onClick={onFinish}
          disabled={finished}
          className="p-1.5 rounded-lg bg-slate-800/70 hover:bg-slate-700 disabled:opacity-30 text-slate-300"
          title="Jump to over summary"
        >
          <ChevronsRight size={13} />
        </button>
      </div>

      {/* Current delivery */}
      <div className="tile mt-3 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-white">{current.delivery_type}</p>
            <p className="text-[11px] text-slate-400">
              {current.length} · {current.line}
            </p>
          </div>
          <span
            className={`text-[11px] font-black px-2 py-1 rounded-md border ${
              current.outcome.wicket
                ? 'bg-red-600/20 text-red-300 border-red-600/40'
                : current.outcome.runs >= 4
                ? 'bg-amber-500/20 text-amber-300 border-amber-600/40'
                : 'bg-slate-900 text-slate-300 border-slate-700'
            }`}
          >
            {current.outcome.label}
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
          <ArrowUpRight size={11} className="text-emerald-400" />
          <span className="font-semibold">{current.shot.type_label}</span>
          <span className="text-slate-500">→</span>
          <span className="text-slate-400">{current.shot.zone}</span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <MetricCell icon={<Ruler size={9} />} label="Ball travel" value={`${current.trajectory.stopped_distance.toFixed(0)}px`} />
          <MetricCell icon={<ArrowUpRight size={9} />} label="Off the bat" value={`${current.shot.speed_mps.toFixed(0)} m/s`} />
          <MetricCell
            icon={<Timer size={9} />}
            label="Collected"
            value={`${current.fielding.fielding_time.toFixed(2)}s`}
          />
        </div>

        {/* Interception maths */}
        {p ? (
          <div className="bg-slate-900/70 border border-slate-700/60 rounded-lg p-2 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                <Crosshair size={10} className="text-emerald-400" /> Interception model
              </span>
              <span
                className={`text-[11px] font-mono font-bold ${
                  p.probability > 0.65 ? 'text-emerald-300' : p.probability > 0.3 ? 'text-amber-300' : 'text-red-300'
                }`}
              >
                P = {(p.probability * 100).toFixed(0)}%
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] font-mono text-slate-400">
              <span>fielder</span>
              <span className="text-slate-200 text-right truncate">
                {p.fielder_name} · {p.position_name}
              </span>
              <span>min distance</span>
              <span className="text-slate-200 text-right">{p.required_distance.toFixed(1)} px</span>
              <span>reaction</span>
              <span className="text-slate-200 text-right">{p.available_time.toFixed(2)} s</span>
              <span>reachable</span>
              <span className="text-slate-200 text-right">{p.reachable_distance.toFixed(1)} px</span>
              <span>reach margin</span>
              <span className={`text-right ${p.reach_margin >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>
                {p.reach_margin >= 0 ? '+' : ''}
                {p.reach_margin.toFixed(1)} px
              </span>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug pt-0.5">
              {p.needs_dive ? 'Needed the dive: ' : 'On his feet: '}
              {p.reachable_distance.toFixed(0)}px reach vs {p.required_distance.toFixed(0)}px required.
            </p>
          </div>
        ) : (
          <p className="text-[11px] text-red-300/80 bg-red-950/20 border border-red-900/30 rounded-lg px-2 py-1.5">
            No fielder was within 95px of the ball path — nothing could stop that shot.
          </p>
        )}

        {/* Placement quality */}
        <div className="bg-slate-900/70 border border-slate-700/60 rounded-lg p-2">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-slate-300">Captain placement quality</span>
            <span className="text-[11px] font-mono font-bold text-sky-300">
              {(current.placement.score * 100).toFixed(0)}%
            </span>
          </div>
          <div className="flex gap-1">
            {[
              { label: 'path', v: current.placement.proximity },
              { label: 'zone', v: current.placement.region },
              { label: 'depth', v: current.placement.depth },
              { label: 'habit', v: current.placement.tendency },
            ].map((x) => (
              <div key={x.label} className="flex-1">
                <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-500"
                    style={{ width: `${Math.round(x.v * 100)}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 text-center">{x.label}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="text-[11px] text-slate-400 leading-relaxed border-t border-slate-700/60 pt-2">
          {current.narrative}
        </p>
        <p className="text-[11px] text-slate-500">
          Fielding: <span className="text-slate-300">{current.fielding.label}</span>
          {current.outcome.wicket && current.outcome.wicket_type
            ? ` · ${current.outcome.wicket_type}`
            : ''}
        </p>
      </div>
    </div>
  );
}
