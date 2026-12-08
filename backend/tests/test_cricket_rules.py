from app.engines.cricket_rules import legality_penalty, validate_field
from app.engines.evaluation_engine import FielderPos
from app.engines.geometry import CX
from app.engines.over_scenario import AI_FIELD, DEFAULT_FIELD


def field(points):
    return [FielderPos(id=p['id'], x=p['x'], y=p['y']) for p in points]


def test_default_field_is_legal():
    validation = validate_field(field(DEFAULT_FIELD), 'right', 'T20', 'non-powerplay')
    assert validation.legal, [v.message for v in validation.violations]
    assert validation.outside_circle == 5
    assert validation.leg_side_count == 5
    assert validation.behind_square_leg_count == 1
    assert legality_penalty(validation) == 0


def test_ai_field_is_legal():
    validation = validate_field(field(AI_FIELD), 'right', 'T20', 'non-powerplay')
    assert validation.legal, [v.message for v in validation.violations]


def test_six_outside_circle_is_illegal():
    fielders = field(DEFAULT_FIELD)
    fielders[5] = FielderPos('f6', 30, 250)   # was inside the circle
    validation = validate_field(fielders, 'right', 'T20', 'non-powerplay')
    assert not validation.legal
    codes = {v.code for v in validation.violations}
    assert 'outside_circle' in codes
    assert legality_penalty(validation) > 0


def test_powerplay_limit_is_two_outside():
    validation = validate_field(field(DEFAULT_FIELD), 'right', 'T20', 'powerplay')
    assert not validation.legal
    assert any(v.code == 'outside_circle' and v.limit == 2 for v in validation.violations)


def test_six_fielders_on_leg_side_is_illegal():
    fielders = field(DEFAULT_FIELD)
    # f4 (third man) is the off-side fielder -> move him to the leg side, outside the circle
    fielders[3] = FielderPos('f4', 60, 150)
    validation = validate_field(fielders, 'right', 'T20', 'non-powerplay')
    assert not validation.legal
    assert any(v.code == 'leg_side' for v in validation.violations)


def test_three_behind_square_on_leg_side_is_illegal():
    fielders = field(DEFAULT_FIELD)
    fielders[5] = FielderPos('f6', 80, 300)   # behind square, leg side
    fielders[6] = FielderPos('f7', 90, 320)   # behind square, leg side
    validation = validate_field(fielders, 'right', 'T20', 'non-powerplay')
    assert not validation.legal
    assert validation.behind_square_leg_count == 3
    assert any(v.code == 'behind_square_leg' for v in validation.violations)


def test_wrong_fielder_count_is_illegal():
    validation = validate_field(field(DEFAULT_FIELD[:8]), 'right', 'T20', 'non-powerplay')
    assert not validation.legal
    assert any(v.code == 'fielder_count' for v in validation.violations)


def test_fielder_beyond_boundary_is_illegal():
    fielders = field(DEFAULT_FIELD)
    fielders[0] = FielderPos('f1', 250, 10)
    validation = validate_field(fielders, 'right', 'T20', 'non-powerplay')
    assert any(v.code == 'outside_boundary' for v in validation.violations)


def test_handedness_changes_leg_side_count():
    right = validate_field(field(DEFAULT_FIELD), 'right', 'T20', 'non-powerplay')
    left = validate_field(field(DEFAULT_FIELD), 'left', 'T20', 'non-powerplay')
    # The same physical field is a different leg/off split for a left-hander.
    assert right.leg_side_count != left.leg_side_count


def test_mirrored_field_preserves_rules_for_left_hander():
    mirrored = [
        {'id': p['id'], 'x': 2 * CX - p['x'], 'y': p['y']}
        for p in DEFAULT_FIELD
    ]
    mirrored_validation = validate_field(field(mirrored), 'left', 'T20', 'non-powerplay')
    original = validate_field(field(DEFAULT_FIELD), 'right', 'T20', 'non-powerplay')
    assert mirrored_validation.leg_side_count == original.leg_side_count
    assert mirrored_validation.behind_square_leg_count == original.behind_square_leg_count
    assert mirrored_validation.outside_circle == original.outside_circle
    assert mirrored_validation.legal
