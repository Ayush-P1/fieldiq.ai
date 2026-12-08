import type { Interception, TrajectoryPoint } from '../types/over';

export interface BallSample {
  x: number;
  y: number;
  h: number;
}

/** Linearly interpolate the ball position at a given time (seconds). */
export function sampleTrajectory(points: TrajectoryPoint[], t: number): BallSample {
  if (!points.length) return { x: 250, y: 250, h: 0 };
  if (t <= points[0].t) return points[0];
  for (let i = 0; i < points.length - 1; i += 1) {
    const prev = points[i];
    const next = points[i + 1];
    if (t >= prev.t && t <= next.t) {
      const span = next.t - prev.t;
      const frac = span <= 0 ? 0 : (t - prev.t) / span;
      return {
        x: prev.x + (next.x - prev.x) * frac,
        y: prev.y + (next.y - prev.y) * frac,
        h: prev.h + (next.h - prev.h) * frac,
      };
    }
  }
  return points[points.length - 1];
}

/** Ball trail up to time t, decimated so the SVG stays light. */
export function trailUpTo(points: TrajectoryPoint[], t: number): { x: number; y: number }[] {
  const trail: { x: number; y: number }[] = [];
  for (const p of points) {
    if (p.t > t) break;
    trail.push({ x: p.x, y: p.y });
  }
  return trail;
}

/** Where the primary interceptor is at time t (they start running at the release). */
export function fielderPositionAt(attempt: Interception, t: number): { x: number; y: number } {
  const arrival = Math.max(0.12, attempt.closest_time);
  const startRun = Math.max(0, attempt.closest_time - attempt.available_time);
  const span = Math.max(0.15, arrival - startRun);
  const frac = Math.min(1, Math.max(0, (t - startRun) / span));
  const eased = frac * frac * (3 - 2 * frac);
  return {
    x: attempt.start.x + (attempt.point.x - attempt.start.x) * eased,
    y: attempt.start.y + (attempt.point.y - attempt.start.y) * eased,
  };
}
