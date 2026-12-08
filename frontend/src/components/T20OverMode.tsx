import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Fielder, FielderPosition, Scenario, ShotZone } from '../types/field';
import type {
  AIBenchmark,
  DeliveryResult,
  LeaderboardData,
  OverAnalysis,
  OverScenarioData,
  OverScenarioSummary,
  SimulateResponse,
  StrikerHand,
  SuggestedMove,
} from '../types/over';
import { evaluateField } from '../utils/evaluationEngine';
import { validateFieldLocal } from '../utils/fieldRules';
import { mirrorX } from '../utils/fieldRules';
import { sampleTrajectory, trailUpTo, fielderPositionAt } from '../utils/trajectory';
import {
  analyseOver,
  fetchBenchmark,
  fetchOverScenario,
  fetchOverScenarios,
  ingestLiveWebhook,
  simulateOver,
  streamLiveOver,
} from '../services/overApi';

import CricketGround from './CricketGround';
import MatchContextPanel from './MatchContextPanel';
import FieldLegalityPanel from './FieldLegalityPanel';
import DeliveryPanel from './DeliveryPanel';
import {
  InsightsCard,
  InsightBody,
  OverScoreCard,
  SummaryActions,
  YouVsAICard,
} from './OverSummaryPanel';
import { INSIGHT_SHORT, INSIGHT_TITLES, type InsightKey, type SummaryData } from './insights';
import InsightDrawer from './InsightDrawer';
import LeaderboardPanel from './LeaderboardPanel';
import { OverCaptainChat } from './OverCaptainChat';
import QuickFielderRoster from './QuickFielderRoster';
import { SystemHealthModal, WebhookIngestModal } from './WebhookAndMetricsModals';
import { Card, CardBody, CardHead, Chip } from './ui';

import { ShareCard } from './ShareCard';
import type { ShareCardInput } from '../utils/shareCard';
import { Activity, AlertTriangle, ChevronRight, Loader2, Radio, Timer, Webhook } from 'lucide-react';

type Stage = 'setup' | 'playing' | 'summary';

const PLACEMENT_SECONDS = 40;
const CX = 250;

function toZones(data: OverScenarioData, hand: StrikerHand): ShotZone[] {
  const base = data.shot_zones.map((z) => ({
    name: z.name,
    x: z.x,
    y: z.y,
    probability: z.probability,
    isBoundary: z.is_boundary,
    isLegSide: z.is_leg_side,
  }));
  if (hand === 'left') {
    return base.map((z) => ({ ...z, x: mirrorX(z.x) }));
  }
  return base;
}

function toFielders(points: { id: string; x: number; y: number }[], names?: (string | undefined)[]): Fielder[] {
  return points.map((p, i) => ({
    id: p.id,
    name: names?.[i] ?? '',
    x: p.x,
    y: p.y,
    isUser: true,
  }));
}

export default function T20OverMode() {
  const [data, setData] = useState<OverScenarioData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [fielders, setFielders] = useState<Fielder[]>([]);
  const [strikerHand, setStrikerHand] = useState<StrikerHand>('right');
  const [locked, setLocked] = useState(false);
  const [lockedField, setLockedField] = useState<{ id: string; x: number; y: number }[] | null>(null);
  const [showAIField, setShowAIField] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [seed, setSeed] = useState<number>(() => 2026);

  const [stage, setStage] = useState<Stage>('setup');
  const [countdown, setCountdown] = useState(PLACEMENT_SECONDS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [simulation, setSimulation] = useState<SimulateResponse | null>(null);
  const [analysis, setAnalysis] = useState<OverAnalysis | null>(null);
  const [analysing, setAnalysing] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardData | null>(null);
  const [benchmark, setBenchmark] = useState<AIBenchmark | null>(null);
  const [insight, setInsight] = useState<InsightKey | null>(null);

  const [ballIndex, setBallIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [playbackKey, setPlaybackKey] = useState(0);
  const [feedMode, setFeedMode] = useState<'simulated' | 'live'>('simulated');
  const [liveDeliveries, setLiveDeliveries] = useState<DeliveryResult[]>([]);
  const [liveStreaming, setLiveStreaming] = useState(false);
  const [scenarioId, setScenarioId] = useState('t20-death-over');
  const [scenarios, setScenarios] = useState<OverScenarioSummary[]>([]);
  const [showWebhookModal, setShowWebhookModal] = useState(false);
  const [showHealthModal, setShowHealthModal] = useState(false);

  const streamAbortRef = useRef<AbortController | null>(null);
  useEffect(() => () => streamAbortRef.current?.abort(), []);

  const playingRef = useRef(playing);
  playingRef.current = playing;

  // ── Load scenario list & active scenario ───────────────────────────────
  useEffect(() => {
    let cancelled = false;
    fetchOverScenarios()
      .then((list) => {
        if (!cancelled) setScenarios(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchOverScenario(scenarioId)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setFielders(
          toFielders(
            res.default_field,
            res.default_field.map((p) => res.fielder_profiles[p.id]?.name ?? '')
          )
        );
        setLeaderboard(res.leaderboard);
        setStage('setup');
        setLocked(false);
        setLockedField(null);
        setSimulation(null);
        setAnalysis(null);
        setCountdown(PLACEMENT_SECONDS);
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setLoadError(
            `Cannot reach the FieldIQ simulation API (${err.message}). Start the backend with "cd backend && PYTHONPATH=. python3 -m uvicorn app.main:app --port 8000".`
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [scenarioId]);

  // ── Derived field model ────────────────────────────────────────────────
  const zones = useMemo(() => (data ? toZones(data, strikerHand) : []), [data, strikerHand]);

  const groundScenario: Scenario | null = useMemo(() => {
    if (!data) return null;
    const aiPositions: FielderPosition[] = data.ai_field_positions.map((p) => ({
      positionName: p.positionName,
      x: strikerHand === 'left' ? mirrorX(p.x) : p.x,
      y: p.y,
      reasoning: p.reasoning,
    }));
    return {
      id: data.id,
      name: 'T20 Death Over',
      label: 'T20',
      match: data.match.teams,
      format: data.match.format,
      innings: data.match.innings,
      score: `${data.match.score_runs}/${data.match.wickets}`,
      overs: `${data.match.over}.${data.match.balls_bowled % 6}`,
      batter: data.striker.name,
      batterHand: strikerHand,
      bowler: data.bowler.name,
      bowlerType: 'right-arm-fast',
      situation: '18th over run chase',
      batterTendency: data.striker.tendency,
      recentPerformance: data.striker.form ?? '',
      shotZones: zones,
      aiField: aiPositions,
      description: '',
      tags: [],
    };
  }, [data, strikerHand, zones]);

  const aiGhost: Fielder[] = useMemo(() => {
    if (!data) return [];
    return data.ai_field.map((p, i) => ({
      id: `ai-${p.id}`,
      name: `AI ${i + 1}`,
      x: strikerHand === 'left' ? mirrorX(p.x) : p.x,
      y: p.y,
      isUser: false,
    }));
  }, [data, strikerHand]);

  const liveEvaluation = useMemo(
    () => (zones.length ? evaluateField(fielders, zones, strikerHand) : null),
    [fielders, zones, strikerHand]
  );

  const validation = useMemo(
    () =>
      validateFieldLocal(
        fielders.map((f) => ({ id: f.id, x: f.x, y: f.y })),
        strikerHand,
        data?.phase ?? 'non-powerplay'
      ),
    [fielders, strikerHand, data?.phase]
  );

  // ── AI benchmark: the same over, simulated for the AI field on the same seed ──
  const aiScore = simulation?.ai_benchmark?.captain_score ?? benchmark?.captain_score ?? 0;

  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      fetchBenchmark(seed, strikerHand, scenarioId)
        .then((result) => {
          if (!cancelled) setBenchmark(result);
        })
        .catch(() => {
          if (!cancelled) setBenchmark(null);
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [data, seed, strikerHand, scenarioId]);

  // ── Placement clock ────────────────────────────────────────────────────
  const autoLockRef = useRef(false);
  const fieldersRef = useRef(fielders);
  fieldersRef.current = fielders;
  const legalRef = useRef(validation.legal);
  legalRef.current = validation.legal;
  useEffect(() => {
    if (!data || stage !== 'setup' || locked) return;
    if (countdown <= 0) {
      if (!autoLockRef.current && legalRef.current) {
        autoLockRef.current = true;
        setLocked(true);
        setLockedField(fieldersRef.current.map((f) => ({ id: f.id, x: f.x, y: f.y })));
      }
      return;
    }
    // Depends on countdown only, so dragging a fielder no longer resets the 1s tick.
    const timer = window.setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown, data, stage, locked]);

  // ── Actions ────────────────────────────────────────────────────────────
  const handleLock = useCallback(() => {
    setLocked(true);
    setLockedField(fielders.map((f) => ({ id: f.id, x: f.x, y: f.y })));
    setSelectedId(null);
  }, [fielders]);

  const handleUnlock = useCallback(() => {
    setLocked(false);
    setLockedField(null);
  }, []);

  const handleReset = useCallback(() => {
    if (!data) return;
    setFielders(toFielders(data.default_field, data.default_field.map((p) => data.fielder_profiles[p.id]?.name ?? '')));
    setLocked(false);
    setLockedField(null);
    setSelectedId(null);
    setCountdown(PLACEMENT_SECONDS);
    autoLockRef.current = false;
  }, [data]);

  const handleApplyAIField = useCallback(() => {
    if (!data) return;
    setFielders(
      toFielders(
        data.ai_field,
        data.ai_field.map((p) => data.fielder_profiles[p.id]?.name ?? '')
      )
    );
  }, [data]);

  const payloadFielders = useCallback(() => {
    const source = lockedField ?? fielders.map((f) => ({ id: f.id, x: f.x, y: f.y }));
    return source;
  }, [lockedField, fielders]);

  const loadAnalysis = useCallback(
    async (
      fieldPayload: { id: string; x: number; y: number }[],
      replayFeed = false,
      replayEvents?: Record<string, unknown>[]
    ) => {
      setAnalysing(true);
      try {
        const res = await analyseOver({
          scenario_id: scenarioId,
          fielders: fieldPayload,
          striker_hand: strikerHand,
          seed,
          submit_leaderboard: false,
        }, replayFeed, replayEvents);
        setAnalysis(res);
      } catch {
        setAnalysis(null);
      } finally {
        setAnalysing(false);
      }
    },
    [scenarioId, seed, strikerHand]
  );

  const handleWebhookIngest = useCallback(
    async (events: Record<string, unknown>[]) => {
      const fieldPayload = payloadFielders();
      if (!fieldPayload.length) return;
      setBusy(true);
      setError(null);
      setAnalysis(null);
      try {
        const res = await ingestLiveWebhook({
          scenario_id: scenarioId,
          fielders: fieldPayload,
          striker_hand: strikerHand,
          seed,
          captain_name: 'You',
          submit_leaderboard: true,
          events,
          feed_id: 'custom-webhook',
        });
        setSimulation(res);
        if (res.leaderboard) setLeaderboard(res.leaderboard);
        setStage('playing');
        setBallIndex(0);
        setProgress(0);
        setPlaybackKey((k) => k + 1);
        setPlaying(true);
        void loadAnalysis(fieldPayload, false, events);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Webhook ingest failed';
        setError(`Webhook ingest failed: ${message}`);
        throw err instanceof Error ? err : new Error(message);
      } finally {
        setBusy(false);
      }
    },
    [payloadFielders, scenarioId, strikerHand, seed, loadAnalysis]
  );

  const handleApplySuggestedMoves = useCallback(
    (moves: SuggestedMove[]) => {
      if (!moves.length) return;
      setFielders((prev) =>
        prev.map((f) => {
          const mv = moves.find((m) => m.fielder_id === f.id);
          return mv ? { ...f, x: mv.x, y: mv.y } : f;
        })
      );
      setInsight(null);
      setStage('setup');
      setLocked(false);
      setLockedField(null);
      setSimulation(null);
      setAnalysis(null);
      setPlaying(false);
      setProgress(0);
      setCountdown(PLACEMENT_SECONDS);
      autoLockRef.current = false;
    },
    []
  );

  const handleStart = useCallback(async () => {
    const fieldPayload = payloadFielders();
    if (!fieldPayload.length) return;
    setBusy(true);
    setError(null);
    setAnalysis(null);
    try {
      if (feedMode === 'live') {
        setLiveDeliveries([]);
        setLiveStreaming(true);
        setSimulation(null);
        setStage('playing');
        setBallIndex(0);
        setProgress(0);
        setPlaying(false);
        streamAbortRef.current?.abort();
        const controller = new AbortController();
        streamAbortRef.current = controller;
        let gotSummary = false;
        await streamLiveOver(
          {
            scenario_id: scenarioId,
            fielders: fieldPayload,
            striker_hand: strikerHand,
            seed,
            captain_name: 'You',
            submit_leaderboard: true,
            delay_ms: 1500,
          },
          {
            onBall: (ball) => {
              setLiveDeliveries((prev) => {
                const next = [...prev, ball];
                setBallIndex(next.length - 1);
                return next;
              });
              setProgress(0);
              setPlaybackKey((k) => k + 1);
            },
            onSummary: (summary) => {
              gotSummary = true;
              setLiveStreaming(false);
              setSimulation(summary);
              if (summary.leaderboard) setLeaderboard(summary.leaderboard);
              setStage('summary');
              void loadAnalysis(fieldPayload, true);
            },
          },
          controller.signal
        );
        if (!gotSummary && !controller.signal.aborted) {
          throw new Error('Live stream ended before the over summary arrived');
        }
      } else {
        const res = await simulateOver({
          scenario_id: scenarioId,
          fielders: fieldPayload,
          striker_hand: strikerHand,
          seed,
          captain_name: 'You',
          submit_leaderboard: true,
        });
        setSimulation(res);
        if (res.leaderboard) setLeaderboard(res.leaderboard);
        setStage('playing');
        setBallIndex(0);
        setProgress(0);
        setPlaybackKey((k) => k + 1);
        setPlaying(true);
        void loadAnalysis(fieldPayload);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setLiveStreaming(false);
        return;
      }
      const message = err instanceof Error ? err.message : 'Simulation failed';
      setError(
        message.includes('Illegal field')
          ? 'The server rejected this field as illegal. Adjust and try again.'
          : `Simulation failed: ${message}`
      );
      setLiveStreaming(false);
      setStage('setup');
      setLocked(false);
      setLockedField(null);
    } finally {
      setBusy(false);
    }
  }, [payloadFielders, feedMode, scenarioId, seed, strikerHand, loadAnalysis]);

  const handleReplayOver = useCallback(() => {
    if (!simulation) return;
    setStage('playing');
    setBallIndex(0);
    setProgress(0);
    setPlaybackKey((k) => k + 1);
    setPlaying(true);
  }, [simulation]);

  const handleNewField = useCallback(() => {
    setStage('setup');
    setSimulation(null);
    setAnalysis(null);
    setPlaying(false);
    setProgress(0);
    setCountdown(PLACEMENT_SECONDS);
    autoLockRef.current = false;
    if (lockedField) {
      setFielders(toFielders(lockedField, data ? lockedField.map((p) => data.fielder_profiles[p.id]?.name ?? '') : undefined));
    }
    setLocked(false);
    setLockedField(null);
    setSelectedId(null);
  }, [lockedField, data]);

  const selectBall = useCallback((i: number) => {
    setBallIndex(i);
    setProgress(0);
    setPlaybackKey((k) => k + 1);
    setPlaying(true);
  }, []);

  const ballIndexRef = useRef(0);
  ballIndexRef.current = ballIndex;

  const advanceBall = useCallback(() => {
    const i = ballIndexRef.current;
    if (i >= 5) {
      setPlaying(false);
      setStage('summary');
      return;
    }
    setBallIndex(i + 1);
    setProgress(0);
    setPlaybackKey((k) => k + 1);
  }, []);

  // ── Ball animation ─────────────────────────────────────────────────────
  const current = liveStreaming
    ? (liveDeliveries[ballIndex] ?? null)
    : simulation
      ? simulation.over.deliveries[ballIndex]
      : null;

  useEffect(() => {
    if (!current || stage !== 'playing') return;
    const screenMs = Math.min(3000, Math.max(1600, current.trajectory.duration * 550));
    const started = performance.now();
    let finished = false;
    let timer: number | undefined;
    setProgress(0);

    // A timer (not requestAnimationFrame) drives the clock so playback keeps
    // running even if the browser tab is backgrounded and rAF is suspended.
    const id = window.setInterval(() => {
      const p = Math.min(1, (performance.now() - started) / screenMs);
      setProgress(p);
      if (p >= 1) {
        window.clearInterval(id);
        if (playingRef.current && !finished) {
          finished = true;
          timer = window.setTimeout(() => advanceBall(), 800);
        }
      }
    }, 33);

    return () => {
      window.clearInterval(id);
      if (timer) window.clearTimeout(timer);
    };
    // playbackKey re-triggers the animation on replay / manual selection
  }, [current, playbackKey, stage, advanceBall]);

  // ── Animation derived values ───────────────────────────────────────────
  const ballTime = current ? progress * current.trajectory.duration : 0;
  const ballSample = current ? sampleTrajectory(current.trajectory.points, ballTime) : null;
  const ballTrail = current ? trailUpTo(current.trajectory.points, ballTime) : [];

  const fielderMoves = useMemo(() => {
    if (!current?.primary_interception) return {};
    const p = current.primary_interception;
    return { [p.fielder_id]: fielderPositionAt(p, ballTime) };
  }, [current, ballTime]);

  const interceptMarker = useMemo(() => {
    if (!current?.primary_interception) return null;
    const p = current.primary_interception;
    if (ballTime < p.closest_time * 0.45) return null;
    return { x: p.point.x, y: p.point.y, probability: p.probability };
  }, [current, ballTime]);

  // ── Render ─────────────────────────────────────────────────────────────
  const shareInput = useMemo<ShareCardInput | null>(() => {
    if (!simulation || !data) return null;
    const field = lockedField ?? fielders.map((f) => ({ id: f.id, x: f.x, y: f.y }));
    return {
      title: `Over ${data.match.over} · ${data.match.over >= 16 ? 'Death overs' : data.match.over <= 6 ? 'Powerplay' : 'Middle overs'}`,
      subtitle: `${data.bowler.name} to ${data.striker.name} · ${data.match.teams}`,
      captainScore: simulation.evaluation.captain_score,
      aiScore: simulation.ai_benchmark.captain_score,
      runs: simulation.over.runs,
      wickets: simulation.over.wickets,
      xrp: simulation.evaluation.expected_runs_prevented,
      seed,
      strikerHand,
      fielders: field,
    };
  }, [simulation, data, lockedField, fielders, seed, strikerHand]);

  if (loadError) {
    return (
      <div className="page-shell py-16">
        <div className="mx-auto max-w-2xl rounded-card border border-red-900/50 bg-red-950/25 p-6 text-center">
          <AlertTriangle size={22} className="mx-auto text-red-400" />
          <h2 className="mt-2 text-sm font-bold text-red-200">Simulation backend not reachable</h2>
          <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-red-300/80">{loadError}</p>
          <p className="mt-2 text-[11px] text-slate-400">
            The rules, trajectory and interception engines run server-side; the Field Lab tab still works
            without it.
          </p>
        </div>
      </div>
    );
  }

  if (!data || !groundScenario) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-24 text-slate-400">
        <Loader2 size={22} className="animate-spin text-emerald-400" />
        <p className="text-xs">Loading the death-over scenario…</p>
      </div>
    );
  }

  const stageIndex = stage === 'setup' ? 0 : stage === 'playing' ? 1 : 2;
  const stages = ['Set the field', 'Six deliveries', 'Analyse the over'];

  const summaryData: SummaryData | null = simulation
    ? {
        evaluation: simulation.evaluation,
        over: simulation.over,
        fieldEvaluation: simulation.field_evaluation,
        aiBenchmark: simulation.ai_benchmark,
        analysis,
        analysing,
        leaderboard,
        aiScore,
        highlightId: simulation.leaderboard?.entry_id ?? null,
      }
    : null;

  return (
    <div className="page-shell pt-4">
      {/* Stage stepper */}
      <div className="stage-stepper mb-4 flex flex-wrap items-center gap-2">
        {stages.map((label, i) => (
          <React.Fragment key={label}>
            <div
              className={`stage-item ${i === stageIndex ? 'is-active' : i < stageIndex ? 'is-complete' : ''}`}
            >
              <span className="stage-number">0{i + 1}</span>
              {label}
            </div>
            {i < stages.length - 1 && <ChevronRight size={12} className="text-slate-700" />}
          </React.Fragment>
        ))}

        <div className="flex-1" />
        {scenarios.length > 0 && (
          <select
            aria-label="Select match scenario"
            value={scenarioId}
            disabled={stage !== 'setup'}
            onChange={(e) => {
              setScenarioId(e.target.value);
              setFeedMode('simulated');
            }}
            className="h-7 rounded-lg border border-slate-700 bg-panel-2 px-2 text-[11px] text-slate-200 disabled:opacity-50"
          >
            {scenarios.map((s) => (
              <option key={s.id} value={s.id}>
                Over {s.over} ({s.phase === 'powerplay' ? 'Powerplay' : s.bowler})
              </option>
            ))}
          </select>
        )}
        <div className="seg seg-inline" role="group" aria-label="Over data source">
          <button
            type="button"
            disabled={stage !== 'setup'}
            onClick={() => setFeedMode('simulated')}
            data-active={feedMode === 'simulated'}
            className="seg-item"
          >
            Simulated Over
          </button>
          <button
            type="button"
            disabled={stage !== 'setup'}
            onClick={() => {
              setScenarioId('t20-death-over');
              setFeedMode('live');
            }}
            data-active={feedMode === 'live'}
            className="seg-item flex items-center gap-1"
          >
            <Radio size={11} className={feedMode === 'live' ? 'text-emerald-400' : 'text-slate-500'} />
            Replay Challenge
          </button>
        </div>
        {stage === 'setup' && (
          <button
            type="button"
            onClick={() => setShowWebhookModal(true)}
            disabled={!validation.legal || busy}
            className="btn btn-ghost h-7 px-2 text-[11px] disabled:opacity-40"
            title="Ingest custom external ball-by-ball webhook JSON"
          >
            <Webhook size={11} className="text-emerald-400" />
            Webhook
          </button>
        )}
        <button
          type="button"
          onClick={() => setShowHealthModal(true)}
          className="btn btn-ghost h-7 px-2 text-[11px]"
          title="View System & AI Observability Metrics"
        >
          <Activity size={11} className="text-sky-400" />
          Health
        </button>
        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          <span className="label">Sim seed</span>
          <input
            type="number"
            value={seed}
            onChange={(e) => setSeed(Math.max(0, Math.floor(Number(e.target.value)) || 0))}
            disabled={stage !== 'setup'}
            className="tabular h-7 w-20 rounded-lg border border-slate-700 bg-panel-2 px-2 font-mono text-[11px] text-slate-200 disabled:opacity-50"
          />
        </div>
      </div>

      <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-900/40 bg-amber-950/15 px-3 py-2 text-[11px] text-amber-100/80">
        <Chip tone="amber">DEMO DATA</Chip>
        <p className="leading-relaxed">
          Match context and players are scripted. {feedMode === 'live'
            ? 'Replay Challenge uses a fixed six-ball replay; lock your field within 40 seconds. Recorded runs and wickets stay fixed while FieldIQ scores your placement against the replay.'
            : 'Simulated Over generates outcomes from the project’s sample model; it is not connected to a live match feed.'}
        </p>
      </div>

      <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-6 lg:grid-cols-12">
        {/* Left: match context — 3/12 */}
        <div className="order-2 col-stretch col-stretch--stack md:order-none md:col-span-2 lg:col-span-3">
          <MatchContextPanel
            data={data}
            strikerHand={strikerHand}
            onStrikerHandChange={(hand) => {
              setStrikerHand(hand);
              if (stage === 'setup') setCountdown((c) => (c > 0 ? c : PLACEMENT_SECONDS));
            }}
            locked={locked || stage !== 'setup'}
          />
        </div>

        {/* Center: ground — 6/12 */}
        <div className="order-1 col-stretch md:order-none md:col-span-4 lg:col-span-6">
          {stage === 'summary' && summaryData && (
            <>
              <OverScoreCard evaluation={summaryData.evaluation} over={summaryData.over} />
              <YouVsAICard
                evaluation={summaryData.evaluation}
                over={summaryData.over}
                aiBenchmark={summaryData.aiBenchmark}
              />
            </>
          )}

          <Card>
            <CardHead
              title={stage === 'setup' ? 'Set your nine fielders' : feedMode === 'live' ? 'Replay challenge result' : 'Live over simulation'}
              sub={stage === 'setup' ? 'Drag fielders, then lock the field' : feedMode === 'live' ? 'Recorded outcomes · estimated field reach' : 'Ball-by-ball trajectory playback'}
              action={<Chip tone="green">{data.match.format} · over {data.match.over}</Chip>}
            />
            <CardBody>
            <CricketGround
              fielders={fielders}
              onFieldersChange={setFielders}
              aiFielders={aiGhost}
              showAIField={showAIField && stage === 'setup'}
              evaluation={liveEvaluation}
              showHeatmap={false}
              scenario={groundScenario}
              isLocked={locked || stage !== 'setup'}
              selectedId={selectedId}
              onSelectFielder={setSelectedId}
              ball={ballSample}
              ballTrail={ballTrail}
              fielderMoves={fielderMoves}
              interceptMarker={interceptMarker}
              showBatters
            />

            {stage === 'setup' && (
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800/70 pt-2.5 text-[11px] text-slate-400">
                <span className="flex items-center gap-1">
                  <Timer size={10} className={countdown <= 10 ? 'text-red-400' : 'text-slate-500'} />
                  {locked ? 'Field locked' : `Lock in ${countdown}s`}
                </span>
                <span>Reference score: <span className="font-mono text-slate-200">{aiScore || '–'}</span></span>
              </div>
            )}
            {stage === 'setup' && !locked && (
              <button
                type="button"
                onClick={handleLock}
                disabled={!validation.legal}
                className="btn btn-primary mt-3 w-full md:hidden disabled:opacity-50"
              >
                {validation.legal ? 'Lock field' : 'Fix illegal field to lock'}
              </button>
            )}
            </CardBody>
          </Card>

          {stage === 'setup' ? (
            <QuickFielderRoster
              fielders={fielders}
              isLocked={locked}
              selectedId={selectedId}
              onSelectFielder={(id) => setSelectedId(id === selectedId ? null : id)}
            />
          ) : simulation ? (
            <div className="tile tile-tight flex items-center justify-between text-[11px]">
              <span className="text-slate-400">
                Ball <span className="font-mono text-slate-200">{ballIndex + 1}</span> of 6 ·{' '}
                {current?.delivery_type}
              </span>
              <span className="tabular font-mono text-slate-300">
                {current?.score_after.runs}/{current?.score_after.wickets}
              </span>
            </div>
          ) : null}
        </div>

        {/* Right: stage panel — 3/12 */}
        <div className="order-3 col-stretch md:order-none md:col-span-6 lg:col-span-3">
          {stage === 'setup' && (
            <>
              <FieldLegalityPanel
                validation={validation}
                locked={locked}
                liveScore={liveEvaluation?.overallScore ?? 0}
                countdown={countdown}
                running={!locked}
                busy={busy}
                error={error}
                onLock={handleLock}
                onUnlock={handleUnlock}
                onStart={handleStart}
                onReset={handleReset}
                onApplyAIField={handleApplyAIField}
                showAIField={showAIField}
                onToggleAIField={() => setShowAIField((s) => !s)}
              />
              <OverCaptainChat
                scenarioId={scenarioId}
                fielders={payloadFielders()}
                strikerHand={strikerHand}
                seed={seed}
                onApplyMoves={handleApplySuggestedMoves}
              />
              <LeaderboardPanel data={leaderboard} aiScore={aiScore} />
            </>
          )}

          {stage === 'playing' && liveStreaming && (
            <Card className="border-emerald-900/40">
              <CardHead
                title="Replay Challenge"
                icon={<Radio size={13} className="animate-pulse text-emerald-400" />}
                sub={`Replaying scripted ball ${liveDeliveries.length} of 6…`}
                action={<Chip tone="amber">SCRIPTED REPLAY</Chip>}
              />
              <CardBody className="space-y-2">
                {liveDeliveries.length === 0 ? (
                  <p className="text-[11px] text-slate-400">Waiting for bowler to release ball 1…</p>
                ) : (
                  liveDeliveries.map((d) => (
                    <div key={d.index} className="tile tile-tight text-[11px]">
                      <div className="flex items-center justify-between font-medium text-slate-200">
                        <span>
                          Ball {d.index} · {d.delivery_type}
                        </span>
                        <span className="font-mono text-emerald-300">{d.outcome.label}</span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-slate-400">{d.note}</p>
                    </div>
                  ))
                )}
              </CardBody>
            </Card>
          )}

          {stage === 'playing' && simulation && !liveStreaming && (
            <DeliveryPanel
              over={simulation.over}
              index={ballIndex}
              playing={playing}
              finished={false}
              onSelect={selectBall}
              onPrev={() => selectBall(Math.max(0, ballIndex - 1))}
              onNext={() => selectBall(Math.min(5, ballIndex + 1))}
              onTogglePlay={() => {
                if (!playing && progress >= 1) {
                  setProgress(0);
                  setPlaybackKey((k) => k + 1);
                }
                setPlaying((p) => !p);
              }}
              onReplay={() => {
                setProgress(0);
                setPlaybackKey((k) => k + 1);
                setPlaying(true);
              }}
              onFinish={() => {
                setPlaying(false);
                setStage('summary');
              }}
            />
          )}

          {stage === 'summary' && summaryData && (
            <>
              <InsightsCard {...summaryData} onOpen={setInsight} />
              <SummaryActions onReplay={handleReplayOver} onNewField={handleNewField} />
              <OverCaptainChat
                scenarioId={scenarioId}
                fielders={payloadFielders()}
                strikerHand={strikerHand}
                seed={seed}
                onApplyMoves={handleApplySuggestedMoves}
              />
            </>
          )}

          {stage === 'summary' && (
            <LeaderboardPanel
              data={leaderboard}
              aiScore={aiScore}
              highlightId={simulation?.leaderboard?.entry_id ?? null}
            />
          )}
        </div>

        {/* Share card: its own full-width row under the three columns, so the
            gutters either side of the field are no longer left empty. */}
        {stage === 'summary' && shareInput && (
          <div className="col-span-full min-w-0">
            <ShareCard input={shareInput} />
          </div>
        )}
      </div>

      {stage === 'summary' && summaryData && insight && (
        <InsightDrawer
          title={INSIGHT_TITLES[insight]}
          sub={`${data.match.format} · over ${data.match.over} · seed ${seed}`}
          onClose={() => setInsight(null)}
        >
          <div className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto">
            {(Object.keys(INSIGHT_TITLES) as InsightKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setInsight(key)}
                aria-pressed={key === insight}
                className={`chip whitespace-nowrap ${key === insight ? 'chip-green' : 'chip-slate'}`}
              >
                {INSIGHT_SHORT[key]}
              </button>
            ))}
          </div>
          <InsightBody id={insight} {...summaryData} onApplyMoves={handleApplySuggestedMoves} />
        </InsightDrawer>
      )}
      {showWebhookModal && (
        <WebhookIngestModal
          busy={busy}
          onClose={() => setShowWebhookModal(false)}
          onIngest={handleWebhookIngest}
        />
      )}
      {showHealthModal && <SystemHealthModal onClose={() => setShowHealthModal(false)} />}
    </div>
  );
}
