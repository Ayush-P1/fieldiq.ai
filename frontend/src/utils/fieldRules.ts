import type { FieldPoint, FieldValidation, StrikerHand, ValidationViolation } from '../types/over';

// Client-side mirror of backend/app/engines/cricket_rules.py so the captain
// gets instant feedback while dragging. The backend re-validates before the
// over can be started, so this is a convenience layer, not the authority.

const CX = 250;
const CY = 250;
const BR = 215;
const INNER_R = 108;
const SQUARE_LINE_Y = CY + 5;

export const RULE_LIMITS = {
  fielderCount: 9,
  maxOutside: 5,
  maxLegSide: 5,
  maxBehindSquareLeg: 2,
};

function distFromCentre(x: number, y: number) {
  return Math.sqrt((x - CX) ** 2 + (y - CY) ** 2);
}

export function isOutsideCircle(x: number, y: number) {
  return distFromCentre(x, y) > INNER_R;
}

export function isLegSide(x: number, hand: StrikerHand) {
  return hand === 'left' ? x > CX : x < CX;
}

export function isBehindSquare(y: number) {
  return y > SQUARE_LINE_Y;
}

export function mirrorX(x: number) {
  return 2 * CX - x;
}

export function validateFieldLocal(
  fielders: FieldPoint[],
  strikerHand: StrikerHand,
  phase = 'non-powerplay'
): FieldValidation {
  const maxOutside = phase === 'powerplay' ? 2 : RULE_LIMITS.maxOutside;
  const outsideIds = fielders.filter((f) => isOutsideCircle(f.x, f.y)).map((f) => f.id);
  const legIds = fielders.filter((f) => isLegSide(f.x, strikerHand)).map((f) => f.id);
  const behindLegIds = fielders
    .filter((f) => isLegSide(f.x, strikerHand) && isBehindSquare(f.y))
    .map((f) => f.id);
  const outsideBoundary = fielders.filter((f) => distFromCentre(f.x, f.y) > BR - 3).map((f) => f.id);

  const violations: ValidationViolation[] = [];

  if (fielders.length !== RULE_LIMITS.fielderCount) {
    violations.push({
      code: 'fielder_count',
      message: `Exactly ${RULE_LIMITS.fielderCount} fielders are required (you have ${fielders.length}).`,
      limit: RULE_LIMITS.fielderCount,
      count: fielders.length,
      fielder_ids: [],
    });
  }
  if (outsideIds.length > maxOutside) {
    violations.push({
      code: 'outside_circle',
      message: `${outsideIds.length} fielders outside the 30-yard circle — only ${maxOutside} allowed outside in ${phase} overs.`,
      limit: maxOutside,
      count: outsideIds.length,
      fielder_ids: outsideIds,
    });
  }
  if (legIds.length > RULE_LIMITS.maxLegSide) {
    violations.push({
      code: 'leg_side',
      message: `${legIds.length} fielders on the leg side — maximum ${RULE_LIMITS.maxLegSide}.`,
      limit: RULE_LIMITS.maxLegSide,
      count: legIds.length,
      fielder_ids: legIds,
    });
  }
  if (behindLegIds.length > RULE_LIMITS.maxBehindSquareLeg) {
    violations.push({
      code: 'behind_square_leg',
      message: `${behindLegIds.length} fielders behind square on the leg side — only ${RULE_LIMITS.maxBehindSquareLeg} permitted.`,
      limit: RULE_LIMITS.maxBehindSquareLeg,
      count: behindLegIds.length,
      fielder_ids: behindLegIds,
    });
  }
  if (outsideBoundary.length > 0) {
    violations.push({
      code: 'outside_boundary',
      message: 'All fielders must stand inside the boundary rope.',
      limit: 0,
      count: outsideBoundary.length,
      fielder_ids: outsideBoundary,
    });
  }

  return {
    legal: violations.length === 0,
    format: 'T20',
    phase,
    striker_hand: strikerHand,
    regulation_label: 'ICC T20 playing conditions',
    fielder_count: fielders.length,
    inside_circle: fielders.length - outsideIds.length,
    outside_circle: outsideIds.length,
    outside_limit: maxOutside,
    leg_side_count: legIds.length,
    leg_side_limit: RULE_LIMITS.maxLegSide,
    behind_square_leg_count: behindLegIds.length,
    behind_square_leg_limit: RULE_LIMITS.maxBehindSquareLeg,
    violations,
    outside_ids: outsideIds,
    leg_side_ids: legIds,
    behind_square_leg_ids: behindLegIds,
  };
}
