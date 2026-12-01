/**
 * The harmony everything is played against: four chords, two bars each.
 *
 * It lives here, in the pure layer, because the arranger and the pad both need
 * it and `src/sea` may not import from `src/audio`. Both derive the current
 * chord from the same grid step, so they cannot disagree about it.
 *
 * No voicing contains a B. That was the old progression's bug: a G major
 * holding a B3 against the C the sea plays constantly, a semitone from it.
 */

import { STEPS_PER_BAR } from './grid.ts';
import { PITCHES, pitchClassOf } from './scale.ts';

export interface Chord {
  readonly name: string;
  /** Voicing as MIDI notes, ascending. The pad sounds these. */
  readonly notes: readonly number[];
  /** The note the sea floor answers with, which is always in the scale. */
  readonly bass: number;
  /** Distinct pitch classes of the voicing. */
  readonly pitchClasses: readonly number[];
  /**
   * Voicing tones that are also in A minor pentatonic, ascending, within the
   * bands. Fmaj7 loses its F here: the pad may voice an F, but nothing the sea
   * plays ever leaves the scale.
   */
  readonly scaleTones: readonly number[];
}

/** How many bars each chord is held. */
export const BARS_PER_CHORD = 2;

/** 16th steps one chord lasts. */
export const STEPS_PER_CHORD = STEPS_PER_BAR * BARS_PER_CHORD;

function define(name: string, notes: readonly number[], bass: number): Chord {
  const pitchClasses = Object.freeze([...new Set(notes.map(pitchClassOf))]);
  const scaleTones = Object.freeze(PITCHES.filter((midi) => pitchClasses.includes(pitchClassOf(midi))));
  return Object.freeze({ name, notes: Object.freeze([...notes]), bass, pitchClasses, scaleTones });
}

export const PROGRESSION: readonly Chord[] = Object.freeze([
  define('Am7', [45, 52, 55, 60], 45), // A2 E3 G3 C4, bass A2
  define('Fmaj7', [41, 48, 52, 57], 45), // F2 C3 E3 A3, bass A2 so the bass line stays in the scale
  define('Cadd9', [48, 55, 62, 64], 48), // C3 G3 D4 E4, bass C3
  define('Gsus2', [43, 50, 57, 64], 43), // G2 D3 A3 E4, bass G2
]);

/** The chord sounding at a given 16th-note step. */
export function chordAtStep(step: number): Chord {
  const index = Math.floor(Math.max(0, step) / STEPS_PER_CHORD) % PROGRESSION.length;
  return PROGRESSION[index];
}

/** True when `midi` is one of the chord's tones, in any octave. */
export function isChordTone(chord: Chord, midi: number): boolean {
  return Number.isInteger(midi) && chord.pitchClasses.includes(pitchClassOf(midi));
}

/** Where `midi` sits among the chord's in-scale tones, or the nearest one to it. */
export function nearestScaleToneIndex(chord: Chord, midi: number): number {
  const tones = chord.scaleTones;
  let best = 0;
  for (let i = 1; i < tones.length; i += 1) {
    if (Math.abs(tones[i] - midi) < Math.abs(tones[best] - midi)) best = i;
  }
  return best;
}
