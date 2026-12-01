import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SIXTEENTH, isOnGrid } from './grid.ts';
import {
  DEFAULT_COOLDOWN,
  MAX_NOTES_PER_TICK,
  NoteScheduler,
  type ScheduledNote,
  type SchedulerOptions,
} from './scheduler.ts';
import { requestBurst, toTimeline } from './testSupport.ts';

const schedulerOptions = fc.record({
  cooldown: fc.double({ min: 0.05, max: 1.5, noNaN: true }),
  maxNotesPerTick: fc.integer({ min: 1, max: 8 }),
});

interface Request {
  readonly noteId: number;
  readonly time: number;
  readonly velocity: number;
}

function accepted(requests: readonly Request[], options?: SchedulerOptions): ScheduledNote[] {
  const scheduler = new NoteScheduler(options);
  const played: ScheduledNote[] = [];
  for (const request of requests) {
    const slot = scheduler.request(request.noteId, request.time, request.velocity);
    if (slot !== null) played.push(slot);
  }
  return played;
}

/** Each note's soundings, in the order they were accepted. */
function byNote(notes: readonly ScheduledNote[]): Map<number, number[]> {
  const times = new Map<number, number[]>();
  for (const note of notes) {
    const existing = times.get(note.noteId);
    if (existing === undefined) times.set(note.noteId, [note.time]);
    else existing.push(note.time);
  }
  return times;
}

describe('a note never replays inside its cooldown', () => {
  it('holds for any sweep, at any cooldown', () => {
    fc.assert(
      fc.property(requestBurst, schedulerOptions, (burst, options) => {
        for (const times of byNote(accepted(toTimeline(burst), options)).values()) {
          for (let i = 1; i < times.length; i += 1) {
            expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(options.cooldown - 1e-9);
          }
        }
      }),
      { numRuns: 300 },
    );
  });

  it('holds even when requests arrive out of order', () => {
    const outOfOrder = fc.array(
      fc.record({
        noteId: fc.integer({ min: 0, max: 6 }),
        time: fc.double({ min: 0, max: 20, noNaN: true }),
        velocity: fc.double({ min: 0, max: 1, noNaN: true }),
      }),
      { maxLength: 300 },
    );
    fc.assert(
      fc.property(outOfOrder, (requests) => {
        for (const times of byNote(accepted(requests)).values()) {
          for (let i = 1; i < times.length; i += 1) {
            expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(DEFAULT_COOLDOWN - 1e-9);
          }
        }
      }),
      { numRuns: 300 },
    );
  });

  it('reports the wait that is left, and clears it once the wait is over', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 100, noNaN: true }), fc.double({ min: 0, max: 2, noNaN: true }), (time, wait) => {
        const scheduler = new NoteScheduler();
        const slot = scheduler.request(7, time);
        expect(slot).not.toBeNull();
        const later = (slot as ScheduledNote).time + wait;
        expect(scheduler.cooldownRemaining(7, later)).toBeCloseTo(Math.max(0, DEFAULT_COOLDOWN - wait), 9);
        expect(scheduler.isReady(7, later)).toBe(wait >= DEFAULT_COOLDOWN);
      }),
      { numRuns: 300 },
    );
  });

  it('lets a note back in on the first grid point after its cooldown', () => {
    const scheduler = new NoteScheduler({ cooldown: 0.32 });
    const first = scheduler.request(3, 0);
    expect(first?.time).toBe(0);
    // A 0.32s cooldown on a 0.1667s grid: step 1 at 0.167s is too soon, and
    // step 2 at 0.333s is the first one far enough away.
    expect(scheduler.request(3, 0.16)).toBeNull();
    const second = scheduler.request(3, 0.2);
    expect(second?.step).toBe(2);
    expect((second as ScheduledNote).time - (first as ScheduledNote).time).toBeGreaterThanOrEqual(0.32);
  });
});

describe('a tick never holds more than four notes', () => {
  it('holds for any sweep, at any cap', () => {
    fc.assert(
      fc.property(requestBurst, schedulerOptions, (burst, options) => {
        const load = new Map<number, number>();
        for (const note of accepted(toTimeline(burst), options)) {
          load.set(note.step, (load.get(note.step) ?? 0) + 1);
        }
        for (const count of load.values()) {
          expect(count).toBeLessThanOrEqual(options.maxNotesPerTick);
        }
      }),
      { numRuns: 300 },
    );
  });

  it('holds in the worst case: every note of the sea struck in one instant', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 199 }), { minLength: 1, maxLength: 800 }),
        fc.double({ min: 0, max: 30, noNaN: true }),
        (noteIds, instant) => {
          const played = accepted(noteIds.map((noteId) => ({ noteId, time: instant, velocity: 1 })));
          expect(played.length).toBeLessThanOrEqual(MAX_NOTES_PER_TICK);
          expect(new Set(played.map((note) => note.step)).size).toBeLessThanOrEqual(1);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('counts the load it has committed to a tick', () => {
    const scheduler = new NoteScheduler();
    const slots = [0, 1, 2, 3, 4, 5].map((noteId) => scheduler.request(noteId, 1));
    const played = slots.filter((slot): slot is ScheduledNote => slot !== null);
    expect(played).toHaveLength(MAX_NOTES_PER_TICK);
    expect(scheduler.loadAt(played[0].step)).toBe(MAX_NOTES_PER_TICK);
    expect(scheduler.rejectionReason).toBe('tick-full');
  });
});

describe('everything that sounds', () => {
  it('sounds on the grid, at or just after the moment it was asked for', () => {
    fc.assert(
      fc.property(requestBurst, (burst) => {
        const scheduler = new NoteScheduler();
        for (const request of toTimeline(burst)) {
          const slot = scheduler.request(request.noteId, request.time, request.velocity);
          if (slot === null) continue;
          expect(isOnGrid(slot.time)).toBe(true);
          expect(slot.time).toBe(slot.step * SIXTEENTH);
          expect(slot.time).toBeGreaterThanOrEqual(request.time - 1e-6);
          expect(slot.time - request.time).toBeLessThan(SIXTEENTH + 1e-6);
        }
      }),
      { numRuns: 300 },
    );
  });

  it('carries a loudness inside 0..1, whatever the gesture reported', () => {
    fc.assert(
      fc.property(fc.double({ min: -50, max: 50, noNaN: true }), (velocity) => {
        const slot = new NoteScheduler().request(1, 0, velocity);
        expect(slot?.velocity).toBe(Math.min(1, Math.max(0, velocity)));
      }),
      { numRuns: 300 },
    );
  });
});
