from app.engines.geometry import CX, mirror_point, position_name
from app.engines.over_scenario import T20_OVER
from app.engines.simulation_engine import effective_zones, simulate_over
from app.engines.evaluation_engine import FielderPos


def field():
    return [FielderPos(id=p['id'], x=p['x'], y=p['y']) for p in T20_OVER.default_field]


def test_mirror_formula():
    x, y = mirror_point(97.0, 121.0)
    assert x == 2 * CX - 97.0
    assert y == 121.0


def test_right_handed_zones_are_unmirrored():
    zones = effective_zones(T20_OVER, 'right')
    assert zones[0].x == T20_OVER.shot_zones[0].x
    assert zones[1].y == T20_OVER.shot_zones[1].y


def test_left_handed_zones_are_mirrored():
    right = effective_zones(T20_OVER, 'right')
    left = effective_zones(T20_OVER, 'left')
    for r, l in zip(right, left):
        assert l.x == 2 * CX - r.x
        assert l.y == r.y
        # leg/off label belongs to the batter's perspective and does not flip
        assert l.is_leg_side == r.is_leg_side


def test_switch_hitter_does_not_move_fielders():
    """Changing hands mid-over must only change interpretation."""
    fielders = field()
    before = [(f.id, f.x, f.y) for f in fielders]
    simulate_over(fielders, T20_OVER, striker_hand='left', seed=11)
    after = [(f.id, f.x, f.y) for f in fielders]
    assert before == after


def test_shot_directions_mirror_with_handedness():
    right = simulate_over(field(), T20_OVER, striker_hand='right', seed=7)
    left = simulate_over(field(), T20_OVER, striker_hand='left', seed=7)
    # The random stream only stays aligned until the first execution roll,
    # so the mirrored invariant is checked on the opening delivery.
    r = right['over']['deliveries'][0]['shot']['direction_deg']
    l = left['over']['deliveries'][0]['shot']['direction_deg']
    assert abs(r + l) < 0.002

    r_path = right['over']['deliveries'][0]['trajectory']['points'][-1]
    l_path = left['over']['deliveries'][0]['trajectory']['points'][-1]
    assert abs((r_path['x'] + l_path['x']) / 2 - CX) < 0.02
    assert abs(r_path['y'] - l_path['y']) < 0.02


def test_position_labels_follow_handedness():
    # Same physical point: off side for a right-hander, leg side for a left-hander.
    assert position_name(400, 250, 'right') in ('Deep Point', 'Point')
    assert position_name(400, 250, 'left') in ('Square Leg', 'Deep Square Leg')
