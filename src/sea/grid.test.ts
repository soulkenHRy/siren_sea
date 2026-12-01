import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BEAT, BPM, SIXTEENTH, isOnGrid, quantize, stepAtOrAfter } from './grid.ts';

/** Any moment in the first two hours of play. */
const timelineTime = fc.double({ min: 0, max: 7200, noNaN: true });

describe('the 90 BPM 16th-note grid', () => {
  it('runs at 90 BPM', () => {
    expect(BPM).toBe(90);
    expect(BEAT).toBeCloseTo(2 / 3, 12);
    expect(SIXTEENTH).toBeCloseTo(1 / 6, 12);
  });

  it('snaps any request onto a grid point', () => {
    fc.assert(
      fc.property(timelineTime, (time) => {
        const point = quantize(time);
        expect(Number.isInteger(point.step)).toBe(true);
        expect(point.step).toBeGreaterThanOrEqual(0);
        expect(point.time).toBe(point.step * SIXTEENTH);
        expect(isOnGrid(point.time)).toBe(true);
      }),
      { numRuns: 1000 },
    );
  });

  it('never plays earlier than asked, nor more than one step later', () => {
    fc.assert(
      fc.property(timelineTime, (time) => {
        const point = quantize(time);
        expect(point.time).toBeGreaterThanOrEqual(time - 1e-6);
        expect(point.time - time).toBeLessThan(SIXTEENTH + 1e-6);
      }),
      { numRuns: 1000 },
    );
  });

  it('leaves a time that is already on the grid where it is', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100_000 }), (step) => {
        const point = quantize(step * SIXTEENTH);
        expect(point.step).toBe(step);
        expect(point.time).toBe(step * SIXTEENTH);
      }),
      { numRuns: 500 },
    );
  });

  it('is idempotent: quantising a quantised time changes nothing', () => {
    fc.assert(
      fc.property(timelineTime, (time) => {
        const once = quantize(time);
        expect(quantize(once.time)).toEqual(once);
      }),
      { numRuns: 500 },
    );
  });

  it('is monotonic: a later request never gets an earlier slot', () => {
    fc.assert(
      fc.property(timelineTime, timelineTime, (a, b) => {
        const [earlier, later] = a <= b ? [a, b] : [b, a];
        expect(quantize(earlier).step).toBeLessThanOrEqual(quantize(later).step);
      }),
      { numRuns: 500 },
    );
  });

  it('holds at other grid resolutions too', () => {
    fc.assert(
      fc.property(timelineTime, fc.double({ min: 0.01, max: 1, noNaN: true }), (time, step) => {
        const point = quantize(time, step);
        expect(point.time).toBe(point.step * step);
        expect(isOnGrid(point.time, step)).toBe(true);
        expect(point.time).toBeGreaterThanOrEqual(time - 1e-6);
      }),
      { numRuns: 500 },
    );
  });

  it('gives a countable step and a playable time for any number at all', () => {
    // Negative times, NaN, ±Infinity, and magnitudes that overflow the division.
    const anyNumber = fc.oneof(fc.double({ min: -500, max: 0, noNaN: true }), fc.double());
    fc.assert(
      fc.property(anyNumber, (time) => {
        const step = stepAtOrAfter(time);
        expect(Number.isSafeInteger(step)).toBe(true);
        expect(step).toBeGreaterThanOrEqual(0);
        // Nothing before the origin: the timeline starts when the audio does.
        if (!(time > 0)) expect(step).toBe(0);

        const point = quantize(time);
        expect(Number.isFinite(point.time)).toBe(true);
        expect(isOnGrid(point.time)).toBe(true);
      }),
      { numRuns: 1000 },
    );
  });
});
