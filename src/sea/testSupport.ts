/**
 * Shared fast-check arbitraries and helpers for the `src/sea` property tests.
 * Only `*.test.ts` files import this; nothing here reaches the bundle.
 */

import fc from 'fast-check';
import {
  Arranger,
  SWEEP_SPEED,
  type HandTouches,
  type SoundEvent,
  type SoundKind,
  type TouchedNote,
} from './arranger.ts';
import { DEFAULT_NOTE_COUNT } from './field.ts';
import { BAND_COUNT, PITCHES } from './scale.ts';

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

/** One note under a hand: any band, any distance a touch could really be at. */
export const touchedNote = fc
  .record({
    noteId: fc.integer({ min: 0, max: DEFAULT_NOTE_COUNT - 1 }),
    bandIndex: fc.integer({ min: 0, max: BAND_COUNT - 1 }),
    distance: fc.double({ min: 0, max: 240, noNaN: true }),
  })
  .map((touch): TouchedNote => ({ ...touch, midi: PITCHES[touch.bandIndex] }));

/** A hand, with speeds drawn on both sides of the sweep threshold. */
export const handTouches = fc.record({
  handId: fc.integer({ min: 0, max: 3 }),
  speed: fc.oneof(
    fc.double({ min: 0, max: SWEEP_SPEED - 1, noNaN: true }),
    fc.double({ min: SWEEP_SPEED, max: 5000, noNaN: true }),
  ),
  dirY: fc.double({ min: -1, max: 1, noNaN: true }),
  touches: fc.array(touchedNote, { maxLength: 6 }),
});

export interface SessionFrame {
  /** Seconds since the previous frame. */
  readonly gap: number;
  readonly hands: readonly HandTouches[];
}

/**
 * A spell of play: hands appearing, moving and vanishing over many frames.
 * Gaps run from a 60 Hz frame to long enough that hands are forgotten.
 */
export const session = fc.array(
  fc.record({
    gap: fc.double({ min: 1 / 120, max: 0.5, noNaN: true }),
    hands: fc.array(handTouches, { maxLength: 3 }),
  }),
  { minLength: 1, maxLength: 150 },
);

/** What the arranger decided on one frame, and what it was given. */
export interface ArrangedFrame {
  readonly now: number;
  readonly hands: readonly HandTouches[];
  readonly events: readonly SoundEvent[];
}

/** One hand cannot be in two places, so a frame holds each id once. */
function oneFramePerHand(hands: readonly HandTouches[]): HandTouches[] {
  const seen = new Set<number>();
  return hands.filter((hand) => {
    if (seen.has(hand.handId)) return false;
    seen.add(hand.handId);
    return true;
  });
}

/** Runs a session through a fresh arranger, keeping each frame's input beside its output. */
export function arrangeSession(frames: readonly SessionFrame[], arranger = new Arranger()): ArrangedFrame[] {
  let now = 0;
  return frames.map((frame) => {
    now += frame.gap;
    const hands = oneFramePerHand(frame.hands);
    return { now, hands, events: arranger.arrange(hands, now) };
  });
}

/** Every note the session played, in the order it was decided. */
export function playedNotes(frames: readonly ArrangedFrame[]): SoundEvent[] {
  return frames.flatMap((frame) => frame.events);
}

/** Only the notes one hand played. */
export function playedBy(frames: readonly ArrangedFrame[], handId: number, kind?: SoundKind): SoundEvent[] {
  return playedNotes(frames).filter((event) => event.handId === handId && (kind === undefined || event.kind === kind));
}
