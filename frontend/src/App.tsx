import React, { useState, useCallback, useEffect } from 'react';
import type { Fielder, Scenario, EvaluationResult, AIAnalysis } from './types/field';
import { SCENARIOS, DEFAULT_SCENARIO, DEFAULT_FIELDER_POSITIONS } from './data/scenarios';
import { evaluateField } from './utils/evaluationEngine';
import { analyseField, localFallbackAnalysis } from './services/api';
import CricketGround from './components/CricketGround';
import MatchScenarioPanel from './components/MatchScenarioPanel';
import FieldControls from './components/FieldControls';
import FieldAnalysis from './components/FieldAnalysis';
import AIRecommendation from './components/AIRecommendation';
import FieldComparison from './components/FieldComparison';
import WhatIfSimulator from './components/WhatIfSimulator';
import CaptainChat from './components/CaptainChat';
import QuickFielderRoster from './components/QuickFielderRoster';
import ScenarioTacticalGuide from './components/ScenarioTacticalGuide';
import T20OverMode from './components/T20OverMode';
import { Card, CardHead, CardBody, Chip } from './components/ui';
import { Target, RefreshCw, MessageSquare, Trophy, Compass, Swords, PlayCircle, SlidersHorizontal, Sun, Moon } from 'lucide-react';

function makeFieldersFromScenario(_scenario: Scenario): Fielder[] {
  return DEFAULT_FIELDER_POSITIONS.map((f) => ({
    ...f,
    isUser: true,
  }));
}

function makeAIFielders(scenario: Scenario): Fielder[] {
  return scenario.aiField.map((pos, i) => ({
    id: `ai-${i + 1}`,
    name: pos.positionName,
    x: pos.x,
    y: pos.y,
    isUser: false,
  }));
}

function generateComparisonSummary(userEval: EvaluationResult, aiEval: EvaluationResult, scenario: Scenario): string {
  const userScore = userEval.overallScore;
  const aiScore = aiEval.overallScore;
  const diff = userScore - aiScore;

  if (diff >= 0) {
    return `Your field placement scores ${userScore}/100, above the reference score of ${aiScore}/100. You've covered ${
      userEval.legSideCoverage > userEval.offSideCoverage ? 'the leg side' : 'the off side'
    } with disciplined precision.`;
  }

  const legDiff = userEval.legSideCoverage - aiEval.legSideCoverage;
  const offDiff = userEval.offSideCoverage - aiEval.offSideCoverage;

  let focusArea = '';
  if (legDiff < offDiff) {
    focusArea = `Your leg-side coverage is ${Math.abs(legDiff)} points below optimal — the batter's highest-percentage scoring zone.`;
  } else {
    focusArea = `Off-side boundary protection is ${Math.abs(offDiff)} points behind the optimal setup. Consider repositioning toward deep cover or point.`;
  }

  return `Your field scores ${userScore}/100 vs ${aiScore}/100 (gap: ${Math.abs(diff)} points). ${focusArea} The suggested field prioritizes ${scenario.aiField[0]?.positionName} and ${scenario.aiField[1]?.positionName}.`;
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
  );
  const [scenario, setScenario] = useState<Scenario>(DEFAULT_SCENARIO);
  const [fielders, setFielders] = useState<Fielder[]>(makeFieldersFromScenario(DEFAULT_SCENARIO));
  const [currentAIFielders, setCurrentAIFielders] = useState<Fielder[]>([]);
  const [isLocked, setIsLocked] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [showAIField, setShowAIField] = useState(false);
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const [aiEvaluation, setAIEvaluation] = useState<EvaluationResult | null>(null);
  const [aiAnalysis, setAIAnalysis] = useState<AIAnalysis | null>(null);
  const [isAnalysing, setIsAnalysing] = useState(false);
  const [hasAnalysis, setHasAnalysis] = useState(false);
  const [originalFielders, setOriginalFielders] = useState<Fielder[] | null>(null);
  const [originalEval, setOriginalEval] = useState<EvaluationResult | null>(null);
  const [isAIFieldApplied, setIsAIFieldApplied] = useState(false);
  const [activeRightTab, setActiveRightTab] = useState<'metrics' | 'battle' | 'whatif' | 'chat'>('metrics');
  const [selectedFielderId, setSelectedFielderId] = useState<string | null>(null);
  const [mode, setMode] = useState<'over' | 'lab'>('over');

  const toggleTheme = useCallback(() => {
    const nextTheme = theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = nextTheme;
    window.localStorage.setItem('fieldiq-theme', nextTheme);
    setTheme(nextTheme);
  }, [theme]);

  // Live evaluation — recalculates whenever fielders move
  useEffect(() => {
    const result = evaluateField(fielders, scenario.shotZones, scenario.batterHand);
    setEvaluation(result);
  }, [fielders, scenario]);

  // Scenario change
  const handleScenarioChange = useCallback((id: string) => {
    const newScenario = SCENARIOS.find(s => s.id === id);
    if (!newScenario) return;
    setScenario(newScenario);
    setFielders(makeFieldersFromScenario(newScenario));
    setCurrentAIFielders(makeAIFielders(newScenario));
    setIsLocked(false);
    setShowAIField(false);
    setShowHeatmap(false);
    setHasAnalysis(false);
    setAIAnalysis(null);
    setAIEvaluation(null);
    setOriginalFielders(null);
    setOriginalEval(null);
    setIsAIFieldApplied(false);
    setSelectedFielderId(null);
  }, []);

  // Init AI fielders on mount
  useEffect(() => {
    setCurrentAIFielders(makeAIFielders(DEFAULT_SCENARIO));
  }, []);

  const handleScenarioChangeWithAIReset = useCallback((id: string) => {
    handleScenarioChange(id);
    const newS = SCENARIOS.find(s => s.id === id);
    if (newS) setCurrentAIFielders(makeAIFielders(newS));
  }, [handleScenarioChange]);

  // Full analysis
  const handleAnalyse = useCallback(async () => {
    if (!evaluation) return;
    setIsAnalysing(true);
    setHasAnalysis(true);
    setShowHeatmap(true);

    try {
      // Compute AI field evaluation
      const aiField = makeAIFielders(scenario);
      const aiEval = evaluateField(aiField, scenario.shotZones, scenario.batterHand);
      setAIEvaluation(aiEval);
      setCurrentAIFielders(aiField);

      // Get AI analysis
      const analysis = await analyseField(scenario, fielders, evaluation);
      analysis.aiScore = aiEval.overallScore;
      analysis.userScore = evaluation.overallScore;
      setAIAnalysis(analysis);
    } catch {
      // Fallback
      const aiField = makeAIFielders(scenario);
      const aiEval = evaluateField(aiField, scenario.shotZones, scenario.batterHand);
      setAIEvaluation(aiEval);
      const fallback = localFallbackAnalysis(scenario, evaluation);
      fallback.aiScore = aiEval.overallScore;
      setAIAnalysis(fallback);
    } finally {
      setIsAnalysing(false);
    }
  }, [evaluation, scenario, fielders]);

  const handleReset = useCallback(() => {
    setFielders(makeFieldersFromScenario(scenario));
    setIsLocked(false);
    setShowHeatmap(false);
    setShowAIField(false);
    setHasAnalysis(false);
    setAIAnalysis(null);
    setOriginalFielders(null);
    setOriginalEval(null);
    setIsAIFieldApplied(false);
    setSelectedFielderId(null);
  }, [scenario]);

  const handleShowAIField = useCallback(() => {
    setShowAIField(prev => !prev);
    if (!showAIField) {
      setCurrentAIFielders(makeAIFielders(scenario));
    }
  }, [showAIField, scenario]);

  const handleApplyAIField = useCallback(() => {
    setOriginalFielders([...fielders]);
    setOriginalEval(evaluation);
    const aiPositions = scenario.aiField.map((pos, i) => ({
      id: `f${i + 1}`,
      name: pos.positionName,
      x: pos.x,
      y: pos.y,
      isUser: true,
    }));
    setFielders(aiPositions);
    setIsAIFieldApplied(true);
    setShowAIField(false);
  }, [fielders, evaluation, scenario]);

  const handleRestoreField = useCallback(() => {
    if (originalFielders) {
      setFielders(originalFielders);
      setIsAIFieldApplied(false);
    }
  }, [originalFielders]);

  const handleRestoreOriginalWhatIf = useCallback(() => {
    if (originalFielders) {
      setFielders(originalFielders);
    }
  }, [originalFielders]);

  const comparisonSummary = evaluation && aiEvaluation
    ? generateComparisonSummary(evaluation, aiEvaluation, scenario)
    : '';

  const TABS = [
    { id: 'metrics', label: 'Evaluation', icon: Trophy },
    { id: 'battle', label: 'Field Battle', icon: Swords },
    { id: 'whatif', label: 'What-If Lab', icon: Compass },
    { id: 'chat', label: 'Ask Captain', icon: MessageSquare },
  ] as const;

  return (
    <div
      className="flex min-h-screen flex-col bg-ink font-sans text-slate-100"
      onPointerMove={(event) => {
        const card = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('.card') : null;
        if (!card) return;
        const bounds = card.getBoundingClientRect();
        card.style.setProperty('--spot-x', `${event.clientX - bounds.left}px`);
        card.style.setProperty('--spot-y', `${event.clientY - bounds.top}px`);
      }}
    >
      {/* ── Top Navigation Bar ── */}
      <header className="dashboard-header sticky top-0 z-50 border-b border-slate-800/80 bg-slate-950/85">
        <div className="page-shell flex items-center justify-between gap-3 py-2.5">
          <div className="flex items-center gap-3">
            <div className="brand-mark" aria-hidden="true">
              <Target size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-semibold text-slate-100 tracking-tight">FIELDIQ</h1>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              className="theme-toggle"
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            >
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
              <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
            </button>

            {/* Mode switch */}
            <div className="mode-switch">
              <button
                onClick={() => setMode('over')}
                className={`mode-switch-button ${mode === 'over' ? 'is-active' : ''}`}
              >
                <PlayCircle size={12} /> T20 Over
              </button>
              <button
                onClick={() => setMode('lab')}
                className={`mode-switch-button ${mode === 'lab' ? 'is-active' : ''}`}
              >
                <SlidersHorizontal size={12} /> Field Lab
              </button>
            </div>

            {/* Live score pill (Field Lab only) */}
            {mode === 'lab' && evaluation && (
              <div className="flex items-center gap-2.5 border-l border-slate-700 px-3.5 py-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                <span className="text-xs text-slate-400 font-medium">Live Tactical Score</span>
                <span className="text-base font-black font-mono text-slate-100">
                  {evaluation.overallScore}
                </span>
                <span className="text-xs text-slate-500">/100</span>
              </div>
            )}

            {mode === 'lab' && (
              <button
                onClick={handleReset}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-xl border border-slate-700/60 transition-colors hover:text-slate-900"
              >
                <RefreshCw size={13} />
                Reset Field
              </button>
            )}
          </div>
        </div>
      </header>

      {mode === 'over' ? (
        <main className="flex-1">
          <T20OverMode />
        </main>
      ) : (
      <>
      {/* ── Subheader Banner: Instructions ── */}
      <div className="dashboard-context border-b border-slate-800/50 bg-slate-950/40">
        <div className="page-shell flex flex-wrap items-center justify-between gap-2 py-2 text-[11px] text-slate-300">
          <div className="flex items-center gap-2">
            <span className="text-slate-500"><strong>Field setup</strong></span>
            <span>Adjust the nine fielders to counter batter tendencies, then review the analysis.</span>
          </div>
          <span className="text-slate-500 text-[11px]">All bowler speeds, shot distributions & match contexts are simulated.</span>
        </div>
      </div>

      {/* ── Main dashboard: 12-col grid at desktop, 6-col at tablet ── */}
      <main className="dashboard-main page-shell flex-1 py-4">
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-6 xl:grid-cols-12">

          {/* ════ LEFT COLUMN — 3/12: scenario + brief ════ */}
          <div className="flex min-w-0 flex-col gap-4 md:col-span-2 xl:col-span-3">
            <MatchScenarioPanel
              scenario={scenario}
              scenarios={SCENARIOS}
              onScenarioChange={handleScenarioChangeWithAIReset}
            />
            
            <ScenarioTacticalGuide
              scenario={scenario}
              evaluation={evaluation}
            />
          </div>

          {/* ════ CENTER COLUMN — 6/12: ground + roster ════ */}
          <div className="flex min-w-0 flex-col gap-4 md:col-span-4 xl:col-span-6">
            <FieldControls
              fielderCount={fielders.length}
              isLocked={isLocked}
              hasAnalysis={hasAnalysis}
              isAnalysing={isAnalysing}
              onLock={() => setIsLocked(true)}
              onUnlock={() => setIsLocked(false)}
              onReset={handleReset}
              onAnalyse={handleAnalyse}
            />

            {/* Stadium Visual Box */}
            <Card>
              <CardHead
                title="Interactive Stadium Canvas"
                sub="Drag the nine fielders to set your field"
                action={<Chip tone="green">{scenario.format} regulations</Chip>}
              />
              <CardBody>
                <CricketGround
                fielders={fielders}
                onFieldersChange={setFielders}
                aiFielders={currentAIFielders}
                showAIField={showAIField}
                evaluation={evaluation}
                showHeatmap={showHeatmap}
                scenario={scenario}
                isLocked={isLocked}
                selectedId={selectedFielderId}
                onSelectFielder={setSelectedFielderId}
              />
              </CardBody>
            </Card>

            {/* Fielder Roster below ground */}
            <QuickFielderRoster
              fielders={fielders}
              isLocked={isLocked}
              selectedId={selectedFielderId}
              onSelectFielder={(id) => setSelectedFielderId(id === selectedFielderId ? null : id)}
            />
          </div>

          {/* ════ RIGHT COLUMN — 3/12: evaluation hub ════ */}
          <div className="flex min-w-0 flex-col gap-4 md:col-span-6 xl:col-span-3">
            {/* Tab navigation for Right Column */}
            <div className="seg grid-cols-4">
              {TABS.map(tab => {
                const Icon = tab.icon;
                const isActive = activeRightTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveRightTab(tab.id)}
                    data-active={isActive}
                    className="seg-item"
                  >
                    <Icon size={14} />
                    <span className="leading-none">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* TAB CONTENT: Live Evaluation Metrics */}
            {activeRightTab === 'metrics' && evaluation && (
              <FieldAnalysis
                evaluation={evaluation}
                showHeatmap={showHeatmap}
                onToggleHeatmap={() => setShowHeatmap(p => !p)}
                prevScore={originalEval?.overallScore}
              />
            )}

            {/* TAB CONTENT: Field Battle */}
            {activeRightTab === 'battle' && evaluation && (
              aiEvaluation ? (
                <FieldComparison
                  userEval={evaluation}
                  aiEval={aiEvaluation}
                  comparisonSummary={comparisonSummary}
                />
              ) : (
                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 text-center space-y-3">
                  <div className="w-12 h-12 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex items-center justify-center mx-auto text-amber-400">
                    <Swords size={24} />
                  </div>
                  <h3 className="text-sm font-bold text-slate-100">Optimal setup available for comparison</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Run a field analysis or display the optimal setup to compare placements.
                  </p>
                  <button
                    onClick={handleAnalyse}
                    disabled={isAnalysing}
                    className="btn btn-primary btn-block"
                  >
                    Run Comparison Now
                  </button>
                </div>
              )
            )}

            {/* TAB CONTENT: What-If Experimentation Lab */}
            {activeRightTab === 'whatif' && evaluation && (
              <WhatIfSimulator
                originalScore={originalEval}
                currentScore={evaluation}
                onRestoreOriginal={handleRestoreOriginalWhatIf}
                hasOriginal={!!originalEval}
              />
            )}

            {/* TAB CONTENT: Contextual Captain Chat */}
            {activeRightTab === 'chat' && (
              <CaptainChat
                scenario={scenario}
                fielders={fielders}
                evaluation={evaluation}
              />
            )}

            {/* AI Recommendation Card (Appears whenever analysis is done) */}
            {isAnalysing && (
              <AIRecommendation
                analysis={{ whatYouDidWell: '', whatYouMissed: '', biggestRisk: '', recommendation: '', reasoning: '', aiScore: 0, userScore: 0, isLLMGenerated: false }}
                isLoading={true}
                onShowAIField={handleShowAIField}
                onApplyAIField={handleApplyAIField}
                onRestoreField={handleRestoreField}
                showAIField={showAIField}
                hasOriginalField={isAIFieldApplied}
              />
            )}

            {aiAnalysis && !isAnalysing && (
              <AIRecommendation
                analysis={aiAnalysis}
                isLoading={false}
                onShowAIField={handleShowAIField}
                onApplyAIField={handleApplyAIField}
                onRestoreField={handleRestoreField}
                showAIField={showAIField}
                hasOriginalField={isAIFieldApplied}
              />
            )}
          </div>
        </div>
      </main>

      {/* ── Footer ── */}
      <footer className="dashboard-footer border-t border-slate-900 bg-slate-950/60 py-4">
        <div className="page-shell text-center text-[11px]">
          FieldIQ cricket fielding analytics • All batter tendencies, bowler profiles, and shot
          distributions are simulated for game design purposes.
        </div>
      </footer>
      </>
      )}
    </div>
  );
}
