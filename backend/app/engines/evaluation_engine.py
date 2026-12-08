"""
Deterministic field evaluation engine — mirrors evaluationEngine.ts

Two layers live here:
  1. `evaluate_field`      — static shot-zone coverage of a field (unchanged).
  2. `evaluate_over`       — captain decision quality for a simulated over,
                             built ONLY from geometry and decisions, never
                             from fielding luck.
"""
import math
from typing import Any, Dict, List
from dataclasses import dataclass

from .scenario_engine import ShotZone, CX, CY, IR

MAX_EFFECTIVE_DISTANCE = 80.0  # pixels


@dataclass
class FielderPos:
    id: str
    x: float
    y: float


@dataclass
class ZoneScore:
    zone_name: str
    coverage: float
    nearest_fielder_distance: float
    probability: float


@dataclass
class EvaluationResult:
    overall_score: int
    leg_side_coverage: int
    off_side_coverage: int
    boundary_protection: int
    inner_circle_coverage: int
    exposed_zones: List[str]
    zone_scores: List[ZoneScore]
    recommendations: List[str]


def _dist(x1: float, y1: float, x2: float, y2: float) -> float:
    return math.sqrt((x1 - x2) ** 2 + (y1 - y2) ** 2)


def _dist_from_center(x: float, y: float) -> float:
    return _dist(x, y, CX, CY)


def _coverage_factor(fielder_dist: float, is_boundary: bool) -> float:
    effective = MAX_EFFECTIVE_DISTANCE * 0.7 if is_boundary else MAX_EFFECTIVE_DISTANCE
    if fielder_dist <= 0:
        return 1.0
    if fielder_dist >= effective * 2:
        return 0.0
    return math.exp(-(fielder_dist ** 2) / (2 * effective ** 2))


def evaluate_field(
    fielders: List[FielderPos],
    shot_zones: List[ShotZone],
    batter_hand: str = 'right',
) -> EvaluationResult:
    if not fielders or not shot_zones:
        return EvaluationResult(0, 0, 0, 0, 0, [], [], ['Position all 9 fielders to see evaluation.'])

    zone_scores: List[ZoneScore] = []

    for zone in shot_zones:
        min_dist = float('inf')
        nearest = None
        for f in fielders:
            d = _dist(f.x, f.y, zone.x, zone.y)
            if d < min_dist:
                min_dist = d
                nearest = f

        coverage = 0.0
        if nearest:
            fielder_in_circle = _dist_from_center(nearest.x, nearest.y) < IR
            if zone.is_boundary and fielder_in_circle:
                coverage = _coverage_factor(min_dist, True) * 0.4
            elif not zone.is_boundary and not fielder_in_circle:
                coverage = _coverage_factor(min_dist, False) * 0.5
            else:
                coverage = _coverage_factor(min_dist, zone.is_boundary)

        zone_scores.append(ZoneScore(
            zone_name=zone.name,
            coverage=min(1.0, max(0.0, coverage)),
            nearest_fielder_distance=min_dist if min_dist < float('inf') else 999,
            probability=zone.probability,
        ))

    # Aggregate
    def weighted_avg(scores, zones_filter):
        filtered = [(zs, sz) for zs, sz in zip(zone_scores, shot_zones) if zones_filter(sz)]
        if not filtered:
            return 0.5
        total_w = sum(sz.probability for _, sz in filtered)
        if total_w == 0:
            return 0.5
        return sum(zs.coverage * sz.probability for zs, sz in filtered) / total_w

    overall_raw = weighted_avg(zone_scores, lambda _: True)
    leg_raw = weighted_avg(zone_scores, lambda sz: sz.is_leg_side)
    off_raw = weighted_avg(zone_scores, lambda sz: not sz.is_leg_side)
    boundary_raw = weighted_avg(zone_scores, lambda sz: sz.is_boundary)
    inner_raw = weighted_avg(zone_scores, lambda sz: not sz.is_boundary)

    def scale(v): return min(100, max(0, round(v * 100)))

    exposed = [
        zs.zone_name for zs in sorted(zone_scores, key=lambda x: -x.probability)
        if zs.coverage < 0.35
    ][:3]

    recs = []
    if overall_raw < 0.5:
        recs.append('Consider redistributing fielders toward high-probability zones.')
    if exposed:
        recs.append(f'Move a fielder to protect: {exposed[0]}.')
    if len(exposed) > 1:
        recs.append(f'Also consider: {exposed[1]} is exposed.')

    return EvaluationResult(
        overall_score=scale(overall_raw),
        leg_side_coverage=scale(leg_raw),
        off_side_coverage=scale(off_raw),
        boundary_protection=scale(boundary_raw),
        inner_circle_coverage=scale(inner_raw),
        exposed_zones=exposed,
        zone_scores=zone_scores,
        recommendations=recs,
    )


# ══════════════════════════════════════════════════════════════════════════
# Over-level tactical scoring (captain decision quality)
# ══════════════════════════════════════════════════════════════════════════

# Prototype weights — configurable assumptions, not real-world cricket stats.
CAPTAIN_WEIGHTS: Dict[str, float] = {
    'zone_coverage': 0.24,
    'boundary_protection': 0.16,
    'leg_side_alignment': 0.14,
    'interception_opportunity': 0.20,
    'expected_runs_prevented': 0.12,
    'prediction_accuracy': 0.14,
}

# Expected runs prevented that counts as a perfect 1.0 (6 balls).
ERP_FULL_MARKS = 18.0


def _component(key: str, label: str, value: float, raw: str, weight: float) -> Dict[str, Any]:
    value = max(0.0, min(1.0, value))
    return {
        'key': key,
        'label': label,
        'value': round(value, 4),
        'weight': weight,
        'contribution': round(value * weight * 100, 2),
        'raw': raw,
    }


def evaluate_over(
    simulation: Dict[str, Any],
    field_evaluation: EvaluationResult,
    validation,
) -> Dict[str, Any]:
    """Combine field shape, ball trajectories and decisions into a captain score.

    Deliberately EXCLUDES fielding execution: a misfield never lowers the
    captain score, and a lucky catch never raises it.
    """
    deliveries = simulation['over']['deliveries']
    balls = len(deliveries) or 1

    zone_scores = {zs.zone_name: zs for zs in field_evaluation.zone_scores}

    # Prediction accuracy: how well the zones that the batter actually used
    # were covered before the ball was bowled.
    hit_coverages = []
    for d in deliveries:
        scored = zone_scores.get(d['shot']['zone'])
        if scored is not None:
            hit_coverages.append(scored.coverage)
    prediction_accuracy = sum(hit_coverages) / len(hit_coverages) if hit_coverages else 0.0

    opportunity = simulation['over']['mean_placement_quality']
    erp_total = simulation['expected_runs_prevented_total']

    components = [
        _component(
            'zone_coverage', 'Weighted shot-zone coverage',
            field_evaluation.overall_score / 100.0,
            f"{field_evaluation.overall_score}/100 weighted coverage of the nine scoring zones",
            CAPTAIN_WEIGHTS['zone_coverage'],
        ),
        _component(
            'boundary_protection', 'Boundary protection',
            field_evaluation.boundary_protection / 100.0,
            f"{field_evaluation.boundary_protection}/100 protection of the six boundary zones",
            CAPTAIN_WEIGHTS['boundary_protection'],
        ),
        _component(
            'leg_side_alignment', 'Leg-side alignment with batter tendency',
            (0.7 * field_evaluation.leg_side_coverage + 0.3 * field_evaluation.off_side_coverage) / 100.0,
            (
                f"leg {field_evaluation.leg_side_coverage}/100 (68% of his scoring is leg side), "
                f"off {field_evaluation.off_side_coverage}/100"
            ),
            CAPTAIN_WEIGHTS['leg_side_alignment'],
        ),
        _component(
            'interception_opportunity', 'Interception opportunity (trajectory geometry)',
            opportunity,
            (
                f"mean placement quality {opportunity * 100:.0f}% across six ball trajectories, "
                f"{simulation['over']['exposed_balls']} ball(s) exposed"
            ),
            CAPTAIN_WEIGHTS['interception_opportunity'],
        ),
        _component(
            'expected_runs_prevented', 'Expected runs prevented',
            erp_total / ERP_FULL_MARKS,
            f"{erp_total:.1f} expected runs prevented (interception probability x runs saved)",
            CAPTAIN_WEIGHTS['expected_runs_prevented'],
        ),
        _component(
            'prediction_accuracy', 'Prediction accuracy',
            prediction_accuracy,
            (
                f"the zones actually attacked averaged {prediction_accuracy * 100:.0f}% pre-ball coverage"
            ),
            CAPTAIN_WEIGHTS['prediction_accuracy'],
        ),
    ]

    weighted = sum(c['value'] * c['weight'] for c in components)
    penalty = 0
    if not validation.legal:
        penalty = min(25, 8 * len(validation.violations) + 7)

    captain_score = int(round(max(0.0, min(1.0, weighted)) * 100)) - penalty
    captain_score = max(0, min(100, captain_score))

    # Leaderboard points — one consistent formula for every captain.
    points = int(round(
        captain_score * 8
        + erp_total * 6
        + prediction_accuracy * 100 * 0.5
        + (60 if validation.legal else 0)
    ))

    notes = []
    if not validation.legal:
        notes.append(
            f"Illegal field: {len(validation.violations)} rule violation(s) — "
            f'{penalty} captain points deducted.'
        )
    notes.append(
        'Fielding execution (catches, misfields, stops) is reported separately and '
        'never changes the captain score.'
    )

    return {
        'captain_score': captain_score,
        'components': components,
        'weights': dict(CAPTAIN_WEIGHTS),
        'expected_runs_prevented': round(erp_total, 2),
        'prediction_accuracy': round(prediction_accuracy, 4),
        'interception_opportunity': round(opportunity, 4),
        'legality_penalty': penalty,
        'legal': validation.legal,
        'captain_points': points,
        'exposed_zones': field_evaluation.exposed_zones,
        'fielding_execution': simulation['over']['execution'],
        'fielding_runs_saved': simulation['over']['execution_runs_saved'],
        'notes': notes,
        'explainability': [
            {
                'metric': c['label'],
                'weight': c['weight'],
                'value': c['value'],
                'contribution': c['contribution'],
                'basis': c['raw'],
            }
            for c in components
        ],
    }

