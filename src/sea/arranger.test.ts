import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  ARPEGGIO_LENGTH,
  ARPEGGIO_TAPER,
  Arranger,
  BREATH_EIGHTHS,
  FORGET_AFTER,
  HARMONY_LEVEL,
  HARMONY_SCALE_STEPS,
  HARMONY_SPEED,
  MAX_MELODY_LEAP,
  SWEEP_COOLDOWN,
  SWEEP_SPEED,
  type HandTouches,
  type SoundEvent,
} from './arranger.ts';
import { chordAtStep, isChordTone } from './chords.ts';
import {
  EIGHTH,
  SIXTEENTH,
  STEPS_PER_EIGHTH,
  beatIndex,
  isEighthStep,
  isOnGrid,
  isQuarterBeat,
  isStrongBeat,
} from './grid.ts';
import { BASS_LAYER, BELL_LAYER, HARP_LAYER, LAYER_COUNT, layerIndexForBand } from './layers.ts';
import { BAND_COUNT, PITCHES, isSoundablePitch, pitchClassOf, scaleStepsBelow } from './scale.ts';
import {
  arrangeSession,
  playedBy,
  playedNotes,
  session,
  type ArrangedFrame,
  type SessionFrame,
} from './testSupport.ts';

/** B: the one pitch class that must never sound. */
const B = 11;

/** Hand ids a generated session can produce. */
const HAND_IDS = [0, 1, 2, 3];

/** The notes a hand could have chosen from, as `sing` narrows them. */
function melodyCandidates(hand: HandTouches): HandTouches['touches'] {
  return hand.touches.filter((touch) => layerIndexForBand(touch.bandIndex) !== BASS_LAYER);
}

/** The run of arpeggio notes a single frame emitted for one hand. */
function arpeggioRuns(frames: readonly ArrangedFrame[], handId: number): SoundEvent[][] {
  return frames
    .map((frame) => frame.events.filter((event) => event.handId === handId && event.kind === 'arpeggio'))
    .filter((run) => run.length > 0);
}

/** A hand holding one note still, frame after frame: the simplest thing to play. */
function holdingOneNote(options: {
  readonly bandIndex: number;
  readonly speed: number;
  readonly frames: number;
}): SessionFrame[] {
  const hand: HandTouches = {
    handId: 0,
    speed: options.speed,
    dirY: 0,
    touches: [{ noteId: 42, bandIndex: options.bandIndex, midi: PITCHES[options.bandIndex], distance: 5 }],
  };
  return Array.from({ length: options.frames }, () => ({ gap: 1 / 60, hands: [hand] }));
}

describe('every note the sea plays', () => {
  it('is in A minor pentatonic, inside the range, and is never a B', () => {
    fc.assert(
      fc.property(session, (frames) => {
        for (const event of playedNotes(arrangeSession(frames))) {
          expect(isSoundablePitch(event.midi)).toBe(true);
          expect(pitchClassOf(event.midi)).not.toBe(B);
        }
      }),
      { numRuns: 300 },
    );
  });

  it('sounds on the grid, at a sane loudness, through one of the four voices', () => {
    fc.assert(
      fc.property(session, (frames) => {
        for (const event of playedNotes(arrangeSession(frames))) {
          expect(Number.isInteger(event.step)).toBe(true);
          expect(event.step).toBeGreaterThanOrEqual(0);
          expect(event.time).toBe(event.step * SIXTEENTH);
          expect(isOnGrid(event.time)).toBe(true);
          expect(event.velocity).toBeGreaterThan(0);
          expect(event.velocity).toBeLessThanOrEqual(1);
          expect(Number.isInteger(event.layerIndex)).toBe(true);
          expect(event.layerIndex).toBeGreaterThanOrEqual(0);
          expect(event.layerIndex).toBeLessThan(LAYER_COUNT);
        }
      }),
      { numRuns: 300 },
    );
  });

  it('never sounds before the moment it was decided on', () => {
    fc.assert(
      fc.property(session, (frames) => {
        for (const frame of arrangeSession(frames)) {
          for (const event of frame.events) {
            expect(event.time).toBeGreaterThanOrEqual(frame.now - 1e-9);
            // Only an arpeggio reaches further ahead than the eighth it starts on.
            if (event.kind !== 'arpeggio') expect(event.time - frame.now).toBeLessThan(EIGHTH + 1e-9);
          }
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe('the melody', () => {
  it('gives one hand at most one note per eighth, and never between eighths', () => {
    fc.assert(
      fc.property(session, (frames) => {
        const played = new Set<string>();
        for (const event of playedNotes(arrangeSession(frames))) {
          if (event.kind !== 'melody') continue;
          expect(isEighthStep(event.step)).toBe(true);
          const slot = `${event.handId}@${event.step}`;
          expect(played.has(slot)).toBe(false);
          played.add(slot);
        }
      }),
      { numRuns: 300 },
    );
  });

  it('plays a chord tone on beats 1 and 3 whenever the hand was touching one', () => {
    fc.assert(
      fc.property(session, (frames) => {
        for (const frame of arrangeSession(frames)) {
          for (const event of frame.events) {
            if (event.kind !== 'melody' || !isStrongBeat(event.step)) continue;
            const hand = frame.hands.find((candidate) => candidate.handId === event.handId);
            expect(hand).toBeDefined();
            const chord = chordAtStep(event.step);
            const reached = melodyCandidates(hand as HandTouches);
            if (!reached.some((touch) => isChordTone(chord, touch.midi))) continue;
            expect(isChordTone(chord, event.midi)).toBe(true);
          }
        }
      }),
      { numRuns: 400 },
    );
  });

  it('never leaps more than seven semitones, except after an arpeggio or a hand it has forgotten', () => {
    fc.assert(
      fc.property(session, (frames) => {
        /** Each hand's previous melody pitch, as far as the arranger still remembers it. */
        const previous = new Map<number, number | null>();
        const lastSeen = new Map<number, number>();

        for (const frame of arrangeSession(frames)) {
          for (const handId of HAND_IDS) {
            if (frame.hands.some((hand) => hand.handId === handId)) {
              lastSeen.set(handId, frame.now);
              continue;
            }
            // A hand missing for `FORGET_AFTER` is dropped, pitch memory and all,
            // so the first note after a dropout that long may land anywhere. The
            // margin keeps the claim off the exact boundary, where whether the
            // hand survived comes down to the last bit of a float.
            const away = frame.now - (lastSeen.get(handId) ?? -Infinity);
            if (away > FORGET_AFTER - 1e-6) previous.set(handId, null);
          }

          for (const event of frame.events) {
            // A sweep ends wherever it ends, so it clears what came before it.
            if (event.kind === 'arpeggio') previous.set(event.handId, null);
            if (event.kind !== 'melody') continue;
            const before = previous.get(event.handId) ?? null;
            if (before !== null) expect(Math.abs(event.midi - before)).toBeLessThanOrEqual(MAX_MELODY_LEAP);
            previous.set(event.handId, event.midi);
          }
        }
      }),
      { numRuns: 400 },
    );
  });

  it('holds a blinking hand to the leap rule, however long the frame gaps are', () => {
    // The exemption above is for hands the arranger has let go of. A hand that
    // keeps being seen is still bound by the rule, even across a long gap
    // between frames, which is what stops the exemption swallowing the property.
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 1 / 120, max: 3, noNaN: true }), { minLength: 2, maxLength: 60 }),
        fc.array(fc.integer({ min: 0, max: BAND_COUNT - 1 }), { minLength: 2, maxLength: 60 }),
        (gaps, bands) => {
          const frames: SessionFrame[] = gaps.map((gap, index) => ({
            gap,
            hands: [
              {
                handId: 0,
                speed: 200,
                dirY: 0,
                touches: [
                  {
                    noteId: index,
                    bandIndex: bands[index % bands.length],
                    midi: PITCHES[bands[index % bands.length]],
                    distance: 3,
                  },
                ],
              },
            ],
          }));

          let previous: number | null = null;
          for (const event of playedBy(arrangeSession(frames), 0)) {
            if (event.kind === 'arpeggio') previous = null;
            if (event.kind !== 'melody') continue;
            if (previous !== null) expect(Math.abs(event.midi - previous)).toBeLessThanOrEqual(MAX_MELODY_LEAP);
            previous = event.midi;
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('closes a wide jump by octave, keeping the pitch class the hand reached for', () => {
    // A hand hopping between two notes three octaves apart: A2 and A5 are both
    // A, so the second note comes back to the octave beside the first.
    const low: HandTouches = {
      handId: 0,
      speed: 300,
      dirY: 0,
      touches: [{ noteId: 1, bandIndex: 4, midi: PITCHES[4], distance: 1 }], // G3
    };
    const high: HandTouches = {
      handId: 0,
      speed: 300,
      dirY: 0,
      touches: [{ noteId: 2, bandIndex: 15, midi: PITCHES[15], distance: 1 }], // A5
    };
    const frames: SessionFrame[] = [];
    for (let i = 0; i < 120; i += 1) frames.push({ gap: 1 / 60, hands: [i < 60 ? low : high] });

    const melody = playedBy(arrangeSession(frames), 0, 'melody');
    expect(melody.length).toBeGreaterThanOrEqual(4);
    expect(melody[0].midi).toBe(PITCHES[4]); // G3, what the hand was holding
    const after = melody[melody.length - 1];
    expect(pitchClassOf(after.midi)).toBe(pitchClassOf(PITCHES[15]));
    expect(after.midi).toBe(57); // A3, beside the G3 it came from, not A5
  });
});

describe('a sweep', () => {
  it('runs eight chord tones up or down, on consecutive sixteenths, each 12% quieter', () => {
    fc.assert(
      fc.property(session, (frames) => {
        const arranged = arrangeSession(frames);
        for (const frame of arranged) {
          for (const hand of frame.hands) {
            const run = frame.events.filter((event) => event.handId === hand.handId && event.kind === 'arpeggio');
            if (run.length === 0) continue;

            expect(run).toHaveLength(ARPEGGIO_LENGTH);
            const chord = chordAtStep(run[0].step);
            const ascending = !(hand.dirY > 0);
            for (let i = 0; i < run.length; i += 1) {
              expect(run[i].step).toBe(run[0].step + i);
              expect(run[i].layerIndex).toBe(HARP_LAYER);
              // Every note of the run belongs to the chord it began on.
              expect(chord.scaleTones).toContain(run[i].midi);
              expect(isChordTone(chord, run[i].midi)).toBe(true);
              if (i === 0) continue;
              expect(run[i].velocity / run[i - 1].velocity).toBeCloseTo(ARPEGGIO_TAPER, 9);
              // It travels the way the hand does, and never doubles back.
              if (ascending) expect(run[i].midi).toBeGreaterThan(run[i - 1].midi);
              else expect(run[i].midi).toBeLessThan(run[i - 1].midi);
            }
          }
        }
      }),
      { numRuns: 400 },
    );
  });

  it('comes at most once every 1.3 seconds per hand, and never over its own tail', () => {
    fc.assert(
      fc.property(session, (frames) => {
        const arranged = arrangeSession(frames);
        for (const handId of HAND_IDS) {
          const runs = arpeggioRuns(arranged, handId);
          const starts = arranged
            .filter((frame) => frame.events.some((event) => event.handId === handId && event.kind === 'arpeggio'))
            .map((frame) => frame.now);
          for (let i = 1; i < starts.length; i += 1) {
            expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(SWEEP_COOLDOWN - 1e-9);
          }
          for (let i = 1; i < runs.length; i += 1) {
            const previousEnd = runs[i - 1][ARPEGGIO_LENGTH - 1].step;
            expect(runs[i][0].step).toBeGreaterThan(previousEnd);
          }
        }
      }),
      { numRuns: 300 },
    );
  });

  it('silences that hand\u2019s melody until its last note has gone', () => {
    fc.assert(
      fc.property(session, (frames) => {
        const arranged = arrangeSession(frames);
        for (const handId of HAND_IDS) {
          const runs = arpeggioRuns(arranged, handId);
          const melody = playedBy(arranged, handId, 'melody');
          for (const run of runs) {
            const first = run[0].step;
            const last = run[ARPEGGIO_LENGTH - 1].step;
            for (const note of melody) {
              expect(note.step >= first && note.step <= last).toBe(false);
            }
          }
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe('the harmony', () => {
  it('follows a melody note two scale steps below at 45%, only when the hand is moving', () => {
    fc.assert(
      fc.property(session, (frames) => {
        for (const frame of arrangeSession(frames)) {
          for (const event of frame.events) {
            if (event.kind !== 'harmony') continue;
            const hand = frame.hands.find((candidate) => candidate.handId === event.handId);
            expect(hand?.speed).toBeGreaterThan(HARMONY_SPEED);
            const melody = frame.events.find(
              (other) => other.kind === 'melody' && other.handId === event.handId && other.step === event.step,
            );
            expect(melody).toBeDefined();
            const below = scaleStepsBelow((melody as SoundEvent).midi, HARMONY_SCALE_STEPS);
            expect(event.midi).toBe(below);
            expect(event.velocity).toBeCloseTo((melody as SoundEvent).velocity * HARMONY_LEVEL, 9);
            // One sound, so it speaks with the same voice as the note it shadows.
            expect(event.layerIndex).toBe((melody as SoundEvent).layerIndex);
          }
        }
      }),
      { numRuns: 400 },
    );
  });

  it('is dropped rather than squeezed off the bottom of the range', () => {
    fc.assert(
      fc.property(session, (frames) => {
        for (const event of playedNotes(arrangeSession(frames))) {
          if (event.kind !== 'harmony') continue;
          expect(PITCHES.indexOf(event.midi)).toBeGreaterThanOrEqual(0);
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe('the sea floor', () => {
  it('answers the chord on the beat, once a beat, and never with its own pitch', () => {
    fc.assert(
      fc.property(session, (frames) => {
        const beats = new Set<number>();
        for (const event of playedNotes(arrangeSession(frames))) {
          if (event.kind !== 'bass') continue;
          expect(isQuarterBeat(event.step)).toBe(true);
          expect(event.midi).toBe(chordAtStep(event.step).bass);
          expect(event.layerIndex).toBe(BASS_LAYER);
          expect(beats.has(beatIndex(event.step))).toBe(false);
          beats.add(beatIndex(event.step));
        }
      }),
      { numRuns: 300 },
    );
  });

  it('plays no melody of its own, whatever a hand does down there', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 3 }), fc.double({ min: 1, max: 1400, noNaN: true }), (band, speed) => {
        const played = playedNotes(arrangeSession(holdingOneNote({ bandIndex: band, speed, frames: 400 })));
        expect(played.length).toBeGreaterThan(0);
        for (const event of played) expect(event.kind).toBe('bass');
      }),
      { numRuns: 60 },
    );
  });
});

describe('the shallows', () => {
  it('ring off the beat only, and at most once a beat', () => {
    fc.assert(
      fc.property(session, (frames) => {
        const beats = new Set<number>();
        for (const event of playedNotes(arrangeSession(frames))) {
          if (event.kind !== 'melody' || event.layerIndex !== BELL_LAYER) continue;
          expect(isQuarterBeat(event.step)).toBe(false);
          expect(beats.has(beatIndex(event.step))).toBe(false);
          beats.add(beatIndex(event.step));
        }
      }),
      { numRuns: 400 },
    );
  });

  it('fall silent on the beat rather than substituting a note the hand did not reach', () => {
    fc.assert(
      fc.property(fc.integer({ min: 12, max: 15 }), fc.double({ min: 1, max: 1400, noNaN: true }), (band, speed) => {
        const steps = playedBy(arrangeSession(holdingOneNote({ bandIndex: band, speed, frames: 400 })), 0, 'melody')
          .map((event) => event.step);
        expect(steps.length).toBeGreaterThan(0);
        for (const step of steps) expect(isQuarterBeat(step)).toBe(false);
      }),
      { numRuns: 60 },
    );
  });
});

describe('breathing', () => {
  it('skips one eighth after two bars of unbroken playing, then starts counting again', () => {
    fc.assert(
      fc.property(
        // A band between the floor and the shallows, so nothing else can
        // interrupt: no bass instead of a pitch, no bell held back off the beat.
        fc.integer({ min: 4, max: 11 }),
        fc.double({ min: 1, max: SWEEP_SPEED - 1, noNaN: true }),
        (band, speed) => {
          const steps = playedBy(arrangeSession(holdingOneNote({ bandIndex: band, speed, frames: 1200 })), 0, 'melody')
            .map((event) => event.step);
          expect(steps.length).toBeGreaterThan(BREATH_EIGHTHS * 2);

          let run = 1;
          for (let i = 1; i < steps.length; i += 1) {
            const gap = steps[i] - steps[i - 1];
            if (run === BREATH_EIGHTHS) {
              // One eighth missed, which is a gap of two eighths.
              expect(gap).toBe(STEPS_PER_EIGHTH * 2);
              run = 1;
            } else {
              expect(gap).toBe(STEPS_PER_EIGHTH);
              run += 1;
            }
          }
          // Two bars of eighths really were played before the first breath.
          expect(steps.length).toBeGreaterThanOrEqual(BREATH_EIGHTHS);
        },
      ),
      { numRuns: 40 },
    );
  });
});

describe('the arranger itself', () => {
  it('forgets hands that have gone, so its memory never accumulates', () => {
    fc.assert(
      fc.property(session, (frames) => {
        const arranger = new Arranger();
        const arranged = arrangeSession(frames, arranger);
        const last = arranged[arranged.length - 1].now;
        // Long enough that no vanished hand's sweep could still matter.
        arranger.arrange([], last + SWEEP_COOLDOWN + 1);
        expect(arranger.tracked).toBe(0);
      }),
      { numRuns: 200 },
    );
  });

  it('gives a hand that blinks no second go at the eighth it already played', () => {
    // Tracking drops a hand for a frame now and then. Forgetting it that fast
    // handed it a clean slate, and the eighth it had played was played again.
    const arranger = new Arranger();
    const hand: HandTouches = {
      handId: 0,
      speed: 300,
      dirY: 0,
      touches: [{ noteId: 1, bandIndex: 6, midi: PITCHES[6], distance: 2 }],
    };
    const played = [
      ...arranger.arrange([hand], 0.02),
      ...arranger.arrange([], 0.03),
      ...arranger.arrange([hand], 0.04),
      ...arranger.arrange([], 0.05),
      ...arranger.arrange([hand], 0.06),
    ];
    expect(played.filter((event) => event.kind === 'melody')).toHaveLength(1);
  });

  it('survives a hostile frame: no hands, no touches, and times that make no sense', () => {
    const arranger = new Arranger();
    const hand: HandTouches = {
      handId: 0,
      speed: Number.NaN,
      dirY: Number.NaN,
      touches: [{ noteId: 0, bandIndex: 7, midi: PITCHES[7], distance: Number.NaN }],
    };
    for (const now of [0, -5, Number.NaN, Infinity, -Infinity, 1e21, 2]) {
      for (const event of arranger.arrange([hand], now)) {
        expect(isSoundablePitch(event.midi)).toBe(true);
        expect(isOnGrid(event.time)).toBe(true);
        expect(Number.isFinite(event.velocity)).toBe(true);
      }
    }
    // Touches that name a band or a pitch the sea does not have are ignored.
    const nonsense: HandTouches = {
      handId: 1,
      speed: 400,
      dirY: 0,
      touches: [
        { noteId: 0, bandIndex: 99, midi: 400, distance: 1 },
        { noteId: 1, bandIndex: -3, midi: 59, distance: 1 },
        { noteId: 2, bandIndex: 6, midi: 61, distance: 1 },
      ],
    };
    expect(arranger.arrange([nonsense], 10)).toEqual([]);
  });
});
