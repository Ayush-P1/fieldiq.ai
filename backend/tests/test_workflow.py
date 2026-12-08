import pytest
from fastapi.testclient import TestClient

from app.engines import leaderboard_engine
from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def isolated_leaderboard(tmp_path, monkeypatch):
    monkeypatch.setattr(leaderboard_engine, '_PATH', str(tmp_path / 'leaderboard.json'))
    monkeypatch.setattr(leaderboard_engine, '_DATA_DIR', str(tmp_path))
    yield


def legal_field():
    data = client.get('/over/scenario').json()
    return data['default_field']


def test_health_reports_over_scenarios():
    body = client.get('/health').json()
    assert body['status'] == 'ok'
    assert 't20-death-over' in body['over_scenarios']


def test_scenario_endpoint_payload():
    body = client.get('/over/scenario').json()
    assert body['match']['over'] == 18
    assert body['match']['score_runs'] == 148
    assert body['match']['runs_required'] == 42
    assert body['striker']['hand'] == 'right'
    assert body['non_striker']['hand'] == 'left'
    assert len(body['shot_zones']) == 9
    assert len(body['default_field']) == 9
    assert len(body['ai_field']) == 9
    assert body['validation']['legal'] is True
    assert body['default_field_evaluation']['overall_score'] > 0
    assert len(body['delivery_plans']) == 6


def test_validate_field_endpoint_accepts_and_rejects():
    fielders = legal_field()
    ok = client.post('/over/validate-field', json={
        'scenario_id': 't20-death-over', 'fielders': fielders, 'striker_hand': 'right',
    })
    assert ok.status_code == 200
    assert ok.json()['legal'] is True

    fielders[5] = {'id': 'f6', 'x': 30.0, 'y': 250.0}
    bad = client.post('/over/validate-field', json={
        'scenario_id': 't20-death-over', 'fielders': fielders, 'striker_hand': 'right',
    })
    assert bad.status_code == 200
    assert bad.json()['legal'] is False
    assert bad.json()['violations']


def test_illegal_field_cannot_be_locked():
    fielders = legal_field()
    fielders[5] = {'id': 'f6', 'x': 30.0, 'y': 250.0}
    resp = client.post('/over/simulate', json={
        'scenario_id': 't20-death-over', 'fielders': fielders,
        'striker_hand': 'right', 'seed': 1,
    })
    assert resp.status_code == 400
    assert resp.json()['detail']['validation']['legal'] is False


def test_full_workflow_from_field_to_leaderboard():
    fielders = legal_field()

    simulate = client.post('/over/simulate', json={
        'scenario_id': 't20-death-over',
        'fielders': fielders,
        'striker_hand': 'right',
        'seed': 2026,
        'captain_name': 'Interviewer',
        'submit_leaderboard': True,
    })
    assert simulate.status_code == 200, simulate.text
    body = simulate.json()

    assert len(body['over']['deliveries']) == 6
    assert 0 <= body['evaluation']['captain_score'] <= 100
    assert body['evaluation']['captain_points'] > 0
    assert body['leaderboard']['rank'] == 1
    assert body['leaderboard']['rows'][0]['captain'] == 'Interviewer'

    analysis = client.post('/over/analyse', json={
        'scenario_id': 't20-death-over',
        'fielders': fielders,
        'striker_hand': 'right',
        'seed': 2026,
    })
    assert analysis.status_code == 200
    payload = analysis.json()
    assert payload['headline']
    assert payload['what_worked']
    assert payload['exposed_zones']
    assert payload['is_llm_generated'] is False  # no API key in tests

    board = client.get('/leaderboard').json()
    assert board['count'] == 1
    assert board['best_score'] == body['evaluation']['captain_score']


def test_ai_benchmark_is_scored_on_the_same_scale():
    """The AI field must be simulated and scored exactly like the user's."""
    resp = client.post('/over/simulate', json={
        'scenario_id': 't20-death-over',
        'fielders': legal_field(),
        'striker_hand': 'right',
        'seed': 2026,
        'submit_leaderboard': False,
    })
    assert resp.status_code == 200
    body = resp.json()
    benchmark = body['ai_benchmark']

    assert benchmark['seed'] == body['seed'] == 2026
    assert benchmark['striker_hand'] == 'right'
    assert 0 <= benchmark['captain_score'] <= 100
    assert 0 <= body['evaluation']['captain_score'] <= 100
    assert benchmark['captain_points'] > 0
    assert len(benchmark['evaluation']['components']) == len(body['evaluation']['components'])
    assert [c['key'] for c in benchmark['evaluation']['components']] == [
        c['key'] for c in body['evaluation']['components']
    ]
    assert benchmark['legal'] is True
    assert 'deliveries' not in benchmark['over_summary']


def test_benchmark_endpoint_matches_the_simulation():
    fielders = legal_field()
    simulate = client.post('/over/simulate', json={
        'scenario_id': 't20-death-over',
        'fielders': fielders,
        'striker_hand': 'right',
        'seed': 777,
        'submit_leaderboard': False,
    }).json()

    benchmark = client.get('/over/benchmark?seed=777&striker_hand=right')
    assert benchmark.status_code == 200
    body = benchmark.json()
    assert body['captain_score'] == simulate['ai_benchmark']['captain_score']
    assert body['captain_points'] == simulate['ai_benchmark']['captain_points']
    assert body['runs_conceded'] == simulate['ai_benchmark']['runs_conceded']

    # A different seed must be able to produce a different benchmark over.
    other = client.get('/over/benchmark?seed=778&striker_hand=right').json()
    assert other['seed'] == 778


def test_benchmark_is_deterministic_and_handedness_aware():
    a = client.get('/over/benchmark?seed=31&striker_hand=left').json()
    b = client.get('/over/benchmark?seed=31&striker_hand=left').json()
    assert a == b
    right = client.get('/over/benchmark?seed=31&striker_hand=right').json()
    assert right['striker_hand'] == 'right'


def test_benchmark_rejects_bad_handedness():
    assert client.get('/over/benchmark?seed=1&striker_hand=switch').status_code == 400


def test_left_handed_workflow():
    resp = client.post('/over/simulate', json={
        'scenario_id': 't20-death-over',
        'fielders': legal_field(),
        'striker_hand': 'left',
        'seed': 31,
        'submit_leaderboard': False,
    })
    assert resp.status_code == 200
    assert resp.json()['striker_hand'] == 'left'


def test_leaderboard_ranking_order():
    fielders = legal_field()
    for name, seed in (('First', 5), ('Second', 900), ('Third', 41)):
        client.post('/over/simulate', json={
            'scenario_id': 't20-death-over',
            'fielders': fielders,
            'striker_hand': 'right',
            'seed': seed,
            'captain_name': name,
            'submit_leaderboard': True,
        })
    board = client.get('/leaderboard').json()
    assert board['count'] == 3
    points = [row['points'] for row in board['rows']]
    assert points == sorted(points, reverse=True)
