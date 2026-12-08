"""Demo-safety hardening: admin token, request limits, field validation, rate limiting."""
import pytest
from fastapi.testclient import TestClient

from app import ratelimit
from app.main import app
from app.engines import leaderboard_engine

client = TestClient(app)


@pytest.fixture(autouse=True)
def _isolate(tmp_path, monkeypatch):
    monkeypatch.setattr(leaderboard_engine, '_PATH', str(tmp_path / 'leaderboard.json'))
    monkeypatch.setattr(leaderboard_engine, '_DATA_DIR', str(tmp_path))
    ratelimit.reset()
    yield
    ratelimit.reset()


def _default_field():
    data = client.get('/over/scenario', params={'scenario_id': 't20-death-over'}).json()
    return [{'id': f['id'], 'x': f['x'], 'y': f['y']} for f in data['default_field']]


def test_reset_disabled_without_admin_token(monkeypatch):
    monkeypatch.delenv('ADMIN_TOKEN', raising=False)
    assert client.post('/leaderboard/reset').status_code == 403


def test_reset_requires_matching_token(monkeypatch):
    monkeypatch.setenv('ADMIN_TOKEN', 's3cret')
    assert client.post('/leaderboard/reset').status_code == 401
    assert client.post('/leaderboard/reset', headers={'X-Admin-Token': 'nope'}).status_code == 401
    assert client.post('/leaderboard/reset', headers={'X-Admin-Token': 's3cret'}).status_code == 200


def test_duplicate_fielder_ids_rejected():
    field = _default_field()
    field[1]['id'] = field[0]['id']
    r = client.post('/over/validate-field', json={'fielders': field})
    assert r.status_code == 422


def test_unknown_fielder_id_rejected():
    field = _default_field()
    field[0]['id'] = 'ghost'
    r = client.post('/over/simulate', json={'fielders': field, 'submit_leaderboard': False})
    assert r.status_code == 422


def test_too_many_fielders_and_bad_numbers_rejected():
    field = _default_field()
    assert client.post('/over/validate-field', json={'fielders': field * 2}).status_code == 422
    field[0]['x'] = 1e9
    assert client.post('/over/validate-field', json={'fielders': field}).status_code == 422
    raw = '{"fielders":[{"id":"f1","x":NaN,"y":10}]}'
    r = client.post('/over/validate-field', content=raw, headers={'Content-Type': 'application/json'})
    assert r.status_code == 422


def test_webhook_event_and_chat_limits():
    field = _default_field()
    too_many = [{'zone': 'x'}] * 13
    assert client.post('/over/live/ingest', json={'fielders': field, 'events': too_many}).status_code == 422
    r = client.post('/over/chat', json={'fielders': field, 'message': 'x' * 1001})
    assert r.status_code == 422


def test_gemini_endpoints_are_rate_limited(monkeypatch):
    monkeypatch.setenv('RATE_LIMIT_PER_MIN', '2')
    monkeypatch.delenv('GEMINI_API_KEY', raising=False)
    field = _default_field()
    body = {'fielders': field, 'message': 'hello'}
    codes = [client.post('/over/chat', json=body).status_code for _ in range(3)]
    assert codes[:2] == [200, 200]
    assert codes[2] == 429
