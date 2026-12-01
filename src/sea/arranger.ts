/**
 * The arranger: what the sea plays, given where the hands are.
 *
 * The field reports every note a hand reached. Playing all of them is what made
 * the old sea sound like a chord of everything at once, so this decides instead
 * of permitting. Seven rules, in the order they are applied per hand:
 *
 * 1. a hand slower than `SWEEP_SPEED` draws one melody note per eighth, the
 *    touched note nearest its palm, preferring chord tones on beats 1 and 3,
 *    pulled within `MAX_MELODY_LEAP` semitones of its own previous note;
 * 2. a hand at or above `SWEEP_SPEED` throws an eight-note harp arpeggio
 *    instead, through the chord, in the direction of the sweep;
 * 3. above `HARMONY_SPEED` a quieter note follows two scale steps below;
 * 4. the four lowest bands do not play their own pitch: they answer the chord
 *    with a bass note on the beat;
 * 5. the four highest bands ring only off the beat, once a beat;
 * 6. after two bars of unbroken playing a hand skips an eighth;
 * 7. beat 1 is loudest, beat 3 next, every other eighth quieter still.
 *
 * Density needs no cap of its own: one melody note per hand per eighth, one
 * harmony note behind it, one arpeggio note per 16th, one bass note and one
 * bell per beat is at most thirteen notes on a grid point with four hands.
 */

import { chordAtStep, isChordTone, nearestScaleToneIndex } from './chords.ts';
import { velocityForSpeed } from './field.ts';
import {
  SIXTEENTH,
  STEPS_PER_EIGHTH,
  accentForStep,
  beatIndex,
  isQuarterBeat,
  isStrongBeat,
  nextEighthAtOrAfter,
  type GridPoint,
} from './grid.ts';
import { BASS_LAYER, BELL_LAYER, HARP_LAYER, layerIndexForBand } from './layers.ts';
import { BAND_COUNT, nearestOctaveInRange, scaleIndexOf, scaleStepsBelow } from './scale.ts';

/** Hand speed in px/s at and above which a hand sweeps instead of singing. */
export const SWEEP_SPEED = 1500;

/** Hand speed in px/s above which a melody note gains a harmony below it. */
export const HARMONY_SPEED = 500;

/** The widest jump allowed between one hand's consecutive melody notes, in semitones. */
export const MAX_MELODY_LEAP = 7;

/** Notes in an arpeggio, one per 16th. */
export const ARPEGGIO_LENGTH = 8;

/** Each arpeggio note is 12% quieter than the one before it. */
export const ARPEGGIO_TAPER = 0.88;

/** Seconds one hand must wait between arpeggios. */
export const SWEEP_COOLDOWN = 1.3;

/** How loud a harmony note is, relative to the melody note it shadows. */
export const HARMONY_LEVEL = 0.45;

/** How far below the melody note the harmony sits, in scale steps. */
export const HARMONY_SCALE_STEPS = 2;

/** How loud the bass is, relative to the gesture that asked for it. */
export const BASS_LEVEL = 0.6;

/** Eighths of unbroken playing before a hand takes a breath: two bars. */
export const BREATH_EIGHTHS = 16;

/**
 * Seconds a vanished hand is remembered for.
 *
 * Hand ids survive brief dropouts, and forgetting one the moment it blinks
 * would hand it a clean slate: the eighth it had already been served would be
 * served again, and its arpeggio cooldown would be gone. Long enough to cover
 * an eighth and a whole arpeggio, which is the longest any rule reaches.
 */
export const FORGET_AFTER = SWEEP_COOLDOWN;

export type SoundKind = 'melody' | 'harmony' | 'arpeggio' | 'bass';

/** One note a hand reached this frame. */
export interface TouchedNote {
  readonly noteId: number;
  readonly bandIndex: number;
  readonly midi: number;
  /** Distance in pixels from the hand's palm. */
  readonly distance: number;
}

/** One hand, and everything it is touching this frame. */
export interface HandTouches {
  readonly handId: number;
  /** Palm speed in pixels per second. */
  readonly speed: number;
  /** Vertical heading: negative is up the screen, towards the higher pitches. */
  readonly dirY: number;
  readonly touches: readonly TouchedNote[];
}

/** One note the sea will sound, on the grid. */
export interface SoundEvent {
  readonly kind: SoundKind;
  readonly handId: number;
  readonly midi: number;
  /** Loudness 0..1, with the accent already applied. */
  readonly velocity: number;
  /** Which voice sounds it. */
  readonly layerIndex: number;
  /** 16th notes since the timeline origin. */
  readonly step: number;
  /** Exactly `step * SIXTEENTH` seconds after the origin. */
  readonly time: number;
  /** The field note to flare, when this note came from one. */
  readonly sourceNoteId: number | null;
}

/** No step yet. Any real step is a non-negative integer. */
const NO_STEP = -1;

interface HandState {
  /** When this hand was last seen, in timeline seconds. */
  lastSeenTime: number;
  /** The eighth this hand has already been decided for. */
  lastServedStep: number;
  /** Its previous melody pitch, or null when an arpeggio has cleared it. */
  previousPitch: number | null;
  /** The eighth its last melody note sounded on, for counting the run. */
  lastMelodyStep: number;
  /** Consecutive eighths carrying a melody note. */
  run: number;
  /** When its last arpeggio was decided, in timeline seconds. */
  lastSweepTime: number;
  /** The last step its arpeggio sounds on. */
  arpeggioUntilStep: number;
}

function newHandState(): HandState {
  return {
    lastSeenTime: -Infinity,
    lastServedStep: NO_STEP,
    previousPitch: null,
    lastMelodyStep: NO_STEP,
    run: 0,
    lastSweepTime: -Infinity,
    arpeggioUntilStep: NO_STEP,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** The touch nearest the palm. Ties go to the lower note id, so this is reproducible. */
function nearest(touches: readonly TouchedNote[]): TouchedNote | null {
  let best: TouchedNote | null = null;
  for (const touch of touches) {
    if (best === null) best = touch;
    else if (touch.distance < best.distance) best = touch;
    else if (touch.distance === best.distance && touch.noteId < best.noteId) best = touch;
  }
  return best;
}

/** Touches the sea could actually sound: a real band holding a pitch from the scale. */
function usable(touches: readonly TouchedNote[]): TouchedNote[] {
  return touches.filter(
    (touch) =>
      scaleIndexOf(touch.midi) >= 0 &&
      Number.isInteger(touch.bandIndex) &&
      touch.bandIndex >= 0 &&
      touch.bandIndex < BAND_COUNT,
  );
}

export class Arranger {
  private readonly hands = new Map<number, HandState>();
  /** The last beat that took a bass note, and the last that took a bell. */
  private bassBeat = NO_STEP;
  private bellBeat = NO_STEP;

  /** How many hands are currently remembered. */
  get tracked(): number {
    return this.hands.size;
  }

  /**
   * Decides what sounds, for one frame.
   *
   * @param hands every tracked hand and the notes it is touching
   * @param now seconds since the timeline origin, a little ahead of the audio
   *   clock so the grid point it lands on is still reachable
   */
  arrange(hands: readonly HandTouches[], now: number): SoundEvent[] {
    const events: SoundEvent[] = [];
    const seen = new Set<number>();

    for (const hand of hands) {
      seen.add(hand.handId);
      const state = this.stateFor(hand.handId);
      state.lastSeenTime = now;

      const touches = usable(hand.touches);
      if (touches.length === 0) continue;

      const target = nextEighthAtOrAfter(now);
      // The first frame to reach an eighth decides it; later frames inside the
      // same eighth add nothing, which is the one-note-per-hand-per-eighth rule.
      if (target.step <= state.lastServedStep) continue;
      state.lastServedStep = target.step;

      // A sweep is one gesture: while its notes are still arriving, nothing else.
      if (target.step <= state.arpeggioUntilStep) continue;

      if (hand.speed >= SWEEP_SPEED) this.sweep(hand, touches, target, now, state, events);
      else this.sing(hand, touches, target, state, events);
    }

    this.forgetHandsGone(seen, now);
    return events;
  }

  private stateFor(handId: number): HandState {
    const existing = this.hands.get(handId);
    if (existing !== undefined) return existing;
    const fresh = newHandState();
    this.hands.set(handId, fresh);
    return fresh;
  }

  /** A slow hand: one melody note, maybe a harmony under it, maybe a bass note. */
  private sing(
    hand: HandTouches,
    touches: readonly TouchedNote[],
    target: GridPoint,
    state: HandState,
    events: SoundEvent[],
  ): void {
    const chord = chordAtStep(target.step);
    const beat = beatIndex(target.step);
    const velocity = Math.min(1, velocityForSpeed(hand.speed) * accentForStep(target.step));

    // The floor answers the chord instead of playing its own pitch.
    const floor = nearest(touches.filter((touch) => layerIndexForBand(touch.bandIndex) === BASS_LAYER));
    if (floor !== null && isQuarterBeat(target.step) && this.bassBeat !== beat) {
      this.bassBeat = beat;
      events.push({
        kind: 'bass',
        handId: hand.handId,
        midi: chord.bass,
        velocity: Math.min(1, velocity * BASS_LEVEL),
        layerIndex: BASS_LAYER,
        step: target.step,
        time: target.time,
        sourceNoteId: floor.noteId,
      });
    }

    const candidates = touches.filter((touch) => layerIndexForBand(touch.bandIndex) !== BASS_LAYER);
    if (candidates.length === 0) {
      state.run = 0;
      return;
    }

    // Two bars of unbroken playing, then a breath.
    if (state.run >= BREATH_EIGHTHS && state.lastMelodyStep === target.step - STEPS_PER_EIGHTH) {
      state.run = 0;
      return;
    }

    let pool = candidates;
    if (isStrongBeat(target.step)) {
      const chordTones = pool.filter((touch) => isChordTone(chord, touch.midi));
      if (chordTones.length > 0) pool = chordTones;
    }
    const chosen = nearest(pool);
    if (chosen === null) {
      state.run = 0;
      return;
    }

    // The voice follows the band the hand reached into, not the pitch that ends
    // up sounding, so a hand in the harp stays a harp even when pulled an octave.
    const layerIndex = layerIndexForBand(chosen.bandIndex);

    // The shallows ring around the pulse, never on it, and once a beat at most.
    // A refused bell is silence, not some other note the player did not reach for.
    if (layerIndex === BELL_LAYER && (isQuarterBeat(target.step) || this.bellBeat === beat)) {
      state.run = 0;
      return;
    }

    const midi = closeTheLeap(chosen.midi, state.previousPitch);
    if (midi === null) {
      state.run = 0;
      return;
    }

    if (layerIndex === BELL_LAYER) this.bellBeat = beat;
    state.run = state.lastMelodyStep === target.step - STEPS_PER_EIGHTH ? state.run + 1 : 1;
    state.lastMelodyStep = target.step;
    state.previousPitch = midi;

    events.push({
      kind: 'melody',
      handId: hand.handId,
      midi,
      velocity,
      layerIndex,
      step: target.step,
      time: target.time,
      sourceNoteId: chosen.noteId,
    });

    // Faster movement thickens the line with a shadow below it, on the same
    // voice, so the pair reads as one sound rather than two notes.
    if (hand.speed > HARMONY_SPEED) {
      const below = scaleStepsBelow(midi, HARMONY_SCALE_STEPS);
      if (below !== null) {
        events.push({
          kind: 'harmony',
          handId: hand.handId,
          midi: below,
          velocity: Math.min(1, velocity * HARMONY_LEVEL),
          layerIndex,
          step: target.step,
          time: target.time,
          sourceNoteId: null,
        });
      }
    }
  }

  /** A fast hand: eight chord tones on consecutive 16ths, in the direction of travel. */
  private sweep(
    hand: HandTouches,
    touches: readonly TouchedNote[],
    target: GridPoint,
    now: number,
    state: HandState,
    events: SoundEvent[],
  ): void {
    if (now - state.lastSweepTime < SWEEP_COOLDOWN) return;
    const anchorTouch = nearest(touches);
    if (anchorTouch === null) return;

    // The chord the run begins on carries the whole run. A sweep is one gesture
    // and sounds in one harmony, even if its tail spills past a chord change.
    const chord = chordAtStep(target.step);
    const tones = chord.scaleTones;
    const last = tones.length - 1;
    const ascending = !(hand.dirY > 0);
    const anchor = nearestScaleToneIndex(chord, anchorTouch.midi);
    // Pull the start back only as far as eight notes need, so the run never has
    // to wrap: every chord leaves at least ten in-scale tones inside the bands.
    const start = ascending
      ? Math.min(anchor, Math.max(0, tones.length - ARPEGGIO_LENGTH))
      : Math.max(anchor, Math.min(last, ARPEGGIO_LENGTH - 1));
    const base = Math.min(1, velocityForSpeed(hand.speed) * accentForStep(target.step));

    for (let i = 0; i < ARPEGGIO_LENGTH; i += 1) {
      const step = target.step + i;
      events.push({
        kind: 'arpeggio',
        handId: hand.handId,
        midi: tones[clamp(ascending ? start + i : start - i, 0, last)],
        // The accent of the step the run began on, so the taper is exactly 12%.
        velocity: base * ARPEGGIO_TAPER ** i,
        layerIndex: HARP_LAYER,
        step,
        time: step * SIXTEENTH,
        sourceNoteId: null,
      });
    }

    state.lastSweepTime = now;
    state.arpeggioUntilStep = target.step + ARPEGGIO_LENGTH - 1;
    // The run ends wherever it ends, so the next melody note starts fresh
    // rather than being dragged back towards where the sweep happened to stop.
    state.previousPitch = null;
    state.run = 0;
    state.lastMelodyStep = NO_STEP;
  }

  /** Drops hands that have been gone long enough that no rule still reaches them. */
  private forgetHandsGone(seen: ReadonlySet<number>, now: number): void {
    for (const [handId, state] of this.hands) {
      if (seen.has(handId)) continue;
      if (!(now - state.lastSeenTime <= FORGET_AFTER)) this.hands.delete(handId);
    }
  }
}

/**
 * Pulls a wide jump closer by moving the note to another octave of the same
 * pitch class, which keeps it in the scale. Returns null when no octave is both
 * inside the bands and close enough: at the very edges of three octaves a pitch
 * class can be stranded, and the sea stays silent rather than leaping.
 */
export function closeTheLeap(midi: number, previous: number | null): number | null {
  if (previous === null || Math.abs(midi - previous) <= MAX_MELODY_LEAP) return midi;
  const shifted = nearestOctaveInRange(midi, previous);
  if (shifted === null || Math.abs(shifted - previous) > MAX_MELODY_LEAP) return null;
  return shifted;
}
