import type {
  AIBenchmark,
  LeaderboardData,
  OverAnalysis,
  OverEvaluation,
  OverFieldEvaluation,
  OverSummary,
} from '../types/over';

/** Detail cards that live in the insights sheet instead of the summary column. */
export type InsightKey = 'model' | 'fielding' | 'coverage' | 'debrief';

export const INSIGHT_TITLES: Record<InsightKey, string> = {
  model: 'Tactical scoring model',
  fielding: 'Fielding execution',
  coverage: 'Coverage diagnostics',
  debrief: 'Over insights',
};

export const INSIGHT_SHORT: Record<InsightKey, string> = {
  model: 'Scoring',
  fielding: 'Fielding',
  coverage: 'Coverage',
  debrief: 'Debrief',
};

/** Everything the summary screen and its insight sheet need to render. */
export interface SummaryData {
  evaluation: OverEvaluation;
  over: OverSummary;
  fieldEvaluation: OverFieldEvaluation;
  aiBenchmark: AIBenchmark;
  analysis: OverAnalysis | null;
  analysing: boolean;
  leaderboard: LeaderboardData | null;
  aiScore: number;
  highlightId: string | null;
}
