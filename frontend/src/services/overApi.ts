import type {
  AIBenchmark,
  DeliveryResult,
  FieldPoint,
  FieldValidation,
  LeaderboardData,
  OverAnalysis,
  OverChatResponse,
  OverChatTurn,
  OverScenarioData,
  OverScenarioSummary,
  SimulateResponse,
  StrikerHand,
  SystemMetrics,
} from '../types/over';

const API_BASE = import.meta.env.VITE_API_BASE || '';

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    let detail: unknown = null;
    try {
      detail = await response.json();
    } catch {
      detail = await response.text();
    }
    throw new Error(
      typeof detail === 'object' && detail && 'detail' in detail
        ? JSON.stringify((detail as { detail: unknown }).detail)
        : `API error ${response.status}`
    );
  }
  return response.json();
}

export async function fetchOverScenarios(): Promise<OverScenarioSummary[]> {
  const response = await fetch(`${API_BASE}/over/scenarios`);
  if (!response.ok) throw new Error(`Scenarios API error ${response.status}`);
  return response.json();
}

export async function fetchOverScenario(scenarioId = 't20-death-over'): Promise<OverScenarioData> {
  const response = await fetch(`${API_BASE}/over/scenario?scenario_id=${encodeURIComponent(scenarioId)}`);
  if (!response.ok) throw new Error(`Scenario API error ${response.status}`);
  return response.json();
}

export interface SimulatePayload {
  scenario_id?: string;
  fielders: FieldPoint[];
  striker_hand: StrikerHand;
  seed: number;
  captain_name?: string;
  submit_leaderboard?: boolean;
}

export async function simulateOver(payload: SimulatePayload): Promise<SimulateResponse> {
  return post<SimulateResponse>('/over/simulate', {
    scenario_id: payload.scenario_id ?? 't20-death-over',
    ...payload,
  });
}

export async function analyseOver(
  payload: SimulatePayload,
  replayFeed = false,
  replayEvents?: Record<string, unknown>[]
): Promise<OverAnalysis> {
  return post<OverAnalysis>('/over/analyse', {
    scenario_id: payload.scenario_id ?? 't20-death-over',
    replay_feed: replayFeed,
    replay_events: replayEvents,
    ...payload,
  });
}

export async function validateFieldRemote(
  fielders: FieldPoint[],
  strikerHand: StrikerHand,
  scenarioId = 't20-death-over'
): Promise<FieldValidation> {
  return post<FieldValidation>('/over/validate-field', {
    scenario_id: scenarioId,
    fielders,
    striker_hand: strikerHand,
  });
}

export async function fetchBenchmark(
  seed: number,
  strikerHand: StrikerHand,
  scenarioId = 't20-death-over'
): Promise<AIBenchmark> {
  const response = await fetch(
    `${API_BASE}/over/benchmark?seed=${seed}&striker_hand=${strikerHand}&scenario_id=${encodeURIComponent(scenarioId)}`
  );
  if (!response.ok) throw new Error(`Benchmark API error ${response.status}`);
  return response.json();
}

export async function fetchLeaderboard(): Promise<LeaderboardData> {
  const response = await fetch(`${API_BASE}/leaderboard`);
  if (!response.ok) throw new Error(`Leaderboard API error ${response.status}`);
  return response.json();
}

export async function checkOverBackend(): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE}/health`);
    return response.ok;
  } catch {
    return false;
  }
}

export async function scoreLiveOver(payload: SimulatePayload): Promise<SimulateResponse> {
  return post<SimulateResponse>('/over/live/score', {
    scenario_id: payload.scenario_id ?? 't20-death-over',
    ...payload,
  });
}

export async function ingestLiveWebhook(
  payload: SimulatePayload & { events: Record<string, unknown>[]; feed_id?: string }
): Promise<SimulateResponse> {
  return post<SimulateResponse>('/over/live/ingest', {
    scenario_id: payload.scenario_id ?? 't20-death-over',
    ...payload,
  });
}

export async function fetchMetrics(): Promise<SystemMetrics> {
  const response = await fetch(`${API_BASE}/metrics`);
  if (!response.ok) throw new Error(`Metrics API error ${response.status}`);
  return response.json();
}

export async function streamLiveOver(
  payload: SimulatePayload & { delay_ms?: number },
  handlers: {
    onBall: (ball: DeliveryResult, totalBalls: number) => void;
    onSummary: (summary: SimulateResponse) => void;
  },
  signal?: AbortSignal
): Promise<void> {
  const response = await fetch(`${API_BASE}/over/live/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      scenario_id: payload.scenario_id ?? 't20-death-over',
      delay_ms: payload.delay_ms ?? 1500,
      ...payload,
    }),
    signal,
  });

  if (!response.ok || !response.body) {
    throw new Error(`Live stream error ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatchBlock = (block: string) => {
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const raw of block.split('\n')) {
      const line = raw.trimEnd();
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (!dataLines.length) return;
    let parsed: any;
    try {
      parsed = JSON.parse(dataLines.join('\n'));
    } catch {
      return; // ignore a malformed frame instead of aborting the whole stream
    }
    if (eventName === 'ball') {
      handlers.onBall(parsed.ball as DeliveryResult, Number(parsed.total_balls ?? 6));
    } else if (eventName === 'summary') {
      handlers.onSummary(parsed as SimulateResponse);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx = buffer.indexOf('\n\n');
    while (idx !== -1) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      if (block.trim()) dispatchBlock(block);
      idx = buffer.indexOf('\n\n');
    }
  }
  if (buffer.trim()) dispatchBlock(buffer);
}

export async function chatOver(payload: {
  scenario_id?: string;
  fielders: FieldPoint[];
  striker_hand: StrikerHand;
  seed: number;
  message: string;
  conversation_history: OverChatTurn[];
}): Promise<OverChatResponse> {
  return post<OverChatResponse>('/over/chat', {
    scenario_id: payload.scenario_id ?? 't20-death-over',
    ...payload,
  });
}
