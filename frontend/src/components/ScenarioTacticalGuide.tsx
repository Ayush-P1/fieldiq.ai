import React from 'react';
import type { Scenario, EvaluationResult } from '../types/field';
import { Lightbulb, ShieldAlert } from 'lucide-react';

interface ScenarioTacticalGuideProps {
  scenario: Scenario;
  evaluation: EvaluationResult | null;
  onApplyTacticalTip?: () => void;
}

export default function ScenarioTacticalGuide({ scenario, evaluation }: ScenarioTacticalGuideProps) {
  const getScenarioTips = () => {
    switch (scenario.id) {
      case 'death-over':
        return [
          { title: 'Boundary Wall', desc: 'Deploy at least 4-5 fielders directly along the ropes (Deep Mid-Wicket, Long-On, Long-Off).' },
          { title: 'Protect the Pull', desc: 'A deep square leg or deep fine leg prevents easy sixes from short pitch deliveries.' },
          { title: 'Off-Side Gap Risk', desc: 'Don\'t leave Deep Cover fully vacant; power hitters will slash outside off-stump.' }
        ];
      case 'spin-pressure':
        return [
          { title: 'Catching Cordon', desc: 'Keep at least 1 slip and a forward short leg or silly point to catch edges and bat-pads.' },
          { title: 'Sweep Barrier', desc: 'Left-handers love the sweep—have deep square leg and backward point ready.' },
          { title: 'Cut Off The Single', desc: 'Keep mid-off and mid-on tighter to force high-risk aerial shots.' }
        ];
      case 'powerplay-defence':
        return [
          { title: 'Field Restrictions', desc: 'Maximum 2 fielders allowed outside the 30-yard circle during this phase.' },
          { title: 'Ring Fielders', desc: 'Pack Cover, Extra Cover, and Point tightly to choke the batter\'s bread-and-butter drive.' },
          { title: 'Boundary Placements', desc: 'Third Man and Fine Leg are usually safest to prevent edges from racing for 4.' }
        ];
      default:
        return [
          { title: 'Balanced Spread', desc: 'Balance fielders across both off and leg sides.' }
        ];
    }
  };

  const tips = getScenarioTips();

  return (
    <div className="card">
      <div className="card-head">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-amber-500/25 bg-amber-500/15">
            <Lightbulb size={14} className="text-amber-400" />
          </div>
          <h3 className="card-title truncate">Captain's Tactical Brief</h3>
        </div>
      </div>

      <div className="space-y-2">
        {tips.map((tip, idx) => (
          <div key={idx} className="flex items-start gap-2.5 rounded-inner border border-slate-800/80 bg-slate-800/30 p-2.5">
            <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-slate-700/80 text-[11px] font-bold text-slate-300">
              {idx + 1}
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-slate-200">{tip.title}</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">{tip.desc}</p>
            </div>
          </div>
        ))}
      </div>

      {evaluation && evaluation.exposedZones.length > 0 && (
        <div className="mt-3 flex items-start gap-2 border-t border-slate-800/80 pt-3 text-[11px] text-amber-300/90">
          <ShieldAlert size={13} className="text-amber-400 flex-shrink-0" />
          <span>Priority Alert: Reinforce <strong className="text-amber-200 font-semibold">{evaluation.exposedZones[0]}</strong> to boost tactical score.</span>
        </div>
      )}
    </div>
  );
}
