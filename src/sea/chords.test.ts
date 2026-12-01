import { describe, expect, it } from 'vitest';
import { ARPEGGIO_LENGTH } from './arranger.ts';
import { BARS_PER_CHORD, PROGRESSION, STEPS_PER_CHORD, chordAtStep, isChordTone } from './chords.ts';
import { STEPS_PER_BAR } from './grid.ts';
import { PITCHES, isInScale, isSoundablePitch, midiToName, pitchClassOf } from './scale.ts';

/** B, the pitch class that put a semitone against the C the sea plays constantly. */
const B = 11;

describe('the progression', () => {
  it('is Am7, Fmaj7, Cadd9, Gsus2, two bars each', () => {
    expect(PROGRESSION.map((chord) => chord.name)).toEqual(['Am7', 'Fmaj7', 'Cadd9', 'Gsus2']);
    expect(PROGRESSION.map((chord) => chord.notes.map(midiToName))).toEqual([
      ['A2', 'E3', 'G3', 'C4'],
      ['F2', 'C3', 'E3', 'A3'],
      ['C3', 'G3', 'D4', 'E4'],
      ['G2', 'D3', 'A3', 'E4'],
    ]);
    expect(BARS_PER_CHORD).toBe(2);
    expect(STEPS_PER_CHORD).toBe(STEPS_PER_BAR * 2);
  });

  it('holds each chord for its two bars and then moves on, for ever', () => {
    const cycle = STEPS_PER_CHORD * PROGRESSION.length;
    for (let step = 0; step < cycle * 3; step += 1) {
      const expected = PROGRESSION[Math.floor(step / STEPS_PER_CHORD) % PROGRESSION.length];
      expect(chordAtStep(step)).toBe(expected);
      // The same chord, one full cycle later.
      expect(chordAtStep(step + cycle)).toBe(expected);
    }
    // Nothing before the origin: the timeline starts when the audio does.
    expect(chordAtStep(-40)).toBe(PROGRESSION[0]);
  });
});

describe('no B anywhere', () => {
  it('is in no voicing, no bass note, and no tone the sea can play', () => {
    for (const chord of PROGRESSION) {
      for (const midi of chord.notes) expect(pitchClassOf(midi)).not.toBe(B);
      for (const midi of chord.scaleTones) expect(pitchClassOf(midi)).not.toBe(B);
      expect(pitchClassOf(chord.bass)).not.toBe(B);
      expect(chord.pitchClasses).not.toContain(B);
      expect(isChordTone(chord, 59)).toBe(false); // B3
      expect(isChordTone(chord, 71)).toBe(false); // B4
    }
    // The scale itself has no B, so no band can hold one either.
    for (const midi of PITCHES) expect(pitchClassOf(midi)).not.toBe(B);
    expect(isInScale(59)).toBe(false);
  });
});

describe('every chord', () => {
  it('answers with a bass note the instrument can sound, inside the scale', () => {
    for (const chord of PROGRESSION) {
      expect(isSoundablePitch(chord.bass)).toBe(true);
      expect(isChordTone(chord, chord.bass)).toBe(true);
    }
    expect(PROGRESSION.map((chord) => midiToName(chord.bass))).toEqual(['A2', 'A2', 'C3', 'G2']);
  });

  it('leaves enough in-scale tones in the bands for a whole arpeggio, ascending and distinct', () => {
    for (const chord of PROGRESSION) {
      // The arranger pulls an arpeggio's start back rather than wrapping it,
      // which it can only do while every chord has eight tones to spare.
      expect(chord.scaleTones.length).toBeGreaterThanOrEqual(ARPEGGIO_LENGTH);
      for (let i = 1; i < chord.scaleTones.length; i += 1) {
        expect(chord.scaleTones[i]).toBeGreaterThan(chord.scaleTones[i - 1]);
      }
      for (const midi of chord.scaleTones) {
        expect(PITCHES).toContain(midi);
        expect(isChordTone(chord, midi)).toBe(true);
      }
    }
  });

  it('drops the tones that are not in the scale, which is Fmaj7 losing its F', () => {
    const fmaj7 = PROGRESSION[1];
    expect(fmaj7.notes.map(midiToName)).toContain('F2');
    expect(fmaj7.scaleTones.map((midi) => pitchClassOf(midi))).not.toContain(pitchClassOf(41));
    // The pad may voice an F; nothing the sea plays ever leaves the scale.
    for (const midi of fmaj7.scaleTones) expect(isInScale(midi)).toBe(true);
  });
});
