"""
Shared geometry for FieldIQ's T20 simulation engines.

Coordinate system (SVG viewBox 0 0 500 500):
  - centre of the ground (pitch centre) = (250, 250)
  - boundary rope              radius 215
  - 30-yard inner circle       radius 108
  - striker's end              y = CY + 28   (batter at the bottom of the drawn pitch)
  - bowler release             y = CY - 62
  - "straight down the ground" = towards the bowler = up = decreasing y

Angle convention for shots and field positions:
  0 deg   = straight down the ground (past the bowler)
  +90 deg = square, towards the batter's OFF side for a right-hander (right of the SVG)
  +180    = straight behind the batter (towards the keeper)
  negative = towards the LEG side of a right-hander (left of the SVG)

A left-handed striker is handled by mirroring every batter-relative position in x:
  x_new = 2 * x_center - x_old,  y_new = y_old
Physical fielder coordinates are never mirrored; only the interpretation changes.
"""

import math

CX = 250.0
CY = 250.0
BR = 215.0          # boundary radius
IR = 108.0          # 30-yard circle radius

# Pixels per metre. Boundary radius 215 px ~ 65 m of ground radius.
PX_PER_M = 3.3

BATTER_POS = (CX, CY + 28.0)        # striker's end (batting crease)
NON_STRIKER_POS = (CX, CY - 26.0)
BOWLER_RELEASE = (CX, CY - 62.0)
KEEPER_POS = (CX, CY + 44.0)

# "Behind square" line: the popping crease, perpendicular to the pitch.
SQUARE_LINE_Y = CY + 5.0

# Vertical scale used to convert the normalised ball height (0-1) into pixels.
BALL_HEIGHT_PX = 72.0


def dist(x1: float, y1: float, x2: float, y2: float) -> float:
    return math.sqrt((x1 - x2) ** 2 + (y1 - y2) ** 2)


def dist_from_centre(x: float, y: float) -> float:
    return dist(x, y, CX, CY)


def is_outside_circle(x: float, y: float) -> bool:
    return dist_from_centre(x, y) > IR


def is_behind_square(y: float) -> bool:
    return y > SQUARE_LINE_Y


def is_leg_side(x: float, batter_hand: str = 'right') -> bool:
    """Leg side is physically on the left of the SVG for a right-hander."""
    if batter_hand == 'left':
        return x > CX
    return x < CX


def mirror_point(x: float, y: float):
    """Batter-relative mirror used when the striker is left-handed."""
    return (2 * CX - x, y)


def point_at(angle_deg: float, radius_px: float):
    """Polar -> SVG point. angle 0 is straight up the ground (towards the bowler)."""
    rad = math.radians(angle_deg)
    return (CX + radius_px * math.sin(rad), CY - radius_px * math.cos(rad))


def angle_of(x: float, y: float) -> float:
    """Inverse of point_at: SVG point -> shot angle in degrees."""
    return math.degrees(math.atan2(x - CX, CY - y))


def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


# ── Position naming (batter-relative, so labels flip with handedness) ──────
def position_name(x: float, y: float, batter_hand: str = 'right') -> str:
    angle = angle_of(x, y)
    if batter_hand == 'left':
        angle = -angle
    deep = dist_from_centre(x, y) > IR

    if angle > 150:
        return 'Long Stop' if deep else 'Slip'
    if angle > 118:
        return 'Third Man' if deep else 'Short Third Man'
    if angle > 96:
        return 'Third Man' if deep else 'Gully'
    if angle > 74:
        return 'Deep Point' if deep else 'Point'
    if angle > 46:
        return 'Deep Cover' if deep else 'Cover'
    if angle > 22:
        return 'Long-Off' if deep else 'Mid-Off'
    if angle > -20:
        return 'Long-On' if deep else 'Mid-On'
    if angle > -46:
        return 'Deep Mid-Wicket' if deep else 'Mid-Wicket'
    if angle > -74:
        return 'Deep Square Leg' if deep else 'Square Leg'
    if angle > -100:
        return 'Deep Square Leg' if deep else 'Square Leg'
    if angle > -130:
        return 'Deep Fine Leg' if deep else 'Short Fine Leg'
    return 'Deep Fine Leg' if deep else 'Fine Leg'


def sigmoid(value: float) -> float:
    if value > 60:
        return 1.0
    if value < -60:
        return 0.0
    return 1.0 / (1.0 + math.exp(-value))
