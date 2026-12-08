"""Pydantic schemas for the T20 over workflow."""

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator


MAX_FIELDERS = 11
MAX_CHAT_CHARS = 1000
MAX_HISTORY_TURNS = 20
MAX_WEBHOOK_EVENTS = 12


class FieldPoint(BaseModel):
    id: str = Field(min_length=1, max_length=32)
    # Ground is a 500x500 SVG; reject NaN/Infinity and wild coordinates.
    x: float = Field(ge=-50, le=550, allow_inf_nan=False)
    y: float = Field(ge=-50, le=550, allow_inf_nan=False)
    name: Optional[str] = Field(default=None, max_length=64)


class ValidateFieldRequest(BaseModel):
    scenario_id: str = 't20-death-over'
    fielders: List[FieldPoint] = Field(max_length=MAX_FIELDERS)
    striker_hand: Literal['right', 'left'] = 'right'

    @field_validator('fielders')
    @classmethod
    def _unique_ids(cls, value: List[FieldPoint]) -> List[FieldPoint]:
        ids = [f.id for f in value]
        dupes = sorted({i for i in ids if ids.count(i) > 1})
        if dupes:
            raise ValueError(f'Duplicate fielder id(s): {", ".join(dupes)}')
        return value


class SimulateOverRequest(ValidateFieldRequest):
    seed: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    captain_name: str = Field(default='You', max_length=24)
    submit_leaderboard: bool = True


class AnalyseOverRequest(SimulateOverRequest):
    replay_feed: bool = False
    replay_events: Optional[List[Dict[str, Any]]] = Field(default=None, max_length=MAX_WEBHOOK_EVENTS)


class LiveOverRequest(SimulateOverRequest):
    delay_ms: int = Field(default=1600, ge=0, le=5000)


class LiveIngestRequest(SimulateOverRequest):
    events: List[Dict[str, Any]] = Field(min_length=1, max_length=MAX_WEBHOOK_EVENTS)
    feed_id: str = Field(default='external-webhook', max_length=64)


class OverChatTurn(BaseModel):
    role: Literal['user', 'captain']
    content: str = Field(max_length=MAX_CHAT_CHARS)


class OverChatRequest(ValidateFieldRequest):
    seed: int = Field(default=2026, ge=0, le=10_000_000)
    message: str = Field(min_length=1, max_length=MAX_CHAT_CHARS)
    conversation_history: List[OverChatTurn] = Field(default=[], max_length=MAX_HISTORY_TURNS)


class OverChatResponse(BaseModel):
    reply: str
    tools_used: List[str] = []
    suggested_moves: List['SuggestedMoveOut'] = []
    is_llm_generated: bool = False


class ViolationOut(BaseModel):
    code: str
    message: str
    limit: int
    count: int
    fielder_ids: List[str] = []


class FieldValidationOut(BaseModel):
    legal: bool
    format: str
    phase: str
    striker_hand: str
    regulation_label: str
    fielder_count: int
    inside_circle: int
    outside_circle: int
    outside_limit: int
    leg_side_count: int
    leg_side_limit: int
    behind_square_leg_count: int
    behind_square_leg_limit: int
    violations: List[ViolationOut] = []
    outside_ids: List[str] = []
    leg_side_ids: List[str] = []
    behind_square_leg_ids: List[str] = []


class SuggestedMoveOut(BaseModel):
    fielder_id: str
    fielder_name: str = ''
    target_zone: str
    x: float
    y: float
    reason: str
    score_before: Optional[int] = None
    score_after: Optional[int] = None
    score_delta: Optional[int] = None


class OverAnalysisOut(BaseModel):
    headline: str
    what_worked: List[str] = []
    exposed_zones: List[str] = []
    key_deliveries: List[str] = []
    bowler_field_fit: str = ''
    next_over: str = ''
    suggested_moves: List[SuggestedMoveOut] = []
    is_llm_generated: bool = False


class BenchmarkOut(BaseModel):
    seed: int
    striker_hand: str
    captain_score: int
    captain_points: int
    expected_runs_prevented: float
    prediction_accuracy: float
    runs_conceded: int
    wickets: int
    fours: int
    sixes: int
    legal: bool
    field_evaluation: Dict[str, Any]
    evaluation: Dict[str, Any]
    over_summary: Dict[str, Any]


class SimulateOverResponse(BaseModel):
    seed: int
    scenario_id: str
    striker_hand: str
    striker: Dict[str, Any]
    zones: List[Dict[str, Any]]
    validation: FieldValidationOut
    field_evaluation: Dict[str, Any]
    evaluation: Dict[str, Any]
    over: Dict[str, Any]
    expected_runs_prevented_total: float
    ai_benchmark: BenchmarkOut
    leaderboard: Optional[Dict[str, Any]] = None
