"""
FieldIQ FastAPI backend
"""
import asyncio
import hmac
import json
import os
from typing import Optional
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, StreamingResponse
from dotenv import load_dotenv

load_dotenv()

from .schemas.field import (
    AnalyseFieldRequest,
    AICaptainResponse,
    ChatRequest,
    ChatResponse,
)
from .schemas.over import (
    AnalyseOverRequest,
    BenchmarkOut,
    FieldValidationOut,
    LiveIngestRequest,
    LiveOverRequest,
    OverAnalysisOut,
    OverChatRequest,
    OverChatResponse,
    SimulateOverRequest,
    SimulateOverResponse,
    ValidateFieldRequest,
)
from .engines.evaluation_engine import evaluate_field, evaluate_over, FielderPos
from .engines.scenario_engine import SCENARIOS
from .engines.cricket_rules import validate_field as validate_field_rules
from .engines.over_scenario import OVER_SCENARIOS
from .engines.simulation_engine import effective_zones, simulate_over
from .engines.live_feed import LiveFeedAdapter
from .engines.telemetry import telemetry
from .engines import leaderboard_engine
from .ai.captain import analyse_with_llm, chat_with_llm, rule_based_analysis, rule_based_chat
from .ai.over_analysis import analyse_over_with_llm, rule_based_over_analysis
from .ai.over_chat import chat_over_with_llm
from .ratelimit import rate_limit

app = FastAPI(
    title='FieldIQ API',
    description='AI Cricket Captain field analysis backend',
    version='1.0.0',
)

# CORS_ORIGINS="https://a.example,https://b.example" restricts browser origins.
# Unset => allow any origin (fine for local dev / same-origin single-service deploys).
# No cookies are used, so credentials stay off.
_cors_origins = [o.strip() for o in os.environ.get('CORS_ORIGINS', '*').split(',') if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins or ['*'],
    allow_credentials=False,
    allow_methods=['*'],
    allow_headers=['*'],
)


@app.exception_handler(RequestValidationError)
async def _validation_error_handler(_request, exc: RequestValidationError):
    # Default handler echoes the offending input, which breaks on NaN/Infinity
    # (not JSON-serialisable) and leaks big payloads. Return only safe fields.
    errors = [
        {'loc': list(e.get('loc', [])), 'msg': e.get('msg', ''), 'type': e.get('type', '')}
        for e in exc.errors()
    ]
    return JSONResponse(status_code=422, content={'detail': errors})


@app.get('/health')
def health():
    api_key_configured = bool(os.environ.get('GEMINI_API_KEY', '').strip())
    return {
        'status': 'ok',
        'version': '2.0.0',
        'ai_mode': 'gemini-llm' if api_key_configured else 'rule-based',
        'scenarios': list(SCENARIOS.keys()),
        'over_scenarios': list(OVER_SCENARIOS.keys()),
    }


@app.post('/analyse', response_model=AICaptainResponse, dependencies=[Depends(rate_limit)])
async def analyse_field(request: AnalyseFieldRequest):
    """Analyse user's field placement and return AI tactical feedback."""
    scenario = SCENARIOS.get(request.scenario_id)
    if not scenario:
        raise HTTPException(status_code=404, detail=f'Scenario not found: {request.scenario_id}')

    # Convert request to internal types
    fielder_positions = [
        FielderPos(id=f.id, x=f.x, y=f.y)
        for f in request.fielder_positions
    ]

    # Re-evaluate using backend engine (verification)
    evaluation = evaluate_field(fielder_positions, scenario.shot_zones, scenario.batter_hand)

    # Try LLM first, fall back to rule-based
    llm_result = await analyse_with_llm(request, scenario, evaluation)
    if llm_result:
        return llm_result

    return rule_based_analysis(scenario, evaluation)


@app.post('/chat', response_model=ChatResponse, dependencies=[Depends(rate_limit)])
async def chat(request: ChatRequest):
    """Chat with the AI captain."""
    scenario = SCENARIOS.get(request.scenario_id)
    if not scenario:
        raise HTTPException(status_code=404, detail=f'Scenario not found: {request.scenario_id}')

    evaluation = None
    if request.evaluation:
        from .engines.evaluation_engine import EvaluationResult, ZoneScore
        evaluation = EvaluationResult(
            overall_score=request.evaluation.get_overall_score(),
            leg_side_coverage=request.evaluation.get_leg_coverage(),
            off_side_coverage=request.evaluation.get_off_coverage(),
            boundary_protection=request.evaluation.get_boundary_protection(),
            inner_circle_coverage=request.evaluation.get_inner_coverage(),
            exposed_zones=request.evaluation.get_exposed_zones(),
            zone_scores=[
                ZoneScore(
                    zone_name=zs.resolved_zone_name,
                    coverage=zs.coverage,
                    nearest_fielder_distance=zs.resolved_distance,
                    probability=zs.probability,
                )
                for zs in request.evaluation.get_zone_scores()
            ],
            recommendations=request.evaluation.recommendations or [],
        )

    # Try LLM
    llm_reply = await chat_with_llm(request, scenario, evaluation)
    if llm_reply:
        return ChatResponse(reply=llm_reply, is_llm_generated=True)

    reply = rule_based_chat(request.message, scenario, evaluation)
    return ChatResponse(reply=reply, is_llm_generated=False)


@app.get('/scenarios')
def get_scenarios():
    """List available scenarios."""
    return [
        {
            'id': s.id,
            'name': s.name,
            'format': s.format,
            'description': s.description,
        }
        for s in SCENARIOS.values()
    ]


# ══════════════════════════════════════════════════════════════════════════
# T20 over workflow
# ══════════════════════════════════════════════════════════════════════════


def _as_fielder_pos(points) -> list:
    """Accept dicts or pydantic models and produce the engine's fielder type."""
    out = []
    for p in points:
        if isinstance(p, dict):
            out.append(FielderPos(id=p['id'], x=float(p['x']), y=float(p['y'])))
        else:
            out.append(FielderPos(id=p.id, x=float(p.x), y=float(p.y)))
    return out


def _serialize_field_evaluation(result) -> dict:
    return {
        'overall_score': result.overall_score,
        'leg_side_coverage': result.leg_side_coverage,
        'off_side_coverage': result.off_side_coverage,
        'boundary_protection': result.boundary_protection,
        'inner_circle_coverage': result.inner_circle_coverage,
        'exposed_zones': result.exposed_zones,
        'recommendations': result.recommendations,
        'zone_scores': [
            {
                'zone_name': zs.zone_name,
                'coverage': round(zs.coverage, 4),
                'nearest_fielder_distance': round(zs.nearest_fielder_distance, 2),
                'probability': zs.probability,
            }
            for zs in result.zone_scores
        ],
    }


def _request_fielders(scenario, request) -> list:
    """Convert request fielders, rejecting ids the scenario doesn't have."""
    known = {p['id'] for p in scenario.default_field}
    unknown = sorted({p.id for p in request.fielders} - known)
    if unknown:
        raise HTTPException(status_code=422, detail=f'Unknown fielder id(s): {", ".join(unknown)}')
    return _as_fielder_pos(request.fielders)


def _get_over_scenario(scenario_id: str):
    scenario = OVER_SCENARIOS.get(scenario_id)
    if not scenario:
        raise HTTPException(status_code=404, detail=f'Over scenario not found: {scenario_id}')
    return scenario


def _run_benchmark(
    scenario,
    striker_hand: str,
    seed: int,
    delivery_plans_override=None,
) -> dict:
    """Score the AI-recommended field through the SAME engine and seed.

    This is what makes the comparison fair: the AI field gets the same six
    delivery plans, the same seeded random stream and the same captain-scoring
    model as the user, so both numbers live on one scale.
    """
    ai_fielders = _as_fielder_pos(scenario.ai_field)
    validation = validate_field_rules(
        ai_fielders, striker_hand, scenario.rules_format, scenario.phase
    )
    simulation = simulate_over(
        ai_fielders,
        scenario,
        striker_hand=striker_hand,
        seed=seed,
        delivery_plans_override=delivery_plans_override,
    )
    zones = effective_zones(scenario, striker_hand)
    field_evaluation = evaluate_field(ai_fielders, zones, striker_hand)
    evaluation = evaluate_over(simulation, field_evaluation, validation)
    over = simulation['over']

    return {
        'seed': simulation['seed'],
        'striker_hand': striker_hand,
        'captain_score': evaluation['captain_score'],
        'captain_points': evaluation['captain_points'],
        'expected_runs_prevented': evaluation['expected_runs_prevented'],
        'prediction_accuracy': evaluation['prediction_accuracy'],
        'runs_conceded': over['runs'],
        'wickets': over['wickets'],
        'fours': over['fours'],
        'sixes': over['sixes'],
        'legal': validation.legal,
        'field_evaluation': _serialize_field_evaluation(field_evaluation),
        'evaluation': evaluation,
        'over_summary': {k: v for k, v in over.items() if k != 'deliveries'},
    }


@app.get('/over/scenarios')
def list_over_scenarios():
    """List all configurable T20 Over scenarios for the scenario switcher."""
    return [
        {
            'id': s.id,
            'teams': s.match['teams'],
            'over': s.match['over'],
            'phase': s.phase,
            'bowler': s.bowler['name'],
            'bowler_style': s.bowler['style'],
            'striker': s.striker['name'],
            'pitch_type': s.pitch['type'],
        }
        for s in OVER_SCENARIOS.values()
    ]


@app.get('/over/scenario')
def get_over_scenario(scenario_id: str = 't20-death-over'):
    """Everything the UI needs before the over: match state, players, zones, field."""
    scenario = _get_over_scenario(scenario_id)

    default_field = _as_fielder_pos(scenario.default_field)
    ai_field = _as_fielder_pos(scenario.ai_field)
    zones = effective_zones(scenario, 'right')

    data = scenario.to_dict()
    data['default_field'] = default_field and [
        {'id': f.id, 'x': round(f.x, 2), 'y': round(f.y, 2)} for f in default_field
    ]
    data['ai_field'] = [{'id': f.id, 'x': round(f.x, 2), 'y': round(f.y, 2)} for f in ai_field]
    data['ai_field_positions'] = scenario.ai_field
    data['validation'] = validate_field_rules(
        default_field, 'right', scenario.rules_format, scenario.phase
    ).to_dict()
    data['default_field_evaluation'] = _serialize_field_evaluation(
        evaluate_field(default_field, zones, 'right')
    )
    data['ai_field_evaluation'] = _serialize_field_evaluation(
        evaluate_field(ai_field, zones, 'right')
    )
    data['leaderboard'] = leaderboard_engine.summary()
    return data


@app.post('/over/validate-field', response_model=FieldValidationOut)
def post_validate_field(request: ValidateFieldRequest):
    """Legal-only field validation. Never scores the field tactically."""
    scenario = _get_over_scenario(request.scenario_id)
    validation = validate_field_rules(
        _request_fielders(scenario, request),
        request.striker_hand,
        scenario.rules_format,
        scenario.phase,
    )
    return validation.to_dict()


def _execute_over_scoring(
    scenario,
    fielders,
    striker_hand: str,
    seed: Optional[int],
    captain_name: str,
    submit_leaderboard: bool,
    delivery_plans_override=None,
) -> dict:
    validation = validate_field_rules(
        fielders, striker_hand, scenario.rules_format, scenario.phase
    )
    if not validation.legal:
        raise HTTPException(
            status_code=400,
            detail={
                'message': 'Illegal field — correct the violations before starting the over.',
                'validation': validation.to_dict(),
            },
        )

    simulation = simulate_over(
        fielders,
        scenario,
        striker_hand=striker_hand,
        seed=seed,
        delivery_plans_override=delivery_plans_override,
    )
    zones = effective_zones(scenario, striker_hand)
    field_evaluation = evaluate_field(fielders, zones, striker_hand)
    evaluation = evaluate_over(simulation, field_evaluation, validation)
    ai_benchmark = _run_benchmark(
        scenario, striker_hand, simulation['seed'], delivery_plans_override=delivery_plans_override
    )
    telemetry.record_simulation(is_live=(delivery_plans_override is not None))

    leaderboard = None
    if submit_leaderboard:
        result = leaderboard_engine.submit({
            'captain': captain_name,
            'score': evaluation['captain_score'],
            'points': evaluation['captain_points'],
            'runs_conceded': simulation['over']['runs'],
            'wickets': simulation['over']['wickets'],
            'expected_runs_prevented': evaluation['expected_runs_prevented'],
            'legal': validation.legal,
            'seed': simulation['seed'],
        })
        summary = leaderboard_engine.summary()
        summary['rank'] = result['rank']
        summary['entry_id'] = result['entry']['id']
        leaderboard = summary

    return {
        'seed': simulation['seed'],
        'scenario_id': simulation['scenario_id'],
        'striker_hand': simulation['striker_hand'],
        'striker': simulation['striker'],
        'zones': simulation['zones'],
        'validation': validation.to_dict(),
        'field_evaluation': _serialize_field_evaluation(field_evaluation),
        'evaluation': evaluation,
        'over': simulation['over'],
        'expected_runs_prevented_total': simulation['expected_runs_prevented_total'],
        'ai_benchmark': ai_benchmark,
        'leaderboard': leaderboard,
    }


@app.post('/over/simulate', response_model=SimulateOverResponse)
def post_simulate_over(request: SimulateOverRequest):
    """Lock the field, simulate six deliveries and score the decision."""
    scenario = _get_over_scenario(request.scenario_id)
    fielders = _request_fielders(scenario, request)
    return _execute_over_scoring(
        scenario=scenario,
        fielders=fielders,
        striker_hand=request.striker_hand,
        seed=request.seed,
        captain_name=request.captain_name,
        submit_leaderboard=request.submit_leaderboard,
    )


@app.get('/over/live/feed')
def get_live_feed():
    """Return metadata and ball-by-ball events for the live-match replay adapter."""
    return LiveFeedAdapter().describe()


@app.post('/over/live/score', response_model=SimulateOverResponse)
def post_live_score(request: SimulateOverRequest):
    """Score a locked pre-over field against the live-match ball-by-ball feed."""
    scenario = _get_over_scenario(request.scenario_id)
    fielders = _request_fielders(scenario, request)
    live_plans = LiveFeedAdapter().get_delivery_plans()
    return _execute_over_scoring(
        scenario=scenario,
        fielders=fielders,
        striker_hand=request.striker_hand,
        seed=request.seed,
        captain_name=request.captain_name,
        submit_leaderboard=request.submit_leaderboard,
        delivery_plans_override=live_plans,
    )


@app.post('/over/live/stream')
def post_live_stream(request: LiveOverRequest):
    """Stream incoming live-match deliveries via SSE and emit final over scoring."""
    scenario = _get_over_scenario(request.scenario_id)
    fielders = _request_fielders(scenario, request)
    live_plans = LiveFeedAdapter().get_delivery_plans()
    full_result = _execute_over_scoring(
        scenario=scenario,
        fielders=fielders,
        striker_hand=request.striker_hand,
        seed=request.seed,
        captain_name=request.captain_name,
        submit_leaderboard=request.submit_leaderboard,
        delivery_plans_override=live_plans,
    )

    async def event_generator():
        delay_s = request.delay_ms / 1000.0
        for delivery in full_result['over']['deliveries']:
            if delay_s > 0:
                await asyncio.sleep(delay_s)
            payload = json.dumps({'ball': delivery, 'total_balls': len(live_plans)})
            yield f'event: ball\ndata: {payload}\n\n'
        summary_payload = json.dumps(full_result)
        yield f'event: summary\ndata: {summary_payload}\n\n'

    return StreamingResponse(event_generator(), media_type='text/event-stream')


@app.post('/over/live/ingest', response_model=SimulateOverResponse)
def post_live_ingest(request: LiveIngestRequest):
    """Ingest external ball-by-ball webhook JSON and score it against the locked field."""
    scenario = _get_over_scenario(request.scenario_id)
    fielders = _request_fielders(scenario, request)
    valid_zones = [z.name for z in effective_zones(scenario, request.striker_hand)]
    adapter = LiveFeedAdapter.from_external_payload(
        request.events, valid_zones=valid_zones, feed_id=request.feed_id
    )
    return _execute_over_scoring(
        scenario=scenario,
        fielders=fielders,
        striker_hand=request.striker_hand,
        seed=request.seed,
        captain_name=request.captain_name,
        submit_leaderboard=request.submit_leaderboard,
        delivery_plans_override=adapter.get_delivery_plans(),
    )


@app.get('/metrics')
def get_metrics():
    """Return FDE observability telemetry (simulations, live ingests, LLM latency, grounding)."""
    return {
        'status': 'ok',
        'ai_configured': bool(os.environ.get('GEMINI_API_KEY', '').strip()),
        **telemetry.snapshot(),
    }


@app.post('/over/chat', response_model=OverChatResponse, dependencies=[Depends(rate_limit)])
async def post_over_chat(request: OverChatRequest):
    """Tool-calling AI Captain for T20 Over Mode."""
    scenario = _get_over_scenario(request.scenario_id)
    fielders = _request_fielders(scenario, request)
    history = [{'role': m.role, 'content': m.content} for m in request.conversation_history]
    return await chat_over_with_llm(
        message=request.message,
        history=history,
        scenario=scenario,
        fielders=fielders,
        striker_hand=request.striker_hand,
        seed=request.seed,
    )


@app.post('/over/analyse', response_model=OverAnalysisOut, dependencies=[Depends(rate_limit)])
async def post_analyse_over(request: AnalyseOverRequest):
    """Explain the verified simulation. Re-simulates deterministically from the seed."""
    scenario = _get_over_scenario(request.scenario_id)
    fielders = _request_fielders(scenario, request)
    replay_plans = None
    if request.replay_events is not None:
        valid_zones = [z.name for z in effective_zones(scenario, request.striker_hand)]
        replay_plans = LiveFeedAdapter.from_external_payload(
            request.replay_events, valid_zones=valid_zones, feed_id='corrected-replay'
        ).get_delivery_plans()
    elif request.replay_feed:
        replay_plans = LiveFeedAdapter().get_delivery_plans()
    validation = validate_field_rules(
        fielders, request.striker_hand, scenario.rules_format, scenario.phase
    )

    def _score():
        sim = simulate_over(
            fielders, scenario, striker_hand=request.striker_hand, seed=request.seed,
            delivery_plans_override=replay_plans,
        )
        zones = effective_zones(scenario, request.striker_hand)
        field_evaluation = evaluate_field(fielders, zones, request.striker_hand)
        return sim, evaluate_over(sim, field_evaluation, validation)

    # CPU-bound: run off the event loop so other requests keep flowing.
    simulation, evaluation = await run_in_threadpool(_score)

    llm_result = await analyse_over_with_llm(
        scenario, simulation, evaluation, validation,
        fielders, request.striker_hand, simulation['seed'], replay_plans,
    )
    if llm_result:
        return llm_result
    return await run_in_threadpool(
        rule_based_over_analysis,
        scenario, simulation, evaluation, validation,
        fielders, request.striker_hand, simulation['seed'], replay_plans,
    )


@app.get('/over/benchmark', response_model=BenchmarkOut)
def get_benchmark(
    seed: int = 2026,
    striker_hand: str = 'right',
    scenario_id: str = 't20-death-over',
):
    """The AI field's over, simulated and scored exactly like the user's."""
    if striker_hand not in ('right', 'left'):
        raise HTTPException(status_code=400, detail="striker_hand must be 'right' or 'left'")
    scenario = _get_over_scenario(scenario_id)
    return _run_benchmark(scenario, striker_hand, seed)


@app.get('/leaderboard')
def get_leaderboard(ai_score: int = 0):
    summary = leaderboard_engine.summary()
    summary['ai_score'] = ai_score
    return summary


@app.post('/leaderboard/reset')
def reset_leaderboard(x_admin_token: Optional[str] = Header(default=None)):
    """Wipe the leaderboard. Requires the ADMIN_TOKEN env var and a matching X-Admin-Token header."""
    expected = os.environ.get('ADMIN_TOKEN', '').strip()
    if not expected:
        raise HTTPException(status_code=403, detail='Leaderboard reset is disabled (ADMIN_TOKEN not set).')
    if not x_admin_token or not hmac.compare_digest(x_admin_token, expected):
        raise HTTPException(status_code=401, detail='Invalid admin token.')
    leaderboard_engine.reset()
    return leaderboard_engine.summary()


# Mount static files when frontend dist exists (for single-service deployment on Render)
frontend_dist = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../frontend/dist"))
if os.path.exists(frontend_dist):
    app.mount("/assets", StaticFiles(directory=os.path.join(frontend_dist, "assets")), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        file_path = os.path.join(frontend_dist, full_path)
        if os.path.isfile(file_path):
            return FileResponse(file_path)
        return FileResponse(os.path.join(frontend_dist, "index.html"))


