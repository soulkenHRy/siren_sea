/**
 * The rhythmic grid everything audible is snapped to: 16th notes at 90 BPM.
 *
 * A hand sweeping across the screen touches notes at arbitrary moments. Playing
 * them at those moments sounds like spilled gravel, so every note is held back
 * to the next grid point. Times are seconds since the audio timeline's origin.
 */

export const BPM = 90;

/** Seconds per quarter note. */
export const BEAT = 60 / BPM;

/** Seconds per 16th note: the resolution of the grid. */
export const SIXTEENTH = BEAT / 4;

/** 16th notes per bar, in 4/4. */
export const STEPS_PER_BAR = 16;

/** Seconds per bar. */
export const BAR = BEAT * 4;

/** A point on the grid: an integer step, and the time it falls on. */
export interface GridPoint {
  /** 16th notes since the origin. Always a non-negative integer. */
  readonly step: number;
  /** Exactly `step * SIXTEENTH` seconds after the origin. */
  readonly time: number;
}

/** Slop allowed when deciding whether a time already sits on the grid. */
const ON_GRID_TOLERANCE = 1e-6;

/**
 * The first 16th-note step at or after `time`. Times already on the grid keep
 * their step rather than being nudged to the next one.
 *
 * A time that is not a usable moment (negative, non-finite, or so large that
 * dividing it overflows) becomes step 0 rather than a step that cannot be
 * counted or played.
 */
export function stepAtOrAfter(time: number, stepSeconds = SIXTEENTH): number {
  if (!Number.isFinite(time) || !Number.isFinite(stepSeconds) || stepSeconds <= 0) return 0;
  const exact = time / stepSeconds;
  if (!Number.isSafeInteger(Math.ceil(exact))) return 0;
  const nearest = Math.round(exact);
  if (Math.abs(exact - nearest) < ON_GRID_TOLERANCE) return Math.max(0, nearest);
  return Math.max(0, Math.ceil(exact));
}

/**
 * Snaps a request time forward onto the grid. The returned time is built from
 * an integer step, so it is exactly on the grid by construction rather than by
 * rounding afterwards.
 */
export function quantize(time: number, stepSeconds = SIXTEENTH): GridPoint {
  const step = stepAtOrAfter(time, stepSeconds);
  return { step, time: step * stepSeconds };
}

/** True when `time` falls on a grid point. */
export function isOnGrid(time: number, stepSeconds = SIXTEENTH): boolean {
  if (!Number.isFinite(time)) return false;
  const exact = time / stepSeconds;
  return Math.abs(exact - Math.round(exact)) < 1e-9 * Math.max(1, Math.abs(exact));
}

/** Where a step falls inside its bar, 0 to 15. */
export function stepInBar(step: number): number {
  return ((step % STEPS_PER_BAR) + STEPS_PER_BAR) % STEPS_PER_BAR;
}

/** 16th steps per eighth note, and per quarter-note beat. */
export const STEPS_PER_EIGHTH = 2;
const STEPS_PER_BEAT = 4;

/** Seconds per eighth note: the rate the melody is drawn at. */
export const EIGHTH = SIXTEENTH * STEPS_PER_EIGHTH;

/** True when a step is an eighth note. Eighths are the even 16ths. */
export function isEighthStep(step: number): boolean {
  return Number.isInteger(step) && step % STEPS_PER_EIGHTH === 0;
}

/** True when a step falls on a quarter-note beat: beats 1, 2, 3 and 4 of the bar. */
export function isQuarterBeat(step: number): boolean {
  return Number.isInteger(step) && step % STEPS_PER_BEAT === 0;
}

/** True on beats 1 and 3, where the melody prefers a chord tone. */
export function isStrongBeat(step: number): boolean {
  if (!Number.isInteger(step)) return false;
  const inBar = stepInBar(step);
  return inBar === 0 || inBar === STEPS_PER_BAR / 2;
}

/** Which quarter-note beat a step belongs to, counting from the origin. */
export function beatIndex(step: number): number {
  return Math.floor(step / STEPS_PER_BEAT);
}

/** The first eighth note at or after `time`, as a grid point. */
export function nextEighthAtOrAfter(time: number, stepSeconds = SIXTEENTH): GridPoint {
  const step = stepAtOrAfter(time, stepSeconds);
  const eighth = step % STEPS_PER_EIGHTH === 0 ? step : step + 1;
  return { step: eighth, time: eighth * stepSeconds };
}

/** How loud a note on a given step is, relative to one on beat 1. */
export const ACCENTS = { beatOne: 1, beatThree: 0.9, other: 0.75 } as const;

/** The accent weight of a step: the pulse the whole sea is played against. */
export function accentForStep(step: number): number {
  const inBar = stepInBar(step);
  if (inBar === 0) return ACCENTS.beatOne;
  if (inBar === STEPS_PER_BAR / 2) return ACCENTS.beatThree;
  return ACCENTS.other;
}
