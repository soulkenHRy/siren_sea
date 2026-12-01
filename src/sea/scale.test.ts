import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { bandCenterY, createField, radiusForBand } from './field.ts';
import {
  BAND_COUNT,
  HIGHEST_MIDI,
  LOWEST_MIDI,
  PITCHES,
  SCALE_PITCH_CLASSES,
  isInRange,
  isInScale,
  isPlayablePitch,
  midiToFreq,
  midiToName,
} from './scale.ts';
import { mulberry32, screenSize, seed } from './testSupport.ts';

/** Populations from an empty sea to three times the usual one. */
const noteCount = fc.integer({ min: 0, max: 600 });

/** Well outside the instrument's range, in both directions. */
const anyMidi = fc.integer({ min: -40, max: 160 });

describe('the scale', () => {
  it('is A minor pentatonic across exactly three octaves, A2 to A5', () => {
    expect(PITCHES.map(midiToName)).toEqual([
      'A2', 'C3', 'D3', 'E3', 'G3', 'A3',
      'C4', 'D4', 'E4', 'G4', 'A4',
      'C5', 'D5', 'E5', 'G5', 'A5',
    ]);
    expect(BAND_COUNT).toBe(16);
    expect(PITCHES[0]).toBe(LOWEST_MIDI);
    expect(PITCHES[BAND_COUNT - 1]).toBe(HIGHEST_MIDI);
    expect(midiToFreq(69)).toBeCloseTo(440, 10);
  });

  it('accepts a pitch only when it is both in the scale and in range', () => {
    fc.assert(
      fc.property(anyMidi, (midi) => {
        expect(isInScale(midi)).toBe(SCALE_PITCH_CLASSES.includes(((midi % 12) + 12) % 12));
        expect(isInRange(midi)).toBe(midi >= LOWEST_MIDI && midi <= HIGHEST_MIDI);
        expect(isPlayablePitch(midi)).toBe(PITCHES.includes(midi));
      }),
      { numRuns: 500 },
    );
  });
});

describe('every note in the sea', () => {
  it('has a pitch in the scale and in range, whatever the window and population', () => {
    fc.assert(
      fc.property(screenSize, noteCount, seed, (screen, count, rngSeed) => {
        const notes = createField({ ...screen, count, rng: mulberry32(rngSeed) });
        for (const note of notes) {
          expect(isInScale(note.midi)).toBe(true);
          expect(isInRange(note.midi)).toBe(true);
          expect(note.freq).toBeCloseTo(midiToFreq(note.midi), 9);
          expect(note.freq).toBeGreaterThanOrEqual(midiToFreq(LOWEST_MIDI));
          expect(note.freq).toBeLessThanOrEqual(midiToFreq(HIGHEST_MIDI));
        }
      }),
      { numRuns: 200 },
    );
  });

  it('fills every band, and the requested number of notes, as evenly as it can', () => {
    fc.assert(
      fc.property(screenSize, fc.integer({ min: 64, max: 600 }), seed, (screen, count, rngSeed) => {
        const notes = createField({ ...screen, count, rng: mulberry32(rngSeed) });
        expect(notes).toHaveLength(count);

        const populations = Array.from({ length: BAND_COUNT }, (_, band) =>
          notes.filter((note) => note.bandIndex === band).length,
        );
        expect(Math.min(...populations)).toBeGreaterThan(0);
        expect(Math.max(...populations) - Math.min(...populations)).toBeLessThanOrEqual(1);
      }),
      { numRuns: 100 },
    );
  });

  it('starts inside the window, with low notes below high ones', () => {
    fc.assert(
      fc.property(screenSize, seed, (screen, rngSeed) => {
        const notes = createField({ ...screen, rng: mulberry32(rngSeed) });
        for (const note of notes) {
          expect(note.x).toBeGreaterThanOrEqual(0);
          expect(note.x).toBeLessThanOrEqual(screen.width);
          expect(note.y).toBeGreaterThanOrEqual(0);
          expect(note.y).toBeLessThanOrEqual(screen.height);
        }
        // Canvas y grows downwards, so a lower pitch must sit at a larger y.
        for (let band = 1; band < BAND_COUNT; band += 1) {
          expect(bandCenterY(band, screen.height)).toBeLessThan(bandCenterY(band - 1, screen.height));
        }
      }),
      { numRuns: 100 },
    );
  });

  it('is sized by pitch: big slow orbs low down, small sparks up top', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: BAND_COUNT - 1 }), (band) => {
        expect(radiusForBand(band)).toBeLessThan(radiusForBand(band - 1));
      }),
    );
  });
});
