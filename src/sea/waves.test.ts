import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HandWaves } from './waves.ts';
import type { Hand } from '../vision/index.ts';

/** On-screen coordinates, or any double at all (NaN, ±Infinity, extremes). */
const coordinate = fc.oneof(fc.double({ min: 0, max: 4000, noNaN: true }), fc.double());
const point = fc.record({ x: coordinate, y: coordinate });

/** Speeds the vision layer promises (finite, >= 0), plus values it does not. */
const speed = fc.oneof(fc.double({ min: 0, max: 6000, noNaN: true }), fc.double());

const hand = fc.record({ id: fc.integer({ min: 1, max: 8 }), palm: point, indexTip: point, speed });

/** A run of frames, each with up to four hands, as the tracker would report them. */
const frames = fc.array(fc.uniqueArray(hand, { maxLength: 4, selector: (h) => h.id }), { maxLength: 40 });

describe('hand waves', () => {
  it('give one wave per hand, keeping its id and its speed', () => {
    fc.assert(
      fc.property(frames, (sequence) => {
        const waves = new HandWaves();
        for (const hands of sequence) {
          const result = waves.update(hands as readonly Hand[]);
          expect(result).toHaveLength(hands.length);
          result.forEach((wave, index) => {
            const source = hands[index];
            expect(wave.id).toBe(source.id);
            // A speed the vision layer could not measure counts as standing still.
            const expected = Number.isFinite(source.speed) && source.speed > 0 ? source.speed : 0;
            expect(wave.speed).toBe(expected);
          });
        }
      }),
      { numRuns: 500 },
    );
  });

  it('always have a finite position and a heading that is a unit vector or zero', () => {
    fc.assert(
      fc.property(frames, (sequence) => {
        const waves = new HandWaves();
        for (const hands of sequence) {
          for (const wave of waves.update(hands as readonly Hand[])) {
            expect(Number.isFinite(wave.x)).toBe(true);
            expect(Number.isFinite(wave.y)).toBe(true);
            const length = Math.hypot(wave.dirX, wave.dirY);
            expect(Number.isFinite(length)).toBe(true);
            expect(length === 0 || Math.abs(length - 1) < 1e-9).toBe(true);
          }
        }
      }),
      { numRuns: 500 },
    );
  });

  it('remember only the hands of the latest frame, so nothing accumulates', () => {
    fc.assert(
      fc.property(frames, (sequence) => {
        const waves = new HandWaves();
        for (const hands of sequence) {
          waves.update(hands as readonly Hand[]);
          expect(waves.tracked).toBeLessThanOrEqual(hands.length);
        }
        waves.update([]);
        expect(waves.tracked).toBe(0);
      }),
      { numRuns: 300 },
    );
  });

  it('point the heading the way the palm travelled', () => {
    const waves = new HandWaves();
    const still = { id: 1, palm: { x: 100, y: 100 }, indexTip: { x: 100, y: 100 }, speed: 0 };
    // A hand's first frame has nothing to compare against, so it has no heading.
    expect(waves.update([still])[0]).toMatchObject({ dirX: 0, dirY: 0 });

    const moved = { ...still, palm: { x: 130, y: 100 }, speed: 900 };
    expect(waves.update([moved])[0]).toMatchObject({ dirX: 1, dirY: 0, speed: 900 });

    const up = { ...still, palm: { x: 130, y: 60 }, speed: 900 };
    expect(waves.update([up])[0]).toMatchObject({ dirX: 0, dirY: -1 });

    // A new id starts over, even in the same place.
    expect(waves.update([{ ...up, id: 2 }])[0]).toMatchObject({ dirX: 0, dirY: 0 });
  });
});
