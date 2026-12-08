"""
Lightweight 2D ball-trajectory engine.

The ball leaves the bat at a fixed origin with a direction, a speed and a
normalised "loft" (0 = along the ground, 1 = a full six-hit parabola). It is
integrated at 60 Hz with a simple drag model while airborne and rolling
friction after the first bounce. The result is a time-stamped list of 2D
points that the frontend animates directly on the SVG ground.

The model is intentionally simplified (no 3D aerodynamics) but it is
deterministic, configurable and physically plausible:

    v(t+dt) = v(t) - drag * v(t) * dt          (airborne)
    v(t+dt) = v(t) - roll_deceleration * dt    (rolling)
"""

import math
from dataclasses import dataclass, field as dc_field
from typing import Dict, List, Tuple

from .geometry import BR, PX_PER_M, dist_from_centre

DT = 1.0 / 60.0
AIR_DRAG_PER_SECOND = 0.10     # exponential drag while in the air
ROLL_DECEL_MPS2 = 0.90         # rolling friction on the outfield
BOUNCE_ENERGY_LOSS = 0.60      # fraction of speed kept after first bounce
MIN_SPEED_PX = 2.5
MAX_FLIGHT_SECONDS = 7.0
SAMPLE_EVERY = 2               # export every 2nd integration step (30 Hz)


@dataclass
class Trajectory:
    points: List[Dict[str, float]] = dc_field(default_factory=list)
    duration: float = 0.0
    boundary_crossed: bool = False
    is_six: bool = False
    stopped_distance: float = 0.0
    angle_deg: float = 0.0
    speed_mps: float = 0.0
    loft: float = 0.0
    landing: Tuple[float, float] = (0.0, 0.0)

    def to_dict(self) -> dict:
        return {
            'points': self.points,
            'duration': round(self.duration, 3),
            'boundary_crossed': self.boundary_crossed,
            'is_six': self.is_six,
            'stopped_distance': round(self.stopped_distance, 2),
            'angle_deg': round(self.angle_deg, 2),
            'speed_mps': round(self.speed_mps, 2),
            'loft': round(self.loft, 3),
            'landing': {'x': round(self.landing[0], 2), 'y': round(self.landing[1], 2)},
        }


def simulate_trajectory(
    origin: Tuple[float, float],
    angle_deg: float,
    speed_mps: float,
    loft: float,
) -> Trajectory:
    """Integrate a shot from `origin` in the given direction."""
    rad = math.radians(angle_deg)
    dir_x = math.sin(rad)
    dir_y = -math.cos(rad)

    speed = max(1.0, speed_mps * PX_PER_M)
    x, y = origin
    air_time = 0.22 + 1.90 * max(0.0, min(1.0, loft))

    t = 0.0
    airborne = True
    bounced = False
    height = 0.0
    step = 0

    points: List[Dict[str, float]] = [
        {'t': 0.0, 'x': round(x, 2), 'y': round(y, 2), 'h': 0.0, 'air': 1}
    ]

    boundary = False
    crossed_airborne = False

    while t < MAX_FLIGHT_SECONDS:
        if airborne:
            height = math.sin(math.pi * min(1.0, t / air_time)) * (0.10 + 0.90 * loft)
            speed = max(0.0, speed - AIR_DRAG_PER_SECOND * speed * DT)
        else:
            height = 0.0
            speed = max(0.0, speed - ROLL_DECEL_MPS2 * PX_PER_M * DT)

        x += dir_x * speed * DT
        y += dir_y * speed * DT
        t += DT
        step += 1

        if airborne and t >= air_time:
            airborne = False
            speed *= BOUNCE_ENERGY_LOSS

        if dist_from_centre(x, y) >= BR - 1.0:
            boundary = True
            crossed_airborne = airborne or (height > 0.15)
            points.append(
                {'t': round(t, 3), 'x': round(x, 2), 'y': round(y, 2),
                 'h': round(height, 3), 'air': int(airborne)}
            )
            break

        if step % SAMPLE_EVERY == 0:
            points.append(
                {'t': round(t, 3), 'x': round(x, 2), 'y': round(y, 2),
                 'h': round(height, 3), 'air': int(airborne)}
            )

        if speed <= MIN_SPEED_PX:
            break

    # Ensure the final resting point is part of the polyline.
    if not boundary and (not points or points[-1]['t'] < round(t, 3)):
        points.append(
            {'t': round(t, 3), 'x': round(x, 2), 'y': round(y, 2),
             'h': round(height, 3), 'air': int(airborne)}
        )

    return Trajectory(
        points=points,
        duration=t,
        boundary_crossed=boundary,
        is_six=bool(boundary and crossed_airborne and loft > 0.30),
        stopped_distance=dist_from_centre(x, y),
        angle_deg=angle_deg,
        speed_mps=speed_mps,
        loft=loft,
        landing=(x, y),
    )
