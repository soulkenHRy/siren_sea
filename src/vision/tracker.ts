import { SpeedEstimator } from './speed.ts';
import type { Hand, Point, Size } from './types.ts';

/** A hand found in one frame, already in screen coordinates. */
export interface Detection {
  readonly palm: Point;
  readonly indexTip: Point;
}

export interface TrackerOptions {
  /** How far a palm may move between sightings and keep its id, as a fraction of the screen diagonal. */
  readonly maxJump?: number;
  /** How long a hand that disappeared keeps its id, in milliseconds. */
  readonly keepLostMs?: number;
  /** Time constant for speed smoothing, in milliseconds. */
  readonly speedSmoothingMs?: number;
}

interface Track {
  readonly id: number;
  readonly speed: SpeedEstimator;
  palm: Point;
  lastSeen: number;
}

/**
 * Gives hands stable ids across frames and measures their speed.
 *
 * Detectors such as MediaPipe report hands in no particular order, so every frame the
 * detections are matched to known hands by palm distance, closest pairs first. A hand
 * that goes missing keeps its id for a short while, so a brief dropout (motion blur,
 * hands overlapping) doesn't turn it into a new hand.
 */
export class HandTracker {
  private tracks: Track[] = [];
  private nextId = 1;
  private readonly maxJump: number;
  private readonly keepLostMs: number;
  private readonly speedSmoothingMs: number | undefined;

  constructor(options: TrackerOptions = {}) {
    this.maxJump = options.maxJump ?? 0.25;
    // Long enough to ride out a couple of dropped frames, short enough that a hand which
    // really left doesn't hand its id to the next hand entering the same area.
    this.keepLostMs = options.keepLostMs ?? 400;
    this.speedSmoothingMs = options.speedSmoothingMs;
  }

  /** Takes this frame's detections (in any order) and returns the hands, sorted by id. */
  update(detections: readonly Detection[], time: number, screen: Size): Hand[] {
    const maxDistance = this.maxJump * Math.hypot(screen.width, screen.height);

    // Every known-hand/detection pair close enough to be the same hand, closest first.
    const pairs: { track: Track; detection: number; distance: number }[] = [];
    for (const track of this.tracks) {
      detections.forEach((detection, index) => {
        const distance = Math.hypot(detection.palm.x - track.palm.x, detection.palm.y - track.palm.y);
        if (distance <= maxDistance) pairs.push({ track, detection: index, distance });
      });
    }
    pairs.sort((a, b) => a.distance - b.distance);

    const matched = new Map<number, Track>();
    const claimed = new Set<Track>();
    for (const { track, detection } of pairs) {
      if (matched.has(detection) || claimed.has(track)) continue;
      matched.set(detection, track);
      claimed.add(track);
    }

    // Forget hands that have been missing for too long.
    this.tracks = this.tracks.filter((track) => claimed.has(track) || time - track.lastSeen <= this.keepLostMs);

    const hands = detections.map((detection, index): Hand => {
      let track = matched.get(index);
      if (track === undefined) {
        track = { id: this.nextId++, speed: new SpeedEstimator(this.speedSmoothingMs), palm: detection.palm, lastSeen: time };
        this.tracks.push(track);
      }
      track.palm = detection.palm;
      track.lastSeen = time;
      return {
        id: track.id,
        palm: detection.palm,
        indexTip: detection.indexTip,
        speed: track.speed.update(detection.palm, time),
      };
    });
    return hands.sort((a, b) => a.id - b.id);
  }
}
