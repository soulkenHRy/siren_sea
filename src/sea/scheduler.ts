/**
 * The gatekeeper between gesture and sound.
 *
 * A fast sweep touches dozens of notes in a single frame. This turns that spray
 * of requests into something musical by enforcing three rules:
 *
 * 1. every accepted note sounds on a 16th-note grid point;
 * 2. a note cannot sound again until its cooldown has passed;
 * 3. no more than `MAX_NOTES_PER_TICK` notes share one grid point.
 *
 * Requests that break rule 2 or 3 are dropped rather than delayed, so a frantic
 * sweep thins out instead of piling into a cluster that arrives late.
 */

import { SIXTEENTH, quantize } from './grid.ts';

/** Shortest gap between two soundings of the same note, in seconds. */
export const DEFAULT_COOLDOWN = 0.32;

/** Hard cap on how many notes may land on one grid point. */
export const MAX_NOTES_PER_TICK = 4;

/** How many past steps of bookkeeping to keep before forgetting them. */
const STEP_HISTORY = 256;

export interface SchedulerOptions {
  readonly cooldown?: number;
  readonly maxNotesPerTick?: number;
  readonly stepSeconds?: number;
}

/** An accepted request: which note sounds, and exactly when. */
export interface ScheduledNote {
  readonly noteId: number;
  /** 16th-note step the note sounds on. */
  readonly step: number;
  /** On-grid time in seconds since the timeline origin. */
  readonly time: number;
  /** Loudness 0..1, carried over from how fast the hand was moving. */
  readonly velocity: number;
}

export type RejectionReason = 'cooldown' | 'tick-full';

export class NoteScheduler {
  readonly cooldown: number;
  readonly maxNotesPerTick: number;
  readonly stepSeconds: number;

  /** The on-grid time each note was last scheduled to sound. */
  private readonly lastPlayTime = new Map<number, number>();
  /** How many notes are already committed to each step. */
  private readonly loadPerStep = new Map<number, number>();
  private lastRejection: RejectionReason | null = null;

  constructor(options: SchedulerOptions = {}) {
    this.cooldown = options.cooldown ?? DEFAULT_COOLDOWN;
    this.maxNotesPerTick = options.maxNotesPerTick ?? MAX_NOTES_PER_TICK;
    this.stepSeconds = options.stepSeconds ?? SIXTEENTH;
  }

  /**
   * Asks to sound `noteId` as soon after `time` as the rules allow.
   * Returns the committed grid slot, or null when the request is dropped.
   */
  request(noteId: number, time: number, velocity = 1): ScheduledNote | null {
    const { step, time: playTime } = quantize(Math.max(0, time), this.stepSeconds);

    const previous = this.lastPlayTime.get(noteId);
    if (previous !== undefined && playTime - previous < this.cooldown) {
      this.lastRejection = 'cooldown';
      return null;
    }

    const load = this.loadPerStep.get(step) ?? 0;
    if (load >= this.maxNotesPerTick) {
      this.lastRejection = 'tick-full';
      return null;
    }

    this.lastPlayTime.set(noteId, playTime);
    this.loadPerStep.set(step, load + 1);
    this.lastRejection = null;
    this.forgetStepsBefore(step - STEP_HISTORY);

    return { noteId, step, time: playTime, velocity: Math.min(1, Math.max(0, velocity)) };
  }

  /** Why the last request was dropped, or null when it was accepted. */
  get rejectionReason(): RejectionReason | null {
    return this.lastRejection;
  }

  /** Seconds until `noteId` may sound again, measured from `time`. */
  cooldownRemaining(noteId: number, time: number): number {
    const previous = this.lastPlayTime.get(noteId);
    if (previous === undefined) return 0;
    return Math.max(0, this.cooldown - (time - previous));
  }

  /** True when `noteId` is free to sound at `time`. */
  isReady(noteId: number, time: number): boolean {
    return this.cooldownRemaining(noteId, time) <= 0;
  }

  /** How many notes are committed to a step. */
  loadAt(step: number): number {
    return this.loadPerStep.get(step) ?? 0;
  }

  private forgetStepsBefore(step: number): void {
    if (step <= 0) return;
    for (const key of this.loadPerStep.keys()) {
      if (key < step) this.loadPerStep.delete(key);
    }
  }
}
