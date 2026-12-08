"""
Deterministic cricket fielding-rules engine.

This module ONLY decides whether a field is legal. It never scores a field
tactically — legality and tactical quality are deliberately kept apart.

Competition playing conditions are configurable (see RULES). The defaults are
the standard limited-overs T20 conditions:

  * 9 fielders besides the bowler and wicketkeeper
  * powerplay: max 2 fielders outside the 30-yard circle
  * non-powerplay: max 5 fielders outside the 30-yard circle
  * max 5 fielders on the leg side (batter-relative)
  * max 2 fielders behind square on the leg side (batter-relative)
  * every fielder must be inside the boundary rope
"""

from dataclasses import dataclass, field as dc_field
from typing import Dict, List

from .geometry import (
    BR,
    is_behind_square,
    is_leg_side,
    is_outside_circle,
)

RULES: Dict[str, dict] = {
    'T20': {
        'fielder_count': 9,
        'max_outside': {'powerplay': 2, 'non-powerplay': 5},
        'max_leg_side': 5,
        'max_behind_square_leg': 2,
        'boundary_margin': 3.0,
        'label': 'ICC T20 playing conditions',
    },
    'ODI': {
        'fielder_count': 9,
        'max_outside': {'powerplay': 2, 'non-powerplay': 5},
        'max_leg_side': 5,
        'max_behind_square_leg': 2,
        'boundary_margin': 3.0,
        'label': 'ICC ODI playing conditions',
    },
}


@dataclass
class Violation:
    code: str
    message: str
    limit: int
    count: int
    fielder_ids: List[str] = dc_field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            'code': self.code,
            'message': self.message,
            'limit': self.limit,
            'count': self.count,
            'fielder_ids': list(self.fielder_ids),
        }


@dataclass
class FieldValidation:
    legal: bool
    format: str
    phase: str
    striker_hand: str
    regulation_label: str
    fielder_count: int
    inside_circle: int
    outside_circle: int
    outside_limit: int
    leg_side_count: int
    leg_side_limit: int
    behind_square_leg_count: int
    behind_square_leg_limit: int
    violations: List[Violation] = dc_field(default_factory=list)
    outside_ids: List[str] = dc_field(default_factory=list)
    leg_side_ids: List[str] = dc_field(default_factory=list)
    behind_square_leg_ids: List[str] = dc_field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            'legal': self.legal,
            'format': self.format,
            'phase': self.phase,
            'striker_hand': self.striker_hand,
            'regulation_label': self.regulation_label,
            'fielder_count': self.fielder_count,
            'inside_circle': self.inside_circle,
            'outside_circle': self.outside_circle,
            'outside_limit': self.outside_limit,
            'leg_side_count': self.leg_side_count,
            'leg_side_limit': self.leg_side_limit,
            'behind_square_leg_count': self.behind_square_leg_count,
            'behind_square_leg_limit': self.behind_square_leg_limit,
            'violations': [v.to_dict() for v in self.violations],
            'outside_ids': list(self.outside_ids),
            'leg_side_ids': list(self.leg_side_ids),
            'behind_square_leg_ids': list(self.behind_square_leg_ids),
        }


def validate_field(
    fielders,
    striker_hand: str = 'right',
    format: str = 'T20',
    phase: str = 'non-powerplay',
) -> FieldValidation:
    """Validate a 9-fielder placement against the playing conditions."""
    rules = RULES.get(format, RULES['T20'])
    max_outside = rules['max_outside'][phase]
    max_leg = rules['max_leg_side']
    max_behind = rules['max_behind_square_leg']
    expected_count = rules['fielder_count']
    margin = rules['boundary_margin']

    violations: List[Violation] = []

    outside_ids = [f.id for f in fielders if is_outside_circle(f.x, f.y)]
    leg_ids = [f.id for f in fielders if is_leg_side(f.x, striker_hand)]
    behind_leg_ids = [
        f.id
        for f in fielders
        if is_leg_side(f.x, striker_hand) and is_behind_square(f.y)
    ]
    too_far_ids = [
        f.id for f in fielders if (f.x - 250.0) ** 2 + (f.y - 250.0) ** 2 > (BR - margin) ** 2
    ]

    if len(fielders) != expected_count:
        violations.append(
            Violation(
                code='fielder_count',
                message=(
                    f'You must place exactly {expected_count} fielders '
                    f'(excluding the bowler and wicketkeeper). Currently {len(fielders)}.'
                ),
                limit=expected_count,
                count=len(fielders),
            )
        )

    if len(outside_ids) > max_outside:
        violations.append(
            Violation(
                code='outside_circle',
                message=(
                    f'{len(outside_ids)} fielders are outside the 30-yard circle. '
                    f'The limit is {max_outside} outside the circle in {phase.replace("-", " ")} overs.'
                ),
                limit=max_outside,
                count=len(outside_ids),
                fielder_ids=outside_ids,
            )
        )

    if len(leg_ids) > max_leg:
        violations.append(
            Violation(
                code='leg_side',
                message=(
                    f'{len(leg_ids)} fielders are on the leg side. '
                    f'A maximum of {max_leg} fielders may be on the leg side.'
                ),
                limit=max_leg,
                count=len(leg_ids),
                fielder_ids=leg_ids,
            )
        )

    if len(behind_leg_ids) > max_behind:
        violations.append(
            Violation(
                code='behind_square_leg',
                message=(
                    f'{len(behind_leg_ids)} fielders are behind square on the leg side. '
                    f'Only {max_behind} are permitted there.'
                ),
                limit=max_behind,
                count=len(behind_leg_ids),
                fielder_ids=behind_leg_ids,
            )
        )

    if too_far_ids:
        offenders = ', '.join(too_far_ids)
        violations.append(
            Violation(
                code='outside_boundary',
                message=f'Fielders must stand inside the boundary rope ({offenders}).',
                limit=0,
                count=len(too_far_ids),
                fielder_ids=too_far_ids,
            )
        )

    return FieldValidation(
        legal=not violations,
        format=format,
        phase=phase,
        striker_hand=striker_hand,
        regulation_label=rules['label'],
        fielder_count=len(fielders),
        inside_circle=len(fielders) - len(outside_ids),
        outside_circle=len(outside_ids),
        outside_limit=max_outside,
        leg_side_count=len(leg_ids),
        leg_side_limit=max_leg,
        behind_square_leg_count=len(behind_leg_ids),
        behind_square_leg_limit=max_behind,
        violations=violations,
        outside_ids=outside_ids,
        leg_side_ids=leg_ids,
        behind_square_leg_ids=behind_leg_ids,
    )


def legality_penalty(validation: FieldValidation) -> int:
    """Separate penalty applied by the scoring engine for an illegal field."""
    if validation.legal:
        return 0
    return min(25, 8 * len(validation.violations) + 7)
