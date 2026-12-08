// Types for the T20 over workflow (mirror of backend/app/schemas/over.py output)

export type StrikerHand = 'right' | 'left';

export interface FieldPoint {
  id: string;
  x: number;
  y: number;
}

export interface FielderProfile {
  name: string;
  role: string;
  reaction_time: number;
  speed_mps: number;
  diving_reach_m: number;
  skill: number;
}

export interface PlayerProfile {
  name: string;
  hand: StrikerHand;
  style: string;
  strengths: string[];
  weaknesses: string[];
  tendency: string;
  form?: string;
}

export interface BowlerProfile {
  name: string;
  type: string;
  style: string;
  pace: string;
  strengths: string[];
  weaknesses: string[];
  economy: string;
  overs_left: number;
}

export interface MatchState {
  competition: string;
  teams: string;
  format: string;
  innings: string;
  score_runs: number;
  wickets: number;
  over: number;
  balls_bowled: number;
  target: number;
  runs_required: number;
  balls_remaining: number;
  required_rate: number;
  current_rate: number;
  overs_limit: number;
}

export interface PitchInfo {
  type: string;
  outfield: string;
  outfield_speed: number;
  notes: string;
  dew: string;
}

export interface PreviousOver {
  over: number;
  runs: number;
  wickets: number;
  summary: string;
  key_moment: string;
}

export interface ValidationViolation {
  code: string;
  message: string;
  limit: number;
  count: number;
  fielder_ids: string[];
}

export interface FieldValidation {
  legal: boolean;
  format: string;
  phase: string;
  striker_hand: StrikerHand;
  regulation_label: string;
  fielder_count: number;
  inside_circle: number;
  outside_circle: number;
  outside_limit: number;
  leg_side_count: number;
  leg_side_limit: number;
  behind_square_leg_count: number;
  behind_square_leg_limit: number;
  violations: ValidationViolation[];
  outside_ids: string[];
  leg_side_ids: string[];
  behind_square_leg_ids: string[];
}

export interface OverFieldEvaluation {
  overall_score: number;
  leg_side_coverage: number;
  off_side_coverage: number;
  boundary_protection: number;
  inner_circle_coverage: number;
  exposed_zones: string[];
  recommendations: string[];
  zone_scores: {
    zone_name: string;
    coverage: number;
    nearest_fielder_distance: number;
    probability: number;
  }[];
}

export interface OverScenarioData {
  id: string;
  match: MatchState;
  striker: PlayerProfile;
  non_striker: PlayerProfile;
  bowler: BowlerProfile;
  pitch: PitchInfo;
  previous_over: PreviousOver;
  shot_zones: { name: string; x: number; y: number; probability: number; is_boundary: boolean; is_leg_side: boolean }[];
  default_field: FieldPoint[];
  ai_field: FieldPoint[];
  ai_field_positions: { positionName: string; x: number; y: number; reasoning?: string }[];
  validation: FieldValidation;
  default_field_evaluation: OverFieldEvaluation;
  ai_field_evaluation: OverFieldEvaluation;
  leaderboard: LeaderboardData;
  fielder_profiles: Record<string, FielderProfile>;
  keeper_profile: FielderProfile;
  delivery_plans: { index: number; delivery_type: string; note: string }[];
  rules_format: string;
  phase: string;
}

export interface TrajectoryPoint {
  t: number;
  x: number;
  y: number;
  h: number;
  air: number;
}

export interface Trajectory {
  points: TrajectoryPoint[];
  duration: number;
  boundary_crossed: boolean;
  is_six: boolean;
  stopped_distance: number;
  angle_deg: number;
  speed_mps: number;
  loft: number;
  landing: { x: number; y: number };
}

export interface Interception {
  fielder_id: string;
  fielder_name: string;
  position_name: string;
  start: { x: number; y: number };
  required_distance: number;
  closest_time: number;
  available_time: number;
  reachable_distance: number;
  reach_margin: number;
  probability: number;
  needs_dive: boolean;
  point: { x: number; y: number };
  ball_speed_px: number;
  factors: { skill: number; ball_speed: number; direction: number; ground: number };
}

export interface DeliveryOutcome {
  runs: number;
  wicket: boolean;
  wicket_type: string | null;
  four: boolean;
  six: boolean;
  dot: boolean;
  raw_runs: number;
  boundary_bound: boolean;
  label: string;
  source?: 'recorded_replay' | 'simulation';
}

export interface DeliveryPlacement {
  score: number;
  proximity: number;
  region: number;
  depth: number;
  tendency: number;
  nearest_required_distance: number;
  nearest_zone_distance: number;
  exposed: boolean;
}

export interface DeliveryResult {
  index: number;
  over_ball: string;
  delivery_type: string;
  length: string;
  line: string;
  note: string;
  shot: {
    type: string;
    type_label: string;
    zone: string;
    direction_deg: number;
    speed_mps: number;
    loft: number;
  };
  trajectory: Trajectory;
  interceptions: Interception[];
  primary_interception: Interception | null;
  fielding: {
    outcome: 'clean_stop' | 'diving_stop' | 'misfield' | 'passed' | 'none';
    label: string;
    fielder_id: string | null;
    fielder_name: string | null;
    execution_quality: number;
    runs_saved_by_execution: number;
    catch_attempt: boolean;
    fielding_time: number;
    runs_available_by_time: number;
  };
  outcome: DeliveryOutcome;
  placement: DeliveryPlacement;
  expected_runs_prevented: number;
  score_after: { runs: number; wickets: number; balls_bowled: number };
  narrative: string;
}

export interface OverSummary {
  runs: number;
  wickets: number;
  boundaries: number;
  fours: number;
  sixes: number;
  dots: number;
  boundary_runs_conceded: number;
  run_rate: number;
  score: string;
  chase_state: string;
  required_rate_after: number;
  execution: Record<string, number>;
  execution_runs_saved: number;
  mean_placement_quality: number;
  exposed_balls: number;
  catches: number;
  deliveries: DeliveryResult[];
}

export interface ScoreComponent {
  key: string;
  label: string;
  value: number;
  weight: number;
  contribution: number;
  raw: string;
}

export interface OverEvaluation {
  captain_score: number;
  components: ScoreComponent[];
  weights: Record<string, number>;
  expected_runs_prevented: number;
  prediction_accuracy: number;
  interception_opportunity: number;
  legality_penalty: number;
  legal: boolean;
  captain_points: number;
  exposed_zones: string[];
  fielding_execution: Record<string, number>;
  fielding_runs_saved: number;
  notes: string[];
  explainability: { metric: string; weight: number; value: number; contribution: number; basis: string }[];
}

export interface LeaderboardRow {
  id: string;
  captain: string;
  score: number;
  points: number;
  runs_conceded: number;
  wickets: number;
  expected_runs_prevented: number;
  legal: boolean;
  seed: number | null;
  created_at: string;
}

export interface LeaderboardData {
  rows: LeaderboardRow[];
  count: number;
  best_score: number;
  average_score: number;
  best_points: number;
  ai_score: number;
  rank?: number | null;
  entry_id?: string;
}

export interface BenchmarkOverSummary {
  runs: number;
  wickets: number;
  boundaries: number;
  fours: number;
  sixes: number;
  dots: number;
  boundary_runs_conceded: number;
  run_rate: number;
  score: string;
  chase_state: string;
  required_rate_after: number;
  execution: Record<string, number>;
  execution_runs_saved: number;
  mean_placement_quality: number;
  exposed_balls: number;
  catches: number;
}

/** The AI field run through the same six-ball simulation and captain scoring. */
export interface AIBenchmark {
  seed: number;
  striker_hand: StrikerHand;
  captain_score: number;
  captain_points: number;
  expected_runs_prevented: number;
  prediction_accuracy: number;
  runs_conceded: number;
  wickets: number;
  fours: number;
  sixes: number;
  legal: boolean;
  field_evaluation: OverFieldEvaluation;
  evaluation: OverEvaluation;
  over_summary: BenchmarkOverSummary;
}

export interface SimulateResponse {
  seed: number;
  scenario_id: string;
  striker_hand: StrikerHand;
  striker: { name: string; hand: StrikerHand };
  zones: OverScenarioData['shot_zones'];
  validation: FieldValidation;
  field_evaluation: OverFieldEvaluation;
  evaluation: OverEvaluation;
  over: OverSummary;
  expected_runs_prevented_total: number;
  ai_benchmark: AIBenchmark;
  leaderboard: LeaderboardData | null;
}

export interface SuggestedMove {
  fielder_id: string;
  fielder_name?: string;
  target_zone: string;
  x: number;
  y: number;
  reason: string;
  score_before?: number;
  score_after?: number;
  score_delta?: number;
}

export interface OverAnalysis {
  headline: string;
  what_worked: string[];
  exposed_zones: string[];
  key_deliveries: string[];
  bowler_field_fit: string;
  next_over: string;
  suggested_moves?: SuggestedMove[];
  is_llm_generated: boolean;
}

export interface OverChatTurn {
  role: 'user' | 'captain';
  content: string;
}

export interface OverChatResponse {
  reply: string;
  tools_used: string[];
  suggested_moves: SuggestedMove[];
  is_llm_generated: boolean;
}

export interface OverScenarioSummary {
  id: string;
  teams: string;
  over: number;
  phase: string;
  bowler: string;
  bowler_style: string;
  striker: string;
  pitch_type: string;
}

export interface SystemMetrics {
  status: string;
  ai_configured: boolean;
  simulations_total: number;
  live_ingests_total: number;
  llm_calls_total: number;
  llm_fallbacks_total: number;
  avg_llm_latency_ms: number;
  grounding_checks_passed: number;
  grounding_checks_failed: number;
  tool_calls_total: number;
}
