from fastapi.testclient import TestClient

from app.engines.over_scenario import DEFAULT_FIELD
from app.main import app


client = TestClient(app)


def _default_fielders():
    return [{'id': f['id'], 'x': f['x'], 'y': f['y']} for f in DEFAULT_FIELD]


def test_analyse_returns_suggested_moves():
    resp = client.post(
        '/over/analyse',
        json={
            'scenario_id': 't20-death-over',
            'fielders': _default_fielders(),
            'striker_hand': 'right',
            'seed': 2026,
            'submit_leaderboard': False,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body['headline']
    assert isinstance(body['suggested_moves'], list)
    assert len(body['suggested_moves']) >= 1
    mv = body['suggested_moves'][0]
    assert mv['fielder_id'] in {f['id'] for f in DEFAULT_FIELD}
    assert mv['target_zone']


def test_live_feed_score_and_stream():
    feed_resp = client.get('/over/live/feed')
    assert feed_resp.status_code == 200
    assert feed_resp.json()['balls'] == 6

    score_resp = client.post(
        '/over/live/score',
        json={
            'scenario_id': 't20-death-over',
            'fielders': _default_fielders(),
            'striker_hand': 'right',
            'seed': 2026,
            'submit_leaderboard': False,
        },
    )
    assert score_resp.status_code == 200
    score_body = score_resp.json()
    assert len(score_body['over']['deliveries']) == 6
    assert 0 <= score_body['evaluation']['captain_score'] <= 100

    with client.stream(
        'POST',
        '/over/live/stream',
        json={
            'scenario_id': 't20-death-over',
            'fielders': _default_fielders(),
            'striker_hand': 'right',
            'seed': 2026,
            'submit_leaderboard': False,
            'delay_ms': 0,
        },
    ) as stream_resp:
        assert stream_resp.status_code == 200
        raw = ''.join(stream_resp.iter_text())
    assert raw.count('event: ball') == 6
    assert raw.count('event: summary') == 1


def test_over_chat_tool_calling_what_if_and_legality():
    what_if = client.post(
        '/over/chat',
        json={
            'scenario_id': 't20-death-over',
            'fielders': _default_fielders(),
            'striker_hand': 'right',
            'seed': 2026,
            'message': 'What if I move f5 to Deep Square Leg?',
            'conversation_history': [],
        },
    )
    assert what_if.status_code == 200
    body = what_if.json()
    assert 'simulate_what_if_move' in body['tools_used']
    assert len(body['suggested_moves']) == 1
    assert body['suggested_moves'][0]['target_zone'] == 'Deep Square Leg'

    legality = client.post(
        '/over/chat',
        json={
            'scenario_id': 't20-death-over',
            'fielders': _default_fielders(),
            'striker_hand': 'right',
            'seed': 2026,
            'message': 'Is my current field legal?',
            'conversation_history': [],
        },
    )
    assert legality.status_code == 200
    assert 'check_field_legality' in legality.json()['tools_used']


def test_multi_scenario_powerplay_and_spin_choke():
    resp = client.get('/over/scenarios')
    assert resp.status_code == 200
    ids = {s['id'] for s in resp.json()}
    assert {'t20-death-over', 't20-powerplay', 't20-spin-choke'} <= ids

    # Default death-over field has 5 outside circle -> illegal in Powerplay (max 2)
    pp_val = client.post(
        '/over/validate-field',
        json={
            'scenario_id': 't20-powerplay',
            'fielders': _default_fielders(),
            'striker_hand': 'right',
        },
    )
    assert pp_val.status_code == 200
    assert pp_val.json()['legal'] is False
    assert pp_val.json()['outside_limit'] == 2


def test_webhook_ingest_and_metrics_and_grounding():
    from app.ai.over_analysis import verify_debrief_grounding
    from app.engines.over_scenario import T20_OVER

    ingest_resp = client.post(
        '/over/live/ingest',
        json={
            'scenario_id': 't20-death-over',
            'fielders': _default_fielders(),
            'striker_hand': 'right',
            'seed': 2026,
            'submit_leaderboard': False,
            'events': [
                {'bowler_delivery': 'Yorker', 'shot_zone': 'Deep Cover', 'shot_type': 'drive', 'runs_scored': 1},
                {'bowler_delivery': 'Bouncer', 'shot_zone': 'Deep Square Leg', 'shot_type': 'pull', 'runs_scored': 4},
            ],
        },
    )
    assert ingest_resp.status_code == 200
    assert len(ingest_resp.json()['over']['deliveries']) == 2

    metrics_resp = client.get('/metrics')
    assert metrics_resp.status_code == 200
    m = metrics_resp.json()
    assert m['simulations_total'] >= 1
    assert m['live_ingests_total'] >= 1

    assert verify_debrief_grounding(
        {'headline': 'Captain score 72/100.', 'suggested_moves': [{'fielder_id': 'f1'}]},
        {},
        {'captain_score': 72},
        T20_OVER,
    ) is True
    assert verify_debrief_grounding(
        {'headline': 'Captain score 99/100.', 'suggested_moves': []},
        {},
        {'captain_score': 72},
        T20_OVER,
    ) is False
