import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SpeedEstimator } from './speed.ts';
import { HandTracker } from './tracker.ts';

const isValidSpeed = (speed: number) => Number.isFinite(speed) && speed >= 0;

/** On-screen positions, or any double at all (NaN, ±Infinity, extremes). */
const coordinate = fc.oneof(fc.double({ min: 0, max: 4000, noNaN: true }), fc.double());
const point = fc.record({ x: coordinate, y: coordinate });

/** Timestamps (ms) that move forward like real frames, or any doubles (repeated, backwards, NaN). */
function timeline<T extends object>(value: fc.Arbitrary<T>): fc.Arbitrary<(T & { time: number })[]> {
  const forward = fc
    .array(fc.tuple(value, fc.double({ min: 0, max: 250, noNaN: true })), { maxLength: 60 })
    .map((steps) => {
      let time = 0;
      return steps.map(([entry, step]) => ({ ...entry, time: (time += step) }));
    });
  const anyTimes = fc
    .array(fc.tuple(value, fc.double()), { maxLength: 60 })
    .map((entries) => entries.map(([entry, time]) => ({ ...entry, time })));
  return fc.oneof(forward, anyTimes);
}

describe('hand speed', () => {
  it('is never negative, whatever positions and timestamps the estimator gets', () => {
    const smoothingMs = fc.option(fc.double(), { nil: undefined });
    fc.assert(
      fc.property(timeline(point), smoothingMs, (samples, smoothing) => {
        const estimator = new SpeedEstimator(smoothing);
        for (const { x, y, time } of samples) {
          expect(isValidSpeed(estimator.update({ x, y }, time))).toBe(true);
        }
      }),
      { numRuns: 500 },
    );
  });

  it('is never negative for any hand the tracker reports', () => {
    const detections = fc.array(fc.record({ palm: point, indexTip: point }), { maxLength: 4 });
    const screen = fc.record({
      width: fc.double({ min: 0, max: 8000, noNaN: true }),
      height: fc.double({ min: 0, max: 8000, noNaN: true }),
    });
    fc.assert(
      fc.property(timeline(fc.record({ detections })), screen, (frames, screenSize) => {
        const tracker = new HandTracker();
        for (const frame of frames) {
          for (const hand of tracker.update(frame.detections, frame.time, screenSize)) {
            expect(isValidSpeed(hand.speed)).toBe(true);
          }
        }
      }),
      { numRuns: 500 },
    );
  });
});
