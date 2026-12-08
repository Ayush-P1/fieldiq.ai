import React from 'react';
import type {
  AIBenchmark,
  OverAnalysis,
  OverEvaluation,
  OverFieldEvaluation,
  OverSummary,
  SuggestedMove,
} from '../types/over';
import type { InsightKey, SummaryData } from './insights';
import { getScoreColor } from '../utils/evaluationEngine';
import {
  Trophy,
  ChartNoAxesCombined,
  RotateCcw,
  Layers,
  Target,
  ShieldAlert,
  Hand,
  Wrench,
  Swords,
  ChevronRight,
} from 'lucide-react';
import { Card, CardHead, Chip, Meter, Stat } from './ui';

const meterTone = (value: number) =>
  value >= 0.7 ? 'bg-emerald-500' : value >= 0.4 ? 'bg-amber-500' : 'bg-red-500';

const exposedLabel = (fieldEvaluation: OverFieldEvaluation, count: number) =>
  count === 0 ? 'all covered' : `${count} exposed`;

/** Headline result: runs, wickets, xRP, captain score and points. */
export function OverScoreCard({ evaluation, over }: { evaluation: OverEvaluation; over: OverSummary }) {
  return (
    <Card>
      <CardHead
        title="Over Analysis"
        icon={<Trophy size={13} className="text-amber-400" />}
        sub={`${over.fours}×4 · ${over.sixes}×6 · ${over.dots} dots`}
      />
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Runs" value={over.runs} />
        <Stat label="Wickets" value={over.wickets} tone="text-red-300" />
        <Stat
          label="xRP"
          value={evaluation.expected_runs_prevented.toFixed(1)}
          tone="text-sky-300"
        />
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-400">
        <span className="truncate">{over.chase_state}</span>
        <span className="tabular shrink-0">RRR {over.required_rate_after.toFixed(2)}</span>
      </div>

      <div className="mt-3 flex items-end justify-between gap-2 border-t border-slate-800/80 pt-3">
        <div>
          <p className="label">Captain score</p>
          <p className="mt-0.5 flex items-baseline gap-1">
            <span className={`tabular font-mono text-3xl font-black ${getScoreColor(evaluation.captain_score)}`}>
              {evaluation.captain_score}
            </span>
            <span className="text-xs text-slate-500">/100</span>
          </p>
        </div>
        <div className="text-right">
          <p className="label">Leaderboard</p>
          <p className="tabular mt-0.5 font-mono text-base font-black text-emerald-300">
            +{evaluation.captain_points} pts
          </p>
        </div>
      </div>
    </Card>
  );
}

/** Identical simulation, identical scoring — the fairness comparison. */
export function YouVsAICard({
  evaluation,
  over,
  aiBenchmark,
}: {
  evaluation: OverEvaluation;
  over: OverSummary;
  aiBenchmark: AIBenchmark;
}) {
  const scoreDelta = evaluation.captain_score - aiBenchmark.captain_score;
  const isReplay = over.deliveries.some((delivery) => delivery.outcome.source === 'recorded_replay');

  return (
    <Card>
      <CardHead
        title="Your field vs reference"
        icon={<Swords size={13} className="text-emerald-400" />}
        action={<span className="text-[11px] font-mono text-slate-500">same seed</span>}
      />

      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col justify-between gap-1 border-r border-slate-800 p-2 text-center">
          <p className="label">Your field</p>
          <p className={`tabular font-mono text-2xl font-black ${getScoreColor(evaluation.captain_score)}`}>
            {evaluation.captain_score}
          </p>
          <p className="tabular text-[11px] text-slate-400">
            {evaluation.expected_runs_prevented.toFixed(1)} xRP · {over.runs} runs
          </p>
        </div>
        <div className="flex flex-col justify-between gap-1 p-2 text-center">
          <p className="label flex items-center justify-center gap-1">
            <Target size={9} /> Reference
          </p>
          <p className={`tabular font-mono text-2xl font-black ${getScoreColor(aiBenchmark.captain_score)}`}>
            {aiBenchmark.captain_score}
          </p>
          <p className="tabular text-[11px] text-slate-400">
            {aiBenchmark.expected_runs_prevented.toFixed(1)} xRP · {aiBenchmark.runs_conceded} runs
          </p>
        </div>
      </div>

      <p className={`mt-2 text-[11px] leading-snug ${scoreDelta >= 0 ? 'text-emerald-300' : 'text-amber-300'}`}>
        {scoreDelta === 0
          ? 'Your field matches the reference on this seed.'
          : scoreDelta > 0
          ? `Your field is ${scoreDelta} point${scoreDelta === 1 ? '' : 's'} ahead on the same over.`
          : `The reference field is ${Math.abs(scoreDelta)} point${Math.abs(scoreDelta) === 1 ? '' : 's'} ahead on this seed.`}
      </p>
      <p className="mt-1 text-[11px] leading-snug text-slate-500">
        {isReplay
          ? 'Both scores use the same recorded replay events; field reach and placement are model estimates.'
          : 'Both scores come from the same captain-scoring model over the same six simulated deliveries.'}
      </p>
    </Card>
  );
}

export function ScoringModelCard({ evaluation }: { evaluation: OverEvaluation }) {
  return (
    <Card>
      <CardHead title="Tactical Scoring Model" icon={<Layers size={13} className="text-sky-400" />} />
      <div className="space-y-2">
        {evaluation.components.map((c) => (
          <div key={c.key}>
            <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
              <span className="truncate text-slate-300">{c.label}</span>
              <span className="tabular shrink-0 font-mono text-slate-400">
                {(c.value * 100).toFixed(0)}% · ×{c.weight.toFixed(2)}
              </span>
            </div>
            <Meter value={c.value * 100} tone={meterTone(c.value)} />
          </div>
        ))}
      </div>
      {evaluation.legality_penalty > 0 && (
        <p className="mt-2 text-[11px] text-red-300">
          Illegal field penalty: −{evaluation.legality_penalty} points
        </p>
      )}
      <p className="mt-2 text-[11px] leading-snug text-slate-500">
        Weights are configurable prototype assumptions. Fielding execution is excluded from this score.
      </p>
    </Card>
  );
}

export function FieldingExecutionCard({ over }: { over: OverSummary }) {
  return (
    <Card>
      <CardHead
        title="Fielding Execution"
        icon={<Hand size={13} className="text-violet-400" />}
        sub="Reported separately — not captain points"
      />
      <div className="grid grid-cols-2 gap-1.5">
        <Stat label="Clean stops" value={over.execution.clean_stop ?? 0} tone="text-emerald-300" />
        <Stat label="Diving stops" value={over.execution.diving_stop ?? 0} tone="text-sky-300" />
        <Stat label="Misfields" value={over.execution.misfield ?? 0} tone="text-amber-300" />
        <Stat
          label="Beaten"
          value={(over.execution.passed ?? 0) + (over.execution.none ?? 0)}
          tone="text-red-300"
        />
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
        Fielding saved an extra <span className="font-mono text-slate-200">{over.execution_runs_saved}</span>{' '}
        runs by execution alone. Catches taken: {over.catches}.
      </p>
    </Card>
  );
}

export function CoverageCard({
  evaluation,
  fieldEvaluation,
  over,
}: {
  evaluation: OverEvaluation;
  fieldEvaluation: OverFieldEvaluation;
  over: OverSummary;
}) {
  return (
    <Card>
      <CardHead title="Coverage Diagnostics" icon={<ShieldAlert size={13} className="text-red-400" />} />
      <div className="mb-2 grid grid-cols-2 gap-1.5">
        <Stat label="Zone coverage" value={`${fieldEvaluation.overall_score}/100`} />
        <Stat
          label="Prediction acc."
          value={`${(evaluation.prediction_accuracy * 100).toFixed(0)}%`}
        />
        <Stat label="Leg side" value={`${fieldEvaluation.leg_side_coverage}/100`} />
        <Stat label="Boundary" value={`${fieldEvaluation.boundary_protection}/100`} />
      </div>
      {fieldEvaluation.exposed_zones.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {fieldEvaluation.exposed_zones.map((z) => (
            <Chip key={z} tone="red">
              {z}
            </Chip>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-emerald-300">No critical zone left exposed.</p>
      )}
      <p className="mt-2 text-[11px] text-slate-500">
        {over.exposed_balls} of 6 deliveries were played into a poorly covered region.
      </p>
    </Card>
  );
}

export function AIDebriefCard({
  analysis,
  analysing,
  onApplyMoves,
}: {
  analysis: OverAnalysis | null;
  analysing: boolean;
  onApplyMoves?: (moves: SuggestedMove[]) => void;
}) {
  return (
    <Card className="border-violet-900/40 bg-gradient-to-b from-violet-950/25 to-panel">
      <CardHead
        title="Over insights"
        icon={<ChartNoAxesCombined size={13} className="text-slate-300" />}
        sub={
          analysing
            ? 'Reviewing six deliveries…'
            : 'Six delivery summary'
        }
      />

      {analysing && (
        <div className="animate-pulse space-y-1.5">
          <div className="h-2 w-full rounded bg-slate-800" />
          <div className="h-2 w-4/5 rounded bg-slate-800" />
          <div className="h-2 w-3/5 rounded bg-slate-800" />
        </div>
      )}

      {analysis && !analysing && (
        <div className="space-y-2.5">
          <p className="text-[11px] font-semibold leading-snug text-violet-100">{analysis.headline}</p>

          <div>
            <p className="label mb-0.5 text-emerald-400/80">What worked</p>
            {analysis.what_worked.map((s, i) => (
              <p key={i} className="text-[11px] leading-relaxed text-slate-300">
                · {s}
              </p>
            ))}
          </div>

          <div>
            <p className="label mb-0.5 text-red-400/80">Exposed</p>
            {analysis.exposed_zones.map((s, i) => (
              <p key={i} className="text-[11px] leading-relaxed text-slate-300">
                · {s}
              </p>
            ))}
          </div>

          <div>
            <p className="label mb-0.5 text-sky-400/80">Key deliveries</p>
            {analysis.key_deliveries.map((s, i) => (
              <p key={i} className="text-[11px] leading-relaxed text-slate-300">
                · {s}
              </p>
            ))}
          </div>

          <div className="tile tile-tight">
            <p className="label mb-0.5 flex items-center gap-1 text-violet-400/80">
              <Target size={9} /> Bowler–field fit
            </p>
            <p className="text-[11px] leading-relaxed text-slate-300">{analysis.bowler_field_fit}</p>
          </div>

          <div className="rounded-inner border border-emerald-900/30 bg-emerald-950/20 p-2">
            <p className="label mb-0.5 flex items-center gap-1 text-emerald-400/80">
              <Wrench size={9} /> Next over
            </p>
            <p className="text-[11px] leading-relaxed text-emerald-100/90">{analysis.next_over}</p>
          </div>

          {analysis.suggested_moves && analysis.suggested_moves.length > 0 && (
            <div className="rounded-inner border border-violet-800/40 bg-violet-950/25 p-2 space-y-1.5">
              <p className="label text-violet-300">Actionable AI moves</p>
              {analysis.suggested_moves.map((mv) => (
                <p key={`${mv.fielder_id}-${mv.target_zone}`} className="text-[11px] leading-relaxed text-slate-300">
                  · <span className="font-semibold text-slate-100">{mv.fielder_name || mv.fielder_id}</span> →{' '}
                  <span className="text-violet-200">{mv.target_zone}</span>: {mv.reason}
                  {typeof mv.score_delta === 'number' && (
                    <span className="ml-1 text-emerald-300">
                      Verified: {mv.score_before} → {mv.score_after} (+{mv.score_delta})
                    </span>
                  )}
                </p>
              ))}
              {onApplyMoves && (
                <button
                  type="button"
                  onClick={() => onApplyMoves(analysis.suggested_moves!)}
                  className="btn btn-primary btn-block mt-1.5"
                >
                  Apply AI Moves & Re-test
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {!analysis && !analysing && (
        <p className="text-[11px] leading-relaxed text-slate-500">
          No debrief for this over yet — it is generated with the analysis call.
        </p>
      )}
    </Card>
  );
}

export function SummaryActions({ onReplay, onNewField }: { onReplay: () => void; onNewField: () => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <button onClick={onReplay} className="btn btn-ghost btn-block">
        <RotateCcw size={12} /> Replay over
      </button>
      <button onClick={onNewField} className="btn btn-primary btn-block">
        <RotateCcw size={12} /> New field
      </button>
    </div>
  );
}

/**
 * Compact list in the summary column: each row opens a detail card in the
 * insights sheet, so the summary page stays one screen tall.
 */
export function InsightsCard({
  evaluation,
  over,
  fieldEvaluation,
  analysis,
  analysing,
  leaderboard,
  highlightId,
  onOpen,
}: Pick<SummaryData, 'evaluation' | 'over' | 'fieldEvaluation' | 'analysis' | 'analysing' | 'leaderboard' | 'highlightId'> & {
  onOpen: (key: InsightKey) => void;
}) {
  const rank = leaderboard && highlightId ? leaderboard.rows.findIndex((r) => r.id === highlightId) + 1 : 0;

  const rows: { key: InsightKey; label: string; value: string; icon: React.ReactNode }[] = [
    {
      key: 'model',
      label: 'Tactical scoring model',
      value: `${evaluation.captain_score}/100`,
      icon: <Layers size={12} className="text-sky-400" />,
    },
    {
      key: 'fielding',
      label: 'Fielding execution',
      value: `${over.execution_runs_saved} runs saved`,
      icon: <Hand size={12} className="text-violet-400" />,
    },
    {
      key: 'coverage',
      label: 'Coverage diagnostics',
      value: exposedLabel(fieldEvaluation, fieldEvaluation.exposed_zones.length),
      icon: <ShieldAlert size={12} className="text-red-400" />,
    },
    {
      key: 'debrief',
      label: 'Over insights',
      value: analysing ? 'reviewing…' : analysis ? 'complete' : 'pending',
      icon: <ChartNoAxesCombined size={12} className="text-slate-300" />,
    },
  ];

  return (
    <Card>
      <CardHead
        title="Insights"
        sub={rank > 0 ? `You are #${rank} on this board` : 'Open a panel for the detail'}
      />
      <div className="flex flex-col gap-1.5">
        {rows.map((row) => (
          <button
            key={row.key}
            type="button"
            onClick={() => onOpen(row.key)}
            className="flex items-center gap-2 rounded-inner border border-hairline bg-panel-2 px-2.5 py-2 text-left transition-colors hover:border-slate-600 hover:bg-slate-800/60"
          >
            <span className="shrink-0">{row.icon}</span>
            <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-slate-200">
              {row.label}
            </span>
            <span className="tabular shrink-0 font-mono text-[11px] text-slate-400">{row.value}</span>
            <ChevronRight size={12} className="shrink-0 text-slate-500" />
          </button>
        ))}
      </div>
    </Card>
  );
}

/** Renders the detail card for the open insight. */
export function InsightBody({
  id,
  onApplyMoves,
  ...data
}: { id: InsightKey; onApplyMoves?: (moves: SuggestedMove[]) => void } & SummaryData) {
  switch (id) {
    case 'model':
      return <ScoringModelCard evaluation={data.evaluation} />;
    case 'fielding':
      return <FieldingExecutionCard over={data.over} />;
    case 'coverage':
      return (
        <CoverageCard
          evaluation={data.evaluation}
          fieldEvaluation={data.fieldEvaluation}
          over={data.over}
        />
      );
    case 'debrief':
      return <AIDebriefCard analysis={data.analysis} analysing={data.analysing} onApplyMoves={onApplyMoves} />;
  }
}
