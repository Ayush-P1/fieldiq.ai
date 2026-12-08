from app.engines.fielder_engine import (
    FielderAttributes,
    assess_interception,
    best_attempt,
    resolve_execution,
)
from app.engines.geometry import BATTER_POS
from app.engines.trajectory_engine import simulate_trajectory


class FakeRng:
    """Deterministic stand-in for random.Random."""

    def __init__(self, values):
        self.values = list(values)

    def random(self):
        if not self.values:
            return 0.5
        return self.values.pop(0)


def straight_ball(speed_mps=24.0, loft=0.0, angle=0.0):
    return simulate_trajectory(BATTER_POS, angle, speed_mps, loft)


def test_close_fielder_has_high_interception_probability():
    trajectory = straight_ball()
    # Stand directly on the line of the ball, inside the ring.
    attempt = assess_interception(
        'f1', 'Tester', 'Mid-Off', (250, 170), FielderAttributes(), trajectory
    )
    assert attempt is not None
    assert attempt.required_distance < 3.0
    assert attempt.probability > 0.85
    assert attempt.reach_margin > 0


def test_far_fielder_cannot_intercept():
    trajectory = straight_ball()
    attempt = assess_interception(
        'f9', 'Tester', 'Fine Leg', (60, 400), FielderAttributes(), trajectory
    )
    assert attempt is None or attempt.probability < 0.05


def test_reaction_time_limits_interception():
    trajectory = straight_ball(speed_mps=34.0)
    quick = assess_interception(
        'f1', 'Quick', 'Point', (250, 150),
        FielderAttributes(reaction_time=0.24, speed_mps=8.0), trajectory,
    )
    slow = assess_interception(
        'f2', 'Slow', 'Point', (250, 150),
        FielderAttributes(reaction_time=1.4, speed_mps=8.0), trajectory,
    )
    assert quick is not None and slow is not None
    assert slow.available_time < quick.available_time
    assert slow.reachable_distance < quick.reachable_distance
    assert slow.probability < quick.probability


def test_faster_fielder_reaches_more_ground():
    trajectory = straight_ball(speed_mps=30.0)
    fast = assess_interception(
        'f1', 'Fast', 'Cover', (292, 160),
        FielderAttributes(speed_mps=9.0), trajectory,
    )
    slow = assess_interception(
        'f2', 'Slow', 'Cover', (292, 160),
        FielderAttributes(speed_mps=5.0), trajectory,
    )
    assert fast.reachable_distance > slow.reachable_distance
    assert fast.probability > slow.probability


def test_diving_reach_extends_the_envelope():
    trajectory = straight_ball(speed_mps=26.0)
    position = (290, 160)   # ~40px off the line: needs the dive
    long_dive = assess_interception(
        'f1', 'Diver', 'Mid-Off', position,
        FielderAttributes(diving_reach_m=3.0), trajectory,
    )
    short_dive = assess_interception(
        'f2', 'Short', 'Mid-Off', position,
        FielderAttributes(diving_reach_m=0.6), trajectory,
    )
    assert long_dive.reachable_distance > short_dive.reachable_distance
    assert long_dive.reach_margin > short_dive.reach_margin
    assert long_dive.probability > short_dive.probability


def test_sigmoid_probability_is_monotonic_in_margin():
    trajectory = straight_ball(speed_mps=20.0)
    near = assess_interception('a', 'A', 'Mid-Off', (262, 160), FielderAttributes(), trajectory)
    far = assess_interception('b', 'B', 'Mid-Off', (340, 160), FielderAttributes(), trajectory)
    assert near.reach_margin > far.reach_margin
    assert near.probability > far.probability


def test_misfield_outcome_is_reachable_with_poor_skill():
    trajectory = straight_ball()
    attempt = assess_interception(
        'f1', 'Butterfingers', 'Mid-Off', (250, 170),
        FielderAttributes(skill=0.2), trajectory,
    )
    execution = resolve_execution(attempt, FielderAttributes(skill=0.2), FakeRng([0.0, 0.0]))
    assert execution['outcome'] == 'misfield'


def test_clean_stop_with_good_skill():
    trajectory = straight_ball()
    attempt = assess_interception(
        'f1', 'Safe', 'Mid-Off', (250, 170),
        FielderAttributes(skill=0.95), trajectory,
    )
    execution = resolve_execution(attempt, FielderAttributes(skill=0.95), FakeRng([0.0, 0.99]))
    assert execution['outcome'] in ('clean_stop', 'diving_stop')


def test_failed_roll_passes_the_fielder():
    trajectory = straight_ball()
    attempt = assess_interception(
        'f1', 'Tester', 'Mid-Off', (250, 170), FielderAttributes(), trajectory
    )
    execution = resolve_execution(attempt, FielderAttributes(), FakeRng([0.999]))
    assert execution['outcome'] == 'passed'


def test_only_one_primary_interceptor():
    trajectory = straight_ball()
    a = assess_interception('f1', 'A', 'Mid-Off', (250, 165), FielderAttributes(), trajectory)
    b = assess_interception('f2', 'B', 'Mid-Off', (252, 180), FielderAttributes(), trajectory)
    assert best_attempt([a, b]) is not None
    assert best_attempt([a, b]).fielder_id in ('f1', 'f2')
