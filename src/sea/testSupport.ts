/**
 * Shared fast-check arbitraries and helpers for the `src/sea` property tests.
 * Only `*.test.ts` files import this; nothing here reaches the bundle.
 */

import fc from 'fast-check';

/** Deterministic PRNG, so a generated field can be rebuilt from its seed. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const seed = fc.integer({ min: 1, max: 2 ** 31 - 1 });

/** Window sizes from a small phone to a large display. */
export const screenSize = fc.record({
  width: fc.integer({ min: 320, max: 3840 }),
  height: fc.integer({ min: 240, max: 2160 }),
});

export interface RequestStep {
  readonly noteId: number;
  /** Seconds since the previous request. */
  readonly gap: number;
  readonly velocity: number;
}

/**
 * A burst of strike requests shaped like a real sweep: a handful of notes
 * revisited often, with small gaps between frames.
 */
export const requestBurst = fc.array(
  fc.record({
    noteId: fc.integer({ min: 0, max: 24 }),
    gap: fc.double({ min: 0, max: 0.4, noNaN: true }),
    velocity: fc.double({ min: 0, max: 1, noNaN: true }),
  }),
  { minLength: 1, maxLength: 400 },
);

/** Turns gaps into absolute, non-decreasing request times. */
export function toTimeline(steps: readonly RequestStep[]): (RequestStep & { time: number })[] {
  let time = 0;
  return steps.map((step) => {
    time += step.gap;
    return { ...step, time };
  });
}
