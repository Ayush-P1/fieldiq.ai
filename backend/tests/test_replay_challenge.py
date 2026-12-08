from types import SimpleNamespace

from app.ai import over_analysis
from app.engines.evaluation_engine import FielderPos
from app.engines.live_feed import LIVE_OVER_FEED, LiveFeedAdapter
from app.engines.over_scenario import DEFAULT_FIELD, T20_OVER
from app.engines.simulation_engine import simulate_over


def _fielders():
    return [FielderPos(id=f['id'], x=f['x'], y=f['y']) for f in DEFAULT_FIELD]


def test_suggested_move_kept_when_legal_and_improving(monkeypatch):
    fielders = _fielders()
    monkeypatch.setattr(over_analysis, 'validate_field_rules', lambda *args: SimpleNamespace(legal=True))
    monkeypatch.setattr(
        over_analysis,
        'simulate_over',
        lambda positions, *args, **kwargs: {'positions': positions},
    )
    monkeypatch.setattr(over_analysis, 'effective_zones', lambda *args: [])
    monkeypatch.setattr(over_analysis, 'evaluate_field', lambda *args: None)
    monkeypatch.setattr(
        over_analysis,
        'evaluate_over',
        lambda sim, *args: {'captain_score': 57 if sim['positions'][0].x == 120 else 50},
    )

    moves = over_analysis.verify_suggested_moves(
        [{'fielder_id': 'f1', 'target_zone': 'Deep Cover', 'x': 120, 'y': 120}],
        fielders,
        T20_OVER,
        'right',
        2026,
        50,
    )

    assert len(moves) == 1
    assert (moves[0]['score_before'], moves[0]['score_after'], moves[0]['score_delta']) == (50, 57, 7)


def test_suggested_move_rejected_when_field_is_illegal(monkeypatch):
    fielders = _fielders()
    monkeypatch.setattr(over_analysis, 'validate_field_rules', lambda *args: SimpleNamespace(legal=False))
    monkeypatch.setattr(
        over_analysis,
        'simulate_over',
        lambda *args, **kwargs: (_ for _ in ()).throw(AssertionError('illegal field must not be simulated')),
    )

    moves = over_analysis.verify_suggested_moves(
        [{'fielder_id': 'f1', 'target_zone': 'Deep Cover', 'x': 120, 'y': 120}],
        fielders,
        T20_OVER,
        'right',
        2026,
        50,
    )

    assert moves == []


def test_suggested_move_rejected_when_score_does_not_improve(monkeypatch):
    fielders = _fielders()
    monkeypatch.setattr(over_analysis, 'validate_field_rules', lambda *args: SimpleNamespace(legal=True))
    monkeypatch.setattr(over_analysis, 'simulate_over', lambda positions, *args, **kwargs: {})
    monkeypatch.setattr(over_analysis, 'effective_zones', lambda *args: [])
    monkeypatch.setattr(over_analysis, 'evaluate_field', lambda *args: None)
    monkeypatch.setattr(over_analysis, 'evaluate_over', lambda *args: {'captain_score': 50})

    moves = over_analysis.verify_suggested_moves(
        [{'fielder_id': 'f1', 'target_zone': 'Deep Cover', 'x': 120, 'y': 120}],
        fielders,
        T20_OVER,
        'right',
        2026,
        50,
    )

    assert moves == []


def test_replay_correction_uses_latest_revision_and_recorded_result():
    events = [
        {
            'index': 1,
            'revision': 0,
            'shot_zone': LIVE_OVER_FEED[0].zone,
            'shot_type': 'drive',
            'runs_scored': 1,
            'is_wicket': False,
        },
        {
            'index': 1,
            'revision': 1,
            'shot_zone': LIVE_OVER_FEED[0].zone,
            'shot_type': 'drive',
            'runs_scored': 3,
            'is_wicket': False,
        },
    ]
    corrected = LiveFeedAdapter.from_external_payload(
        events,
        valid_zones=[z.name for z in T20_OVER.shot_zones],
        feed_id='corrected-replay-test',
    )
    assert len(corrected.events) == 1
    assert corrected.events[0].actual_runs == 3

    plans = corrected.get_delivery_plans()
    result = simulate_over(_fielders(), T20_OVER, seed=2026, delivery_plans_override=plans)
    delivery = result['over']['deliveries'][0]
    assert delivery['outcome']['runs'] == 3
    assert delivery['outcome']['source'] == 'recorded_replay'


def test_replay_endpoint_scores_recorded_six_ball_results():
    from fastapi.testclient import TestClient
    from app.main import app

    response = TestClient(app).post(
        '/over/live/score',
        json={
            'scenario_id': 't20-death-over',
            'fielders': [{'id': f.id, 'x': f.x, 'y': f.y} for f in _fielders()],
            'striker_hand': 'right',
            'seed': 2026,
            'submit_leaderboard': False,
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body['over']['runs'] == sum(event.actual_runs for event in LIVE_OVER_FEED)
    assert body['over']['wickets'] == sum(event.actual_wicket for event in LIVE_OVER_FEED)
    assert all(d['outcome']['source'] == 'recorded_replay' for d in body['over']['deliveries'])
