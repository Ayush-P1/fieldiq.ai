import React, { useState } from 'react';
import type { AIAnalysis } from '../types/field';
import { ChartNoAxesCombined, Lightbulb, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';

interface AIRecommendationProps {
  analysis: AIAnalysis;
  isLoading: boolean;
  onShowAIField: () => void;
  onApplyAIField: () => void;
  onRestoreField: () => void;
  showAIField: boolean;
  hasOriginalField: boolean;
}

export default function AIRecommendation({
  analysis,
  isLoading,
  onShowAIField,
  onApplyAIField,
  onRestoreField,
  showAIField,
  hasOriginalField,
}: AIRecommendationProps) {
  const [expanded, setExpanded] = useState(true);

  if (isLoading) {
    return (
      <div className="card">
        <div className="flex items-center gap-3">
          <div className="flex size-8 items-center justify-center text-slate-300">
            <ChartNoAxesCombined size={16} className="ai-thinking" />
          </div>
          <div>
            <p className="text-xs font-bold text-slate-200">Reviewing field placement…</p>
            <p className="mt-0.5 text-[11px] text-slate-500">Evaluating your tactical decisions</p>
          </div>
        </div>
        <div className="mt-4 space-y-2">
          {[1, 2, 3].map(i => (
            <div key={i} className="h-3 bg-slate-700/60 rounded animate-pulse" style={{ width: `${70 + i * 10}%` }} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="card panel-fade">
      {/* Header */}
      <div className="card-head">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex size-7 shrink-0 items-center justify-center text-slate-300">
            <ChartNoAxesCombined size={14} />
          </div>
          <h2 className="card-title truncate">Field insights</h2>
        </div>
        <button
          onClick={() => setExpanded(!expanded)}
          className="rounded-md p-1 text-slate-500 transition-colors hover:text-slate-300"
          aria-label={expanded ? 'Collapse analysis' : 'Expand analysis'}
        >
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
      </div>

      {expanded && (
        <>
          {/* What you did well */}
          <div className="insight-section mb-2.5 border-t border-slate-800 pt-3">
            <div className="flex items-center gap-1.5 mb-1.5">
              <CheckCircle2 size={12} className="text-green-400" />
              <p className="text-xs font-semibold text-green-300">What You Did Well</p>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{analysis.whatYouDidWell}</p>
          </div>

          {/* What you missed */}
          <div className="insight-section mb-2.5 border-t border-slate-800 pt-3">
            <div className="flex items-center gap-1.5 mb-1.5">
              <AlertTriangle size={12} className="text-amber-400" />
              <p className="text-xs font-semibold text-amber-300">What You Missed</p>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{analysis.whatYouMissed}</p>
          </div>

          {/* Biggest risk */}
          <div className="insight-section mb-2.5 border-t border-slate-800 pt-3">
            <div className="flex items-center gap-1.5 mb-1.5">
              <AlertTriangle size={12} className="text-red-400" />
              <p className="text-xs font-semibold text-red-300">Biggest Tactical Risk</p>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{analysis.biggestRisk}</p>
          </div>

          {/* Recommendation */}
          <div className="insight-section mb-2.5 border-t border-slate-800 pt-3">
            <div className="flex items-center gap-1.5 mb-1.5">
              <Lightbulb size={12} className="text-blue-400" />
              <p className="text-xs font-semibold text-slate-300">Suggested adjustment</p>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{analysis.recommendation}</p>
          </div>

          {/* Reasoning */}
          <div className="tile mb-4">
            <p className="label mb-1">Tactical reasoning</p>
            <p className="text-xs text-slate-400 leading-relaxed italic">{analysis.reasoning}</p>
          </div>
        </>
      )}

      {/* AI Field buttons */}
      <div className="grid grid-cols-2 gap-2">
        <button onClick={onShowAIField} className={`btn ${showAIField ? 'btn-ai' : 'btn-ghost'} btn-block`}>
          {showAIField ? 'Optimal overlay shown' : 'Optimal overlay'}
        </button>
        {!hasOriginalField ? (
          <button onClick={onApplyAIField} className="btn btn-primary btn-block">
            Apply auto-set
          </button>
        ) : (
          <button onClick={onRestoreField} className="btn btn-ghost btn-block">
            Restore my field
          </button>
        )}
      </div>
    </div>
  );
}
