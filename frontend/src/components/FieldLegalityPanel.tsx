import React from 'react';
import type { FieldValidation } from '../types/over';
import { ShieldCheck, ShieldAlert, Lock, Play, RotateCcw, Clock, Gauge } from 'lucide-react';
import { getScoreColor, getScoreBarColor } from '../utils/evaluationEngine';

interface FieldLegalityPanelProps {
  validation: FieldValidation;
  locked: boolean;
  liveScore: number;
  countdown: number;
  running: boolean;
  busy: boolean;
  error: string | null;
  onLock: () => void;
  onUnlock: () => void;
  onStart: () => void;
  onReset: () => void;
  onApplyAIField: () => void;
  showAIField: boolean;
  onToggleAIField: () => void;
}

function RuleRow({
  label,
  count,
  limit,
  danger,
}: {
  label: string;
  count: number;
  limit: number;
  danger: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2 py-1">
      <span className={`text-[11px] ${danger ? 'text-danger font-semibold' : 'text-slate-400'}`}>
        {label}
      </span>
      <span
        className={`text-[11px] font-mono font-bold ${
          danger ? 'text-danger' : 'text-slate-300'
        }`}
      >
        {count}/{limit}
      </span>
    </div>
  );
}

export default function FieldLegalityPanel({
  validation,
  locked,
  liveScore,
  countdown,
  running,
  busy,
  error,
  onLock,
  onUnlock,
  onStart,
  onReset,
  onApplyAIField,
  showAIField,
  onToggleAIField,
}: FieldLegalityPanelProps) {
  const legal = validation.legal;
  const violationCodes = new Set(validation.violations.map((v) => v.code));

  return (
    <div className="card">
      <div className="card-head">
        <div className="flex min-w-0 items-center gap-2">
          {legal ? (
            <ShieldCheck size={15} className="text-emerald-400" />
          ) : (
            <ShieldAlert size={15} className="text-red-400" />
          )}
          <h3 className="card-title truncate">Field Legality</h3>
        </div>
        <span className={legal ? 'chip chip-slate' : 'chip chip-error'}>
          {legal ? 'Legal' : `${validation.violations.length} violation${validation.violations.length > 1 ? 's' : ''}`}
        </span>
      </div>

      <div className="divide-y divide-slate-800/70">
        <RuleRow
          label={`Outside 30-yard circle (${validation.phase})`}
          count={validation.outside_circle}
          limit={validation.outside_limit}
          danger={violationCodes.has('outside_circle')}
        />
        <RuleRow
          label="On the leg side"
          count={validation.leg_side_count}
          limit={validation.leg_side_limit}
          danger={violationCodes.has('leg_side')}
        />
        <RuleRow
          label="Behind square, leg side"
          count={validation.behind_square_leg_count}
          limit={validation.behind_square_leg_limit}
          danger={violationCodes.has('behind_square_leg')}
        />
        <RuleRow
          label="Inside the circle (info)"
          count={validation.inside_circle}
          limit={9}
          danger={false}
        />
      </div>

      {!legal && (
        <div className="space-y-1.5">
          {validation.violations.map((v) => (
          <p key={v.code} className="text-[11px] text-danger px-0 py-1.5 leading-snug">
              {v.message}
            </p>
          ))}
        </div>
      )}

      {/* Live score */}
      <div className="metric-line mt-3 border-t border-slate-800 pt-3">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="label flex items-center gap-1">
            <Gauge size={10} /> Live field coverage
          </span>
          <span className={`tabular font-mono text-sm font-black ${getScoreColor(liveScore)}`}>{liveScore}</span>
        </div>
        <div className="meter">
          <span className={getScoreBarColor(liveScore)} style={{ width: `${liveScore}%` }} />
        </div>
      </div>

      {/* Countdown */}
      <div className="metric-line mt-2 flex items-center justify-between gap-2 border-t border-slate-800 pt-2">
        <span className="label flex items-center gap-1">
          <Clock size={10} /> Placement clock
        </span>
        <span className={`tabular font-mono text-sm font-bold ${countdown <= 10 ? 'text-red-400' : 'text-slate-200'}`}>
          {running ? `0:${countdown.toString().padStart(2, '0')}` : 'paused'}
        </span>
      </div>

      {error && (
        <p className="text-[11px] text-red-300 bg-red-950/30 border border-red-900/40 rounded-lg px-2 py-1.5">
          {error}
        </p>
      )}

      {/* Actions */}
      <div className="mt-3 space-y-2">
        {!locked ? (
        <button onClick={onLock} disabled={!legal} className="btn btn-primary btn-block">
            <Lock size={13} />
            {legal ? 'Lock field' : 'Fix violations to lock'}
          </button>
        ) : (
          <>
            <div className="flex items-center gap-1.5 border-t border-slate-800 pt-2 text-[11px] text-slate-400">
              <Lock size={12} /> Field snapshot saved — positions frozen.
            </div>
            <button onClick={onStart} disabled={busy} className="btn btn-primary btn-block">
              <Play size={13} /> {busy ? 'Simulating…' : 'Start over'}
            </button>
            <button onClick={onUnlock} className="btn btn-ghost btn-block">
              Unlock and adjust
            </button>
          </>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          <button onClick={onApplyAIField} disabled={locked} className="btn btn-ghost btn-sm btn-block">
            Auto-set
          </button>
          <button onClick={onReset} disabled={locked} className="btn btn-ghost btn-sm btn-block">
            <RotateCcw size={11} /> Reset
          </button>
        </div>

        <button
          onClick={onToggleAIField}
          className={`btn btn-sm btn-block ${showAIField ? 'btn-primary' : 'btn-ghost'}`}
        >
          {showAIField ? 'Hide reference overlay' : 'Reference field overlay'}
        </button>
      </div>
    </div>
  );
}
