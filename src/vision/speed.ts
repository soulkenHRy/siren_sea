import type { Point } from './types.ts';

/** How quickly the speed estimate follows changes, in milliseconds. Larger is smoother but lags more. */
export const DEFAULT_SPEED_SMOOTHING_MS = 60;

/**
 * Estimates how fast a point moves, in pixels per second, from timestamped positions.
 *
 * Each sample's speed (distance / time since the previous sample) is blended into the
 * estimate with an exponential moving average weighted by elapsed time, so the estimate
 * behaves the same at 30 or 60 frames per second.
 *
 * The estimate is always a finite number >= 0. Samples that carry no usable information
 * (non-finite values, repeated or backwards timestamps) leave it unchanged.
 */
export class SpeedEstimator {
  private current = 0;
  private last: { x: number; y: number; time: number } | null = null;
  private readonly smoothingMs: number;

  constructor(smoothingMs = DEFAULT_SPEED_SMOOTHING_MS) {
    this.smoothingMs = smoothingMs > 0 ? smoothingMs : DEFAULT_SPEED_SMOOTHING_MS;
  }

  get speed(): number {
    return this.current;
  }

  /** Adds the position seen at `time` (milliseconds) and returns the updated speed. */
  update(position: Point, time: number): number {
    const { x, y } = position;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(time)) return this.current;

    const last = this.last;
    if (last === null || time < last.time) {
      // First sample, or the clock went backwards: measure from here on.
      this.last = { x, y, time };
      return this.current;
    }
    const elapsedMs = time - last.time;
    if (elapsedMs === 0) return this.current;
    this.last = { x, y, time };

    const sample = Math.hypot(x - last.x, y - last.y) / (elapsedMs / 1000);
    // Weight of the new sample: near 0 for a tiny step, approaching 1 after a long gap.
    const weight = 1 - Math.exp(-elapsedMs / this.smoothingMs);
    const next = (1 - weight) * this.current + weight * sample;
    // Both terms are >= 0. A huge jump over a tiny interval can still overflow to Infinity or NaN: skip it.
    if (Number.isFinite(next)) this.current = next;
    return this.current;
  }
}
