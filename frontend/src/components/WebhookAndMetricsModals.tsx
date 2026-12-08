import React, { useEffect, useState } from 'react';
import { Activity, CheckCircle2, Webhook, X } from 'lucide-react';
import { fetchMetrics } from '../services/overApi';
import type { SystemMetrics } from '../types/over';

const SAMPLE_WEBHOOK_JSON = JSON.stringify(
  [
    { index: 1, revision: 0, bowler_delivery: 'Wide yorker', shot_zone: 'Deep Cover', shot_type: 'drive', runs_scored: 1, is_wicket: false },
    { index: 2, revision: 0, bowler_delivery: 'Slower bouncer', shot_zone: 'Deep Square Leg', shot_type: 'pull', runs_scored: 4, is_wicket: false },
    { index: 3, revision: 0, bowler_delivery: 'Full toss', shot_zone: 'Deep Mid-Wicket', shot_type: 'lofted', runs_scored: 6, is_wicket: false },
    { index: 4, revision: 0, bowler_delivery: 'Off-cutter', shot_zone: 'Long-Off', shot_type: 'lofted', runs_scored: 0, is_wicket: true },
    { index: 5, revision: 0, bowler_delivery: 'Hard length', shot_zone: 'Third Man', shot_type: 'edge', runs_scored: 4, is_wicket: false },
    { index: 6, revision: 0, bowler_delivery: 'Yorker', shot_zone: 'Long-On', shot_type: 'drive', runs_scored: 1, is_wicket: false },
    { index: 2, revision: 1, bowler_delivery: 'Slower bouncer (corrected)', shot_zone: 'Deep Square Leg', shot_type: 'pull', runs_scored: 2, is_wicket: false },
  ],
  null,
  2
);

export function WebhookIngestModal({
  busy,
  onClose,
  onIngest,
}: {
  busy: boolean;
  onClose: () => void;
  onIngest: (events: Record<string, unknown>[]) => Promise<void>;
}) {
  const [rawJson, setRawJson] = useState(SAMPLE_WEBHOOK_JSON);
  const [parseError, setParseError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setParseError(null);
    try {
      const parsed = JSON.parse(rawJson);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        setParseError('Payload must be a non-empty JSON array of ball events.');
        return;
      }
      await onIngest(parsed as Record<string, unknown>[]);
      onClose();
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Invalid JSON payload');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="card w-full max-w-xl border border-slate-700 bg-panel shadow-2xl">
        <div className="card-head flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Webhook size={14} className="text-emerald-400" />
            <div>
              <h3 className="text-[12px] font-semibold text-slate-100">External Match Webhook Ingest</h3>
              <p className="card-sub">Corrected revisions replace earlier events with the same ball index.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="btn btn-ghost p-1" aria-label="Close">
            <X size={14} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="card-body space-y-3">
          <p className="text-[11px] leading-relaxed text-slate-400">
            The sample includes a correction for ball 2. FieldIQ keeps the highest revision per ball, scores the corrected feed, and uses that same feed for the debrief.
          </p>
          <textarea
            value={rawJson}
            onChange={(e) => setRawJson(e.target.value)}
            rows={12}
            className="w-full rounded-lg border border-slate-700 bg-panel-2 p-2.5 font-mono text-[11px] text-slate-200 focus:border-emerald-500 focus:outline-none"
          />
          {parseError && (
            <p className="rounded-md border border-red-800/50 bg-red-950/40 px-2.5 py-1.5 text-[11px] text-red-300">
              {parseError}
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="btn btn-ghost">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="btn btn-primary">
              {busy ? 'Ingesting…' : 'Ingest & Score Locked Field'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function SystemHealthModal({ onClose }: { onClose: () => void }) {
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetchMetrics()
      .then(setMetrics)
      .catch((e: Error) => setErr(e.message));
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="card w-full max-w-md border border-slate-700 bg-panel shadow-2xl">
        <div className="card-head flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity size={14} className="text-sky-400" />
            <div>
              <h3 className="text-[12px] font-semibold text-slate-100">System & AI Observability</h3>
              <p className="card-sub">GET /metrics · Live engine & LLM grounding telemetry</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="btn btn-ghost p-1" aria-label="Close">
            <X size={14} />
          </button>
        </div>
        <div className="card-body space-y-2.5 text-[11px]">
          {err && <p className="text-red-400">{err}</p>}
          {metrics && (
            <div className="grid grid-cols-2 gap-2">
              <div className="tile tile-tight">
                <p className="label">AI Provider</p>
                <p className="stat text-sm text-slate-100">
                  {metrics.ai_configured ? 'Gemini 2.5 Flash' : 'Deterministic Fallback'}
                </p>
              </div>
              <div className="tile tile-tight">
                <p className="label">Avg LLM Latency</p>
                <p className="stat text-sm text-slate-100">{metrics.avg_llm_latency_ms} ms</p>
              </div>
              <div className="tile tile-tight">
                <p className="label">Simulations / Live Ingests</p>
                <p className="stat text-sm text-slate-100">
                  {metrics.simulations_total} / {metrics.live_ingests_total}
                </p>
              </div>
              <div className="tile tile-tight">
                <p className="label">Tool Calls Executed</p>
                <p className="stat text-sm text-violet-300">{metrics.tool_calls_total}</p>
              </div>
              <div className="tile tile-tight col-span-2 flex items-center justify-between">
                <div>
                  <p className="label">Grounding Verification</p>
                  <p className="text-slate-300">
                    Passed: <span className="font-mono text-emerald-400">{metrics.grounding_checks_passed}</span> ·
                    Failed: <span className="font-mono text-red-400">{metrics.grounding_checks_failed}</span> ·
                    Fallbacks: <span className="font-mono text-slate-200">{metrics.llm_fallbacks_total}</span>
                  </p>
                </div>
                <CheckCircle2 size={16} className="text-emerald-400" />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
