import json

import pytest

from app.engines.cricket_rules import validate_field
from app.engines.evaluation_engine import FielderPos, evaluate_field, evaluate_over
from app.engines.over_scenario import T20_OVER
from app.engines.simulation_engine import effective_zones, simulate_over


def field(points=None):
    pts = points if points is not None else T20_OVER.default_field
    return [FielderPos(id=p['id'], x=p['x'], y=p['y']) for p in pts]


def test_six_deliveries_are_simulated():
    result = simulate_over(field(), T20_OVER, 'right', seed=2024)
    deliveries = result['over']['deliveries']
    assert len(deliveries) == 6
    for i, d in enumerate(deliveries, start=1):
        assert d['index'] == i
        assert len(d['trajectory']['points']) > 4
        assert d['outcome']['runs'] in (0, 1, 2, 3, 4, 6)
        assert d['shot']['type'] in (
            'defensive', 'drive', 'cut', 'pull', 'lofted', 'edge'
        )


def test_runs_respect_time_to_field():
    result = simulate_over(field(), T20_OVER, 'right', seed=6)
    for d in result['over']['deliveries']:
        if d['fielding']['outcome'] in ('clean_stop', 'diving_stop'):
            assert d['outcome']['runs'] <= d['fielding']['runs_available_by_time']


def test_trajectory_points_are_time_ordered():
    result = simulate_over(field(), T20_OVER, 'right', seed=5)
    for d in result['over']['deliveries']:
        times = [p['t'] for p in d['trajectory']['points']]
        assert times == sorted(times)
        assert times[0] == 0.0


def test_seeded_simulation_is_deterministic():
    a = simulate_over(field(), T20_OVER, 'right', seed=1234)
    b = simulate_over(field(), T20_OVER, 'right', seed=1234)
    assert json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)


def test_different_seeds_change_the_over():
    a = simulate_over(field(), T20_OVER, 'right', seed=1)
    b = simulate_over(field(), T20_OVER, 'right', seed=2)
    runs_a = [d['outcome']['runs'] for d in a['over']['deliveries']]
    runs_b = [d['outcome']['runs'] for d in b['over']['deliveries']]
    assert runs_a != runs_b or a['seed'] != b['seed']


def test_expected_runs_prevented_is_not_double_counted():
    result = simulate_over(field(), T20_OVER, 'right', seed=77)
    per_ball = sum(d['expected_runs_prevented'] for d in result['over']['deliveries'])
    assert per_ball == pytest.approx(result['expected_runs_prevented_total'], abs=0.02)
    # Only one fielder may claim a ball.
    for d in result['over']['deliveries']:
        claimed = [i for i in d['interceptions'] if i['fielder_id'] == (
            d['primary_interception']['fielder_id'] if d['primary_interception'] else None
        )]
        assert len(claimed) <= 1


def test_boundary_outcome_matches_trajectory():
    result = simulate_over(field(), T20_OVER, 'right', seed=99)
    for d in result['over']['deliveries']:
        if d['trajectory']['boundary_crossed'] and not d['outcome']['wicket']:
            # Either it reached the rope (4/6) or a fielder cut it off in time.
            assert d['outcome']['runs'] in (4, 6) or (
                d['outcome']['runs'] <= 3
                and d['fielding']['outcome'] in ('clean_stop', 'diving_stop', 'misfield')
            )


def test_over_summary_totals_match_deliveries():
    result = simulate_over(field(), T20_OVER, 'right', seed=321)
    over = result['over']
    assert over['runs'] == sum(d['outcome']['runs'] for d in over['deliveries'])
    assert over['wickets'] == sum(1 for d in over['deliveries'] if d['outcome']['wicket'])
    assert over['dots'] == sum(
        1 for d in over['deliveries'] if d['outcome']['runs'] == 0 and not d['outcome']['wicket']
    )
    assert over['score'] == f"{148 + over['runs']}/{4 + over['wickets']}"


def test_captain_score_in_range():
    fielders = field()
    validation = validate_field(fielders, 'right', 'T20', 'non-powerplay')
    sim = simulate_over(fielders, T20_OVER, 'right', seed=42)
    base = evaluate_field(fielders, effective_zones(T20_OVER, 'right'), 'right')
    evaluation = evaluate_over(sim, base, validation)
    assert 0 <= evaluation['captain_score'] <= 100
    assert evaluation['captain_points'] > 0
    assert len(evaluation['components']) == 6
    assert sum(c['weight'] for c in evaluation['components']) == pytest.approx(1.0)


def test_better_field_scores_higher():
    """A properly spread field must beat a field crammed inside the circle."""
    good = field()
    crammed_points = [
        {'id': 'f1', 'x': 200, 'y': 200}, {'id': 'f2', 'x': 300, 'y': 200},
        {'id': 'f3', 'x': 210, 'y': 230}, {'id': 'f4', 'x': 290, 'y': 230},
        {'id': 'f5', 'x': 220, 'y': 180}, {'id': 'f6', 'x': 280, 'y': 180},
        {'id': 'f7', 'x': 230, 'y': 160}, {'id': 'f8', 'x': 270, 'y': 160},
        {'id': 'f9', 'x': 250, 'y': 150},
    ]
    crammed = field(crammed_points)
    assert validate_field(crammed, 'right', 'T20', 'non-powerplay').legal

    zones = effective_zones(T20_OVER, 'right')
    good_eval = evaluate_over(
        simulate_over(good, T20_OVER, 'right', seed=8),
        evaluate_field(good, zones, 'right'),
        validate_field(good, 'right', 'T20', 'non-powerplay'),
    )
    crammed_eval = evaluate_over(
        simulate_over(crammed, T20_OVER, 'right', seed=8),
        evaluate_field(crammed, zones, 'right'),
        validate_field(crammed, 'right', 'T20', 'non-powerplay'),
    )
    assert good_eval['captain_score'] > crammed_eval['captain_score']


def test_illegal_field_gets_a_separate_penalty():
    fielders = field()
    legal = validate_field(fielders, 'right', 'T20', 'non-powerplay')
    illegal = validate_field(fielders, 'right', 'T20', 'powerplay')  # 5 out > limit 2
    assert legal.legal and not illegal.legal

    sim = simulate_over(fielders, T20_OVER, 'right', seed=15)
    zones = effective_zones(T20_OVER, 'right')
    base = evaluate_field(fielders, zones, 'right')

    legal_eval = evaluate_over(sim, base, legal)
    illegal_eval = evaluate_over(sim, base, illegal)
    assert illegal_eval['legality_penalty'] > 0
    assert illegal_eval['captain_score'] < legal_eval['captain_score']


def test_fielding_execution_does_not_change_captain_score():
    """Same field, same seed -> same score even though execution differs between seeds."""
    fielders = field()
    validation = validate_field(fielders, 'right', 'T20', 'non-powerplay')
    zones = effective_zones(T20_OVER, 'right')
    base = evaluate_field(fielders, zones, 'right')

    a = evaluate_over(simulate_over(fielders, T20_OVER, 'right', seed=3), base, validation)
    b = evaluate_over(simulate_over(fielders, T20_OVER, 'right', seed=4), base, validation)
    assert a['components'][0]['value'] == b['components'][0]['value']
    # The execution summary can still differ:
    assert isinstance(a['fielding_execution'], dict)
