import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createField,
  driftTarget,
  pushRadiusForSpeed,
  pushStrengthForSpeed,
  stepField,
  velocityForSpeed,
  type Note,
  type Touch,
  type Wave,
} from './field.ts';
import { LAYER_COUNT, layerIndexForBand } from './layers.ts';
import { BAND_COUNT } from './scale.ts';
import { mulberry32, seed } from './testSupport.ts';

/** Hand speeds from still to faster than any real sweep. */
const handSpeed = fc.double({ min: 0, max: 6000, noNaN: true });

const FRAME = 1 / 60;

/** Distance from where each note's spring is pulling it. */
function offsetsFromTarget(notes: readonly Note[], time: number): number[] {
  return notes.map((note) => {
    const target = driftTarget(note, time);
    return Math.hypot(note.x - target.x, note.y - target.y);
  });
}

describe('a faster sweep pushes harder and plays louder', () => {
  it('maps speed to a loudness inside 0..1 that never falls as speed rises', () => {
    fc.assert(
      fc.property(handSpeed, handSpeed, (slower, faster) => {
        for (const speed of [slower, faster]) {
          expect(velocityForSpeed(speed)).toBeGreaterThan(0);
          expect(velocityForSpeed(speed)).toBeLessThanOrEqual(1);
        }
        if (slower < faster) expect(velocityForSpeed(slower)).toBeLessThanOrEqual(velocityForSpeed(faster));
      }),
      { numRuns: 500 },
    );
  });

  it('maps speed to a push whose strength and reach never fall as speed rises', () => {
    fc.assert(
      fc.property(handSpeed, handSpeed, (slower, faster) => {
        if (slower >= faster) return;
        expect(pushStrengthForSpeed(slower)).toBeLessThanOrEqual(pushStrengthForSpeed(faster));
        expect(pushRadiusForSpeed(slower)).toBeLessThanOrEqual(pushRadiusForSpeed(faster));
      }),
      { numRuns: 500 },
    );
  });

  it('actually displaces a note further when the hand moves faster', () => {
    const displacement = (speed: number): number => {
      const notes = createField({ width: 1200, height: 800, rng: mulberry32(99) });
      const note = notes[Math.floor(notes.length / 2)];
      const wave: Wave = { id: 1, x: note.x, y: note.y + 6, speed, dirX: 0, dirY: -1 };
      for (let frame = 0; frame < 6; frame += 1) {
        stepField(notes, { dt: FRAME, time: frame * FRAME, waves: [wave], width: 1200, height: 800 });
      }
      return Math.hypot(note.x - note.homeX, note.y - note.homeY);
    };
    expect(displacement(2000)).toBeGreaterThan(displacement(200));
  });
});

describe('the field', () => {
  it('drifts back to its home spots once the hands have gone', () => {
    fc.assert(
      fc.property(seed, fc.double({ min: 200, max: 4000, noNaN: true }), (rngSeed, speed) => {
        const width = 1400;
        const height = 900;
        const notes = createField({ width, height, rng: mulberry32(rngSeed) });
        const wave: Wave = { id: 1, x: width / 2, y: height / 2, speed, dirX: 1, dirY: 0 };
        let time = 0;

        for (let frame = 0; frame < 10; frame += 1, time += FRAME) {
          stepField(notes, { dt: FRAME, time, waves: [wave], width, height });
        }
        // The sweep moved something, so there is really something to settle.
        expect(Math.max(...offsetsFromTarget(notes, time))).toBeGreaterThan(5);

        for (let frame = 0; frame < 60 * 8; frame += 1, time += FRAME) {
          stepField(notes, { dt: FRAME, time, waves: [], width, height });
        }
        // Eight seconds later, every note is home again, give or take the lag
        // of a spring chasing the slow current.
        for (const offset of offsetsFromTarget(notes, time)) {
          expect(offset).toBeLessThan(3);
        }
      }),
      { numRuns: 12 },
    );
  });

  it('keeps every note on screen, however hard and however many hands hit it', () => {
    fc.assert(
      fc.property(seed, fc.integer({ min: 1, max: 4 }), (rngSeed, handCount) => {
        const width = 900;
        const height = 600;
        const notes = createField({ width, height, rng: mulberry32(rngSeed) });

        for (let frame = 0; frame < 240; frame += 1) {
          const waves: Wave[] = Array.from({ length: handCount }, (_, hand) => ({
            id: hand,
            x: (frame * 37 + hand * 211) % width,
            y: (frame * 53 + hand * 149) % height,
            speed: 6000,
            dirX: 1,
            dirY: 0.3,
          }));
          stepField(notes, { dt: FRAME, time: frame * FRAME, waves, width, height });
        }

        for (const note of notes) {
          expect(note.x).toBeGreaterThanOrEqual(0);
          expect(note.x).toBeLessThanOrEqual(width);
          expect(note.y).toBeGreaterThanOrEqual(0);
          expect(note.y).toBeLessThanOrEqual(height);
          expect(Number.isFinite(note.x) && Number.isFinite(note.y)).toBe(true);
        }
      }),
      { numRuns: 10 },
    );
  });

  it('reports a touched note once per hand per frame, with its distance from each palm', () => {
    const width = 1000;
    const height = 700;
    const notes = createField({ width, height, rng: mulberry32(7) });
    const note = notes[120];
    const waves: Wave[] = [
      { id: 1, x: note.x, y: note.y, speed: 300, dirX: 1, dirY: 0 },
      { id: 2, x: note.x + 3, y: note.y + 4, speed: 2600, dirX: -1, dirY: 0 },
    ];

    const touches: Touch[] = [];
    stepField(notes, {
      dt: FRAME,
      time: 0,
      waves,
      width,
      height,
      onTouch: (touch) => {
        if (touch.note.id === note.id) touches.push(touch);
      },
    });

    // One touch per hand: the arranger's rules are per hand, so which hand
    // reached a note is exactly what it needs to know.
    expect(touches.map((touch) => touch.wave.id)).toEqual([1, 2]);
    expect(touches[0].distance).toBeCloseTo(0, 10);
    expect(touches[1].distance).toBeCloseTo(5, 10);
  });

  it('reports every hand that reaches a note, for any number of hands', () => {
    fc.assert(
      fc.property(seed, fc.integer({ min: 1, max: 4 }), (rngSeed, handCount) => {
        const width = 1000;
        const height = 700;
        const notes = createField({ width, height, rng: mulberry32(rngSeed) });
        const note = notes[Math.floor(notes.length / 2)];
        // Every hand sits right on the note, so every hand must report it.
        const waves: Wave[] = Array.from({ length: handCount }, (_, hand) => ({
          id: hand,
          x: note.x,
          y: note.y,
          speed: 400,
          dirX: 1,
          dirY: 0,
        }));

        const reporters: number[] = [];
        stepField(notes, {
          dt: FRAME,
          time: 0,
          waves,
          width,
          height,
          onTouch: (touch) => {
            if (touch.note.id === note.id) reporters.push(touch.wave.id);
          },
        });

        expect(reporters).toEqual(waves.map((wave) => wave.id));
      }),
      { numRuns: 20 },
    );
  });

  it('does nothing at all on a zero or backwards time step', () => {
    const notes = createField({ width: 800, height: 600, rng: mulberry32(5) });
    const before = notes.map((note) => ({ x: note.x, y: note.y }));
    const wave: Wave = { id: 1, x: 400, y: 300, speed: 3000, dirX: 1, dirY: 0 };
    for (const dt of [0, -FRAME, Number.NaN]) {
      stepField(notes, { dt, time: 1, waves: [wave], width: 800, height: 600 });
    }
    expect(notes.map((note) => ({ x: note.x, y: note.y }))).toEqual(before);
  });
});

describe('depth layers', () => {
  it('split the 16 bands evenly into four voices, bottom to top', () => {
    const counts = Array.from({ length: LAYER_COUNT }, () => 0);
    for (let band = 0; band < BAND_COUNT; band += 1) counts[layerIndexForBand(band)] += 1;
    expect(counts).toEqual([4, 4, 4, 4]);
    expect(layerIndexForBand(0)).toBe(0); // bottom of the screen: the bass
    expect(layerIndexForBand(BAND_COUNT - 1)).toBe(LAYER_COUNT - 1); // top: glass bells
  });

  it('give every note a layer that rises with its band, as its pitch does', () => {
    fc.assert(
      fc.property(seed, (rngSeed) => {
        const notes = createField({ width: 1000, height: 700, rng: mulberry32(rngSeed) });
        for (const note of notes) {
          expect(note.layerIndex).toBe(layerIndexForBand(note.bandIndex));
          expect(note.layerIndex).toBeGreaterThanOrEqual(0);
          expect(note.layerIndex).toBeLessThan(LAYER_COUNT);
        }
        const ascending = [...notes].sort((a, b) => a.bandIndex - b.bandIndex);
        for (let i = 1; i < ascending.length; i += 1) {
          expect(ascending[i].midi).toBeGreaterThanOrEqual(ascending[i - 1].midi);
          expect(ascending[i].layerIndex).toBeGreaterThanOrEqual(ascending[i - 1].layerIndex);
          expect(ascending[i].radius).toBeLessThanOrEqual(ascending[i - 1].radius);
        }
      }),
      { numRuns: 20 },
    );
  });
});
