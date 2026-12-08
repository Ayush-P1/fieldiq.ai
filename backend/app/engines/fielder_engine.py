"""
Fielder reaction / interception engine.

For every delivery the engine answers a single question per fielder: *could this
fielder realistically get to this ball, and if so, would they stop it?*

The model is deliberately split into two independent halves:

1. OPPORTUNITY (geometry + athleticism, deterministic)
     closest approach distance d  and its time t_c  computed against the whole
     ball path (not just the final position),
     available_time   = t_c - reaction_time
     reachable        = running_speed * max(0, available_time) + diving_reach
     reach_margin     = reachable - required_distance
     P(interception)  = sigmoid(k * reach_margin)  * skill/speed/direction/ground factors

2. EXECUTION (stochastic, seeded)
     a signed probability never guarantees a clean stop: the fielder can dive,
     stop it cleanly, or misfield. Execution uses the same seed so replays are
     identical.
"""

import math
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

from .geometry import PX_PER_M, BALL_HEIGHT_PX, clamp, dist, sigmoid

# Sensitivity of the logistic interception curve, per pixel of reach margin.
K_SENSITIVITY = 0.14

# A fielder further than this from the ball path cannot influence the outcome.
MAX_AFFECT_RADIUS_PX = 95.0

# The ball cannot be fielded at the instant it leaves the bat — not even by the
# keeper standing up to the stumps. Any trajectory point closer than this to the
# release point is ignored when looking for the interception point.
MIN_TRAVEL_PX = 20.0


@dataclass
class FielderAttributes:
    """Per-fielder athletic profile (configurable prototype assumptions)."""
    reaction_time: float = 0.28     # seconds before the fielder moves
    speed_mps: float = 7.6          # flat-out running speed
    diving_reach_m: float = 2.1     # extra reach of a full-length dive
    skill: float = 0.75             # 0-1 clean-hands / ground fielding

    @property
    def speed_px(self) -> float:
        return self.speed_mps * PX_PER_M

    @property
    def diving_reach_px(self) -> float:
        return self.diving_reach_m * PX_PER_M


@dataclass
class InterceptionAttempt:
    fielder_id: str
    fielder_name: str
    position_name: str
    start: Tuple[float, float]
    required_distance: float        # closest approach to the ball path
    closest_time: float             # time of closest approach
    available_time: float           # closest_time - reaction_time
    reachable_distance: float
    reach_margin: float
    probability: float
    on_feet_reach: float
    needs_dive: bool
    point: Tuple[float, float]
    ball_speed_px: float
    direction_factor: float
    skill_factor: float
    speed_factor: float
    ground_factor: float

    def to_dict(self) -> dict:
        return {
            'fielder_id': self.fielder_id,
            'fielder_name': self.fielder_name,
            'position_name': self.position_name,
            'start': {'x': round(self.start[0], 2), 'y': round(self.start[1], 2)},
            'required_distance': round(self.required_distance, 2),
            'closest_time': round(self.closest_time, 3),
            'available_time': round(self.available_time, 3),
            'reachable_distance': round(self.reachable_distance, 2),
            'reach_margin': round(self.reach_margin, 2),
            'probability': round(self.probability, 4),
            'needs_dive': bool(self.needs_dive),
            'point': {'x': round(self.point[0], 2), 'y': round(self.point[1], 2)},
            'ball_speed_px': round(self.ball_speed_px, 2),
            'factors': {
                'skill': round(self.skill_factor, 3),
                'ball_speed': round(self.speed_factor, 3),
                'direction': round(self.direction_factor, 3),
                'ground': round(self.ground_factor, 3),
            },
            'on_feet_reach': round(self.on_feet_reach, 2),
        }


def _closest_approach(
    fielder_xy: Tuple[float, float],
    trajectory,
) -> Tuple[float, float, Tuple[float, float], float]:
    """Minimum fielder-to-ball distance over the whole path.

    Ball height is folded in: a ball 20 m in the air is not fieldable even if
    its ground projection passes over the fielder.
    """
    best_dist = float('inf')
    best_time = 0.0
    best_point = None
    best_speed = trajectory.speed_mps * PX_PER_M

    points = trajectory.points
    if not points:
        return 999.0, 0.0, (0.0, 0.0), best_speed
    origin = points[0]

    for i, p in enumerate(points):
        # Ignore the release itself: nobody fields the ball at the bat.
        if dist(origin['x'], origin['y'], p['x'], p['y']) < MIN_TRAVEL_PX:
            continue
        horizontal = dist(fielder_xy[0], fielder_xy[1], p['x'], p['y'])
        height = p.get('h', 0.0)
        overhead = height * BALL_HEIGHT_PX
        # A ball above ~2.5 m cannot be fielded even if its ground projection
        # passes straight over the fielder (this is what lets sixes clear the field).
        if height > 0.30:
            overhead += 45.0
        effective = math.sqrt(horizontal ** 2 + overhead ** 2)
        if effective < best_dist:
            best_dist = effective
            best_time = p['t']
            best_point = p
            if i + 1 < len(points):
                nxt = points[i + 1]
                dt = max(1e-3, nxt['t'] - p['t'])
                step = dist(p['x'], p['y'], nxt['x'], nxt['y'])
                best_speed = step / dt

    if best_point is None:  # the ball never travelled far enough to be fielded
        best_point = points[-1]
        best_dist = dist(fielder_xy[0], fielder_xy[1], best_point['x'], best_point['y'])
        best_time = best_point['t']

    return best_dist, best_time, (best_point['x'], best_point['y']), best_speed


def assess_interception(
    fielder_id: str,
    fielder_name: str,
    position_name: str,
    fielder_xy: Tuple[float, float],
    attributes: FielderAttributes,
    trajectory,
    outfield_speed: float = 1.0,
) -> Optional[InterceptionAttempt]:
    """Compute the interception opportunity for a single fielder."""
    if not trajectory.points:
        return None

    required, closest_time, point, ball_speed = _closest_approach(fielder_xy, trajectory)
    if required > MAX_AFFECT_RADIUS_PX:
        return None

    available_time = closest_time - attributes.reaction_time
    run_distance = attributes.speed_px * max(0.0, available_time)
    reachable = run_distance + attributes.diving_reach_px
    margin = reachable - required

    base = sigmoid(K_SENSITIVITY * margin)

    skill_factor = 0.62 + 0.62 * clamp(attributes.skill, 0.0, 1.0)
    speed_factor = 1.0 - 0.30 * clamp((ball_speed - PX_PER_M * 14.0) / (PX_PER_M * 26.0), 0.0, 1.0)

    # Running across the line of the ball is harder than running along it.
    angle = math.degrees(
        math.atan2(point[1] - fielder_xy[1], point[0] - fielder_xy[0])
    )
    ball_angle = math.degrees(
        math.atan2(-math.cos(math.radians(trajectory.angle_deg)),
                   math.sin(math.radians(trajectory.angle_deg)))
    )
    delta = abs(((angle - ball_angle + 180) % 360) - 180)
    alignment = math.cos(math.radians(min(delta, 90)))
    direction_factor = 0.90 + 0.10 * alignment

    ground_factor = clamp(1.0 - 0.06 * (outfield_speed - 1.0), 0.9, 1.06)

    needs_dive = required > run_distance
    dive_factor = 1.0 if not needs_dive else 0.88 + 0.16 * clamp(attributes.diving_reach_m / 3.0, 0, 1)

    probability = base * skill_factor * speed_factor * direction_factor * ground_factor * dive_factor
    probability = clamp(probability, 0.01, 0.98)

    return InterceptionAttempt(
        fielder_id=fielder_id,
        fielder_name=fielder_name,
        position_name=position_name,
        start=fielder_xy,
        required_distance=required,
        closest_time=closest_time,
        available_time=available_time,
        reachable_distance=reachable,
        reach_margin=margin,
        probability=probability,
        on_feet_reach=run_distance,
        needs_dive=needs_dive,
        point=point,
        ball_speed_px=ball_speed,
        direction_factor=direction_factor,
        skill_factor=skill_factor,
        speed_factor=speed_factor,
        ground_factor=ground_factor,
    )


def resolve_execution(attempt: InterceptionAttempt, attributes: FielderAttributes, rng) -> Dict:
    """Stochastic fielding execution, independent of placement quality."""
    roll = rng.random()

    if roll > attempt.probability:
        return {
            'outcome': 'passed',
            'label': 'Ball beats the fielder',
            'fielder_id': attempt.fielder_id,
            'fielder_name': attempt.fielder_name,
            'fielding_execution_quality': 0.0,
        }

    misfield_probability = clamp(
        0.05
        + (1.0 - clamp(attributes.skill, 0.0, 1.0)) * 0.30
        + max(0.0, 6.0 - attempt.reach_margin) / 45.0
        + (0.09 if attempt.needs_dive else 0.0),
        0.02,
        0.60,
    )

    if rng.random() < misfield_probability:
        return {
            'outcome': 'misfield',
            'label': 'Reached it but could not hold on — misfield',
            'fielder_id': attempt.fielder_id,
            'fielder_name': attempt.fielder_name,
            'fielding_execution_quality': clamp(0.45 - misfield_probability * 0.3, 0.1, 0.5),
        }

    if attempt.needs_dive:
        return {
            'outcome': 'diving_stop',
            'label': 'Full-length dive — ball stopped',
            'fielder_id': attempt.fielder_id,
            'fielder_name': attempt.fielder_name,
            'fielding_execution_quality': 0.92,
        }

    return {
        'outcome': 'clean_stop',
        'label': 'Clean stop',
        'fielder_id': attempt.fielder_id,
        'fielder_name': attempt.fielder_name,
        'fielding_execution_quality': 1.0,
    }


def best_attempt(attempts: List[InterceptionAttempt]) -> Optional[InterceptionAttempt]:
    """The single fielder allowed to claim the ball.

    Picking one primary interceptor is what prevents the same prevented runs
    being credited to several nearby fielders.
    """
    if not attempts:
        return None
    return max(attempts, key=lambda a: (a.probability, -a.required_distance))
