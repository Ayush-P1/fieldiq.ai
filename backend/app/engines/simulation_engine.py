"""
Over simulation engine.

Ties the pieces together for a single over:

    delivery plan -> shot + ball trajectory -> fielder interception assessment
    -> fielding execution -> runs / wicket -> placement quality -> over totals

Determinism: everything stochastic is driven by one `random.Random(seed)`, so
the same seed + same field always reproduces the same over.
"""

import math
import random
from typing import Dict, List, Optional

from .geometry import (
    BATTER_POS,
    KEEPER_POS,
    angle_of,
    clamp,
    dist,
    is_outside_circle,
    mirror_point,
    position_name,
)
from .fielder_engine import (
    MAX_AFFECT_RADIUS_PX,
    InterceptionAttempt,
    assess_interception,
    best_attempt,
    resolve_execution,
)
from .over_scenario import (
    T20_OVER,
    OverScenario,
    SHOT_PROFILES,
    profile_attributes,
)
from .scenario_engine import ShotZone
from .trajectory_engine import simulate_trajectory

MAX_PROBABILITY = 0.98


# ── Handedness ────────────────────────────────────────────────────────────
def effective_zones(scenario: OverScenario, striker_hand: str) -> List[ShotZone]:
    """Mirror the batter's shot-zone distribution for a left-handed striker.

    x_new = 2 * x_center - x_old, y_new = y_old. Only the interpretation moves;
    physical fielder coordinates are untouched.
    """
    if striker_hand != 'left':
        return list(scenario.shot_zones)
    mirrored = []
    for z in scenario.shot_zones:
        x, y = mirror_point(z.x, z.y)
        # is_leg_side stays True/False for the batter-relative side of the ground
        mirrored.append(ShotZone(z.name, x, y, z.probability, z.is_boundary, z.is_leg_side))
    return mirrored


# ── Shot resolution ───────────────────────────────────────────────────────
def _weighted_choice(weights: Dict[int, float], rng: random.Random) -> int:
    total = sum(weights.values())
    roll = rng.random() * total
    upto = 0.0
    for value, weight in weights.items():
        upto += weight
        if roll <= upto:
            return value
    return max(weights)


def _runs_from_stopping_point(trajectory) -> int:
    """Runs when the ball stays inside the ground, from how far it travelled."""
    travelled = dist(
        BATTER_POS[0], BATTER_POS[1],
        trajectory.landing[0], trajectory.landing[1],
    )
    if travelled < 50:
        return 0
    if travelled < 105:
        return 1
    if travelled < 150:
        return 2
    return 3


def _build_shot(plan: dict, zone: ShotZone, rng: random.Random, mirrored: bool = False):
    profile = SHOT_PROFILES[plan['shot_type']]
    base_angle = angle_of(zone.x, zone.y)
    # Mirror the aiming jitter too, so a left-hander's over is the exact
    # mirror image of the right-hander's for the same seed.
    jitter = rng.uniform(-6.5, 6.5) * (-1 if mirrored else 1)
    angle = base_angle + jitter
    speed = profile['speed_mps'] * rng.uniform(0.90, 1.07)
    loft = clamp(profile['loft'] + rng.uniform(-0.07, 0.07), 0.0, 1.0)
    trajectory = simulate_trajectory(BATTER_POS, angle, speed, loft)
    return profile, angle, speed, loft, trajectory


# ── Placement quality (captain decision, independent of execution) ─────────
def _placement_quality(
    zone: ShotZone,
    trajectory,
    fielders,
    attempts: List[InterceptionAttempt],
    max_zone_probability: float,
) -> Dict:
    """Score the field's shape for this ball without looking at fielding luck."""
    nearest_required = min((a.required_distance for a in attempts), default=MAX_AFFECT_RADIUS_PX)

    proximity = math.exp(-(nearest_required ** 2) / (2 * 46.0 ** 2))

    nearest_zone = min(dist(f.x, f.y, zone.x, zone.y) for f in fielders) if fielders else 999.0
    region = math.exp(-(nearest_zone ** 2) / (2 * 62.0 ** 2))

    closest_to_zone = min(fielders, key=lambda f: dist(f.x, f.y, zone.x, zone.y)) if fielders else None
    if closest_to_zone is None:
        depth = 0.0
    else:
        fielder_deep = is_outside_circle(closest_to_zone.x, closest_to_zone.y)
        depth = 1.0 if fielder_deep == zone.is_boundary else 0.45

    tendency = zone.probability / max_zone_probability if max_zone_probability else 0.0

    score = 0.50 * proximity + 0.25 * region + 0.10 * depth + 0.15 * tendency

    return {
        'score': round(clamp(score, 0.0, 1.0), 4),
        'proximity': round(proximity, 4),
        'region': round(region, 4),
        'depth': round(depth, 3),
        'tendency': round(tendency, 3),
        'nearest_required_distance': round(nearest_required, 2),
        'nearest_zone_distance': round(nearest_zone, 2),
        'exposed': bool(score < 0.40),
    }


def _narrative(
    plan: dict,
    zone: ShotZone,
    trajectory,
    primary: Optional[InterceptionAttempt],
    execution: Optional[dict],
    outcome: dict,
) -> str:
    parts = [f"{plan['delivery_type']} — {plan['note']}"]
    parts.append(
        f"Ball travels {trajectory.stopped_distance:.0f}px from the pitch centre "
        f"at {trajectory.speed_mps:.0f} m/s."
    )

    if primary is not None:
        verdict = 'comfortable' if primary.reach_margin > 12 else (
            'tight' if primary.reach_margin > 0 else 'beyond reach'
        )
        parts.append(
            f"{primary.fielder_name} ({primary.position_name}) was {primary.required_distance:.0f}px "
            f"off the line with {max(0.0, primary.available_time):.2f}s to react — "
            f"{verdict} ({primary.reach_margin:+.0f}px margin, {primary.probability * 100:.0f}% interception chance)."
        )
        if execution:
            if outcome.get('source') == 'recorded_replay':
                parts.append(f"Modelled fielding estimate: {execution['label']}.")
            else:
                parts.append(execution['label'] + '.')
    else:
        parts.append('No fielder was within range of the ball path.')

    if outcome['wicket']:
        parts.append(f"WICKET — {outcome['wicket_type']}.")
    elif outcome['runs'] >= 4:
        if outcome.get('source') == 'recorded_replay':
            parts.append(f"Recorded replay result: {outcome['runs']} runs.")
        else:
            parts.append(f"{outcome['runs']} runs — the ball reached the rope.")
    elif outcome['runs'] == 0:
        parts.append('Dot ball.')
    else:
        parts.append(f"{outcome['runs']} run{'s' if outcome['runs'] > 1 else ''}.")

    return ' '.join(parts)


# ── Main entry point ──────────────────────────────────────────────────────
def simulate_over(
    fielders,
    scenario: OverScenario = T20_OVER,
    striker_hand: str = 'right',
    seed: Optional[int] = None,
    fielder_names: Optional[Dict[str, str]] = None,
    delivery_plans_override: Optional[List[dict]] = None,
) -> dict:
    """Simulate the configured six-ball over against a locked field."""
    if seed is None:
        seed = random.randrange(1, 10_000_000)
    rng = random.Random(seed)

    zones = effective_zones(scenario, striker_hand)
    zone_by_name = {z.name: z for z in zones}
    max_probability = max(z.probability for z in zones)

    outfield_speed = scenario.pitch.get('outfield_speed', 1.0)

    keeper_attributes = profile_attributes(scenario.keeper_profile)
    attributes_by_id = {
        fid: profile_attributes(profile) for fid, profile in scenario.fielder_profiles.items()
    }

    deliveries: List[dict] = []
    runs_total = 0
    wickets_total = 0
    erp_total = 0.0
    placement_scores: List[float] = []
    exposure_count = 0
    execution_counts = {'clean_stop': 0, 'diving_stop': 0, 'misfield': 0, 'passed': 0, 'none': 0}
    boundary_runs_conceded = 0
    dots = 0
    caught = 0

    plans = delivery_plans_override if delivery_plans_override is not None else scenario.delivery_plans
    for plan in plans:
        zone = zone_by_name[plan['zone']]
        profile, angle, speed, loft, trajectory = _build_shot(
            plan, zone, rng, mirrored=(striker_hand == 'left')
        )

        # ── 1. Who can get to the ball? ───────────────────────────────────
        attempts: List[InterceptionAttempt] = []
        for f in fielders:
            attributes = attributes_by_id.get(f.id)
            if attributes is None:
                continue
            name = (fielder_names or {}).get(f.id) or scenario.fielder_profiles[f.id]['name']
            attempt = assess_interception(
                f.id, name, position_name(f.x, f.y, striker_hand), (f.x, f.y),
                attributes, trajectory, outfield_speed,
            )
            if attempt is not None:
                attempts.append(attempt)

        keeper_attempt = assess_interception(
            'keeper',
            scenario.keeper_profile['name'],
            'Wicketkeeper',
            KEEPER_POS,
            keeper_attributes,
            trajectory,
            outfield_speed,
        )
        # The keeper only counts when the ball has actually gone past the
        # striker (an edge or a deflection behind the stumps) — otherwise the
        # ball leaving the bat is always "near" him and he'd top every list.
        if keeper_attempt is not None and keeper_attempt.point[1] > BATTER_POS[1] + 4.0:
            attempts.append(keeper_attempt)

        primary = best_attempt(attempts)

        # ── 2. Placement quality (no execution involved) ──────────────────
        placement = _placement_quality(zone, trajectory, fielders, attempts, max_probability)
        placement_scores.append(placement['score'])
        if placement['exposed']:
            exposure_count += 1

        # ── 3. Simulate fielding execution ────────────────────────────────
        execution: Optional[dict] = None
        attributes = (
            attributes_by_id.get(primary.fielder_id) if primary else None
        )
        if primary is not None:
            attributes = attributes or keeper_attributes
            execution = resolve_execution(primary, attributes, rng)
        else:
            execution = {
                'outcome': 'none',
                'label': 'Nobody near the ball',
                'fielder_id': None,
                'fielder_name': None,
                'fielding_execution_quality': 0.0,
            }

        # ── 4. Runs and wickets ───────────────────────────────────────────
        recorded_outcome = 'actual_runs' in plan and 'actual_wicket' in plan
        if recorded_outcome:
            raw_runs = max(0, int(plan['actual_runs']))
        elif trajectory.boundary_crossed:
            raw_runs = 6 if trajectory.is_six else 4
        else:
            raw_runs = _runs_from_stopping_point(trajectory)

        wicket = False
        wicket_type: Optional[str] = None
        catch_attempt = False

        wicket_probability = plan['wicket_chance'] * (0.85 + 0.45 * plan['bowler_quality'])
        if recorded_outcome:
            wicket = bool(plan['actual_wicket'])
            wicket_type = str(plan.get('actual_wicket_type') or 'Recorded replay wicket') if wicket else None
            if wicket and 'caught' in wicket_type.lower():
                catch_attempt = True
                caught += 1
        elif rng.random() < wicket_probability:
            if plan['shot_type'] in ('lofted', 'pull') and primary is not None:
                catch_attempt = True
                if rng.random() < min(MAX_PROBABILITY, primary.probability * 1.15):
                    wicket = True
                    wicket_type = f"caught by {primary.fielder_name} at {primary.position_name}"
                    caught += 1
            if not wicket:
                wicket = True
                if plan['shot_type'] == 'edge':
                    wicket_type = 'caught behind'
                    caught += 1
                elif 'yorker' in plan['length']:
                    wicket_type = 'bowled — the yorker sneaks under the bat'
                else:
                    wicket_type = 'beaten and bowled'

        # How long the ball took to be collected decides how many runs the
        # batsmen can complete (they are not teleported back to the crease).
        fielding_time = primary.closest_time if primary is not None else trajectory.duration
        runs_by_time = 0 if fielding_time < 1.6 else 1 + int((fielding_time - 1.6) // 2.0)
        clean_runs = min(raw_runs, runs_by_time)

        runs = raw_runs
        if recorded_outcome:
            # Preserve the recorded replay result; field reach remains a modelled
            # decision-quality signal rather than a rewrite of the historical outcome.
            runs = 0 if wicket else raw_runs
        elif wicket:
            runs = 0
        elif execution['outcome'] in ('clean_stop', 'diving_stop'):
            runs = clean_runs
        elif execution['outcome'] == 'misfield':
            runs = min(raw_runs, runs_by_time + 1)

        # ── 5. Expected runs prevented (single interceptor only) ──────────
        potential_saved = max(0, raw_runs - clean_runs)
        if primary is not None and not wicket:
            erp_total += primary.probability * potential_saved

        execution_counts[execution['outcome']] = execution_counts.get(execution['outcome'], 0) + 1

        runs_total += runs
        if runs >= 4:
            boundary_runs_conceded += runs
        if runs == 0 and not wicket:
            dots += 1
        if wicket:
            wickets_total += 1

        outcome = {
            'runs': runs,
            'wicket': wicket,
            'wicket_type': wicket_type,
            'four': runs == 4,
            'six': runs == 6,
            'dot': (runs == 0 and not wicket),
            'raw_runs': raw_runs,
            'boundary_bound': raw_runs >= 4,
            'label': (
                'WICKET' if wicket
                else 'SIX' if runs == 6
                else 'FOUR' if runs == 4
                else 'Dot ball' if runs == 0
                else f'{runs} run' + ('s' if runs > 1 else '')
            ),
            'source': 'recorded_replay' if recorded_outcome else 'simulation',
        }

        top_attempts = sorted(attempts, key=lambda a: -a.probability)[:3]

        deliveries.append({
            'index': plan['index'],
            'over_ball': f"{scenario.match['over']}.{plan['index']}",
            'delivery_type': plan['delivery_type'],
            'length': plan['length'],
            'line': plan['line'],
            'note': plan['note'],
            'shot': {
                'type': plan['shot_type'],
                'type_label': profile['label'],
                'zone': zone.name,
                'direction_deg': round(angle, 2),
                'speed_mps': round(speed, 2),
                'loft': round(loft, 3),
            },
            'trajectory': trajectory.to_dict(),
            'interceptions': [a.to_dict() for a in top_attempts],
            'primary_interception': primary.to_dict() if primary else None,
            'fielding': {
                'outcome': execution['outcome'],
                'label': execution['label'],
                'fielder_id': execution['fielder_id'],
                'fielder_name': execution['fielder_name'],
                'execution_quality': round(execution['fielding_execution_quality'], 3),
                'runs_saved_by_execution': max(0, raw_runs - runs) if not wicket else 0,
                'catch_attempt': catch_attempt,
                'fielding_time': round(fielding_time, 2),
                'runs_available_by_time': runs_by_time,
            },
            'outcome': outcome,
            'placement': placement,
            'expected_runs_prevented': round(
                (primary.probability * potential_saved) if (primary and not wicket) else 0.0, 3
            ),
            'score_after': {
                'runs': scenario.match['score_runs'] + runs_total,
                'wickets': scenario.match['wickets'] + wickets_total,
                'balls_bowled': scenario.match['balls_bowled'] + plan['index'],
            },
            'narrative': _narrative(plan, zone, trajectory, primary, execution, outcome),
        })

    # ── Over level aggregates ─────────────────────────────────────────────
    balls = len(deliveries)
    mean_placement = sum(placement_scores) / balls if balls else 0.0
    runs_required_after = scenario.match['runs_required'] - runs_total
    balls_remaining_after = scenario.match['balls_remaining'] - balls

    over_summary = {
        'runs': runs_total,
        'wickets': wickets_total,
        'boundaries': sum(1 for d in deliveries if d['outcome']['four'] or d['outcome']['six']),
        'fours': sum(1 for d in deliveries if d['outcome']['four']),
        'sixes': sum(1 for d in deliveries if d['outcome']['six']),
        'dots': dots,
        'boundary_runs_conceded': boundary_runs_conceded,
        'run_rate': round(runs_total / (balls / 6), 2) if balls else 0.0,
        'score': f"{scenario.match['score_runs'] + runs_total}/{scenario.match['wickets'] + wickets_total}",
        'chase_state': (
            f"{max(0, runs_required_after)} needed from {max(0, balls_remaining_after)} balls"
        ),
        'required_rate_after': (
            round(max(0, runs_required_after) / max(1, balls_remaining_after) * 6, 2)
        ),
        'execution': execution_counts,
        'execution_runs_saved': sum(
            d['fielding']['runs_saved_by_execution'] for d in deliveries
        ),
        'mean_placement_quality': round(mean_placement, 4),
        'exposed_balls': exposure_count,
        'catches': caught,
        'deliveries': deliveries,
    }

    return {
        'seed': seed,
        'scenario_id': scenario.id,
        'striker_hand': striker_hand,
        'striker': {
            'name': scenario.striker['name'],
            'hand': striker_hand,
        },
        'zones': [
            {
                'name': z.name, 'x': round(z.x, 2), 'y': round(z.y, 2),
                'probability': z.probability, 'is_boundary': z.is_boundary,
                'is_leg_side': z.is_leg_side,
            }
            for z in zones
        ],
        'expected_runs_prevented_total': round(erp_total, 3),
        'over': over_summary,
    }
