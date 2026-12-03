/**
 * The field of notes: where each one floats, how big it is, and how it moves
 * when a hand sweeps through it.
 *
 * Every note is tethered to a home spot by a spring and carried by a slow
 * current. A passing hand shoves notes outward like a wave; the springs draw
 * them back. Low notes are big, heavy, slow orbs; high notes are small sparks.
 */

import { layerIndexForBand } from './layers.ts';
import { BAND_COUNT, PITCHES, midiToFreq } from './scale.ts';

/** How many notes fill the sea. */
export const DEFAULT_NOTE_COUNT = 200;

/** Radius in pixels of the bottom band's orbs. */
export const LOW_RADIUS = 27;
/** Radius in pixels of the top band's sparks. */
export const HIGH_RADIUS = 3.2;

/** Hand speed, in pixels per second, at which a sweep is as strong as it gets. */
export const SPEED_CEILING = 2200;

export interface Note {
  readonly id: number;
  /** 0 is the bottom band (A2), BAND_COUNT - 1 the top (A5). */
  readonly bandIndex: number;
  /** 0 is deep booms, 3 is glass bells. */
  readonly layerIndex: number;
  readonly midi: number;
  readonly freq: number;
  /** Which slot of its band this note holds, and how many notes share the band. */
  readonly slotIndex: number;
  readonly slotCount: number;
  /** Layout jitter, kept as fractions so a resize can rebuild the field exactly. */
  readonly offsetXFrac: number;
  readonly offsetYFrac: number;
  /** Resting spot. */
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  /** Heavier notes resist the wave and settle more slowly. */
  mass: number;
  springK: number;
  damping: number;
  /** Phase offsets, so the field breathes out of step with itself. */
  readonly twinklePhase: number;
  readonly twinkleRate: number;
  readonly driftPhase: number;
  /** Glow from sounding recently, 1 down to 0. */
  excitement: number;
  /** Expanding ring from the last strike, 0..1, or -1 when idle. */
  ripple: number;
}

export interface FieldOptions {
  readonly width: number;
  readonly height: number;
  readonly count?: number;
  readonly bandCount?: number;
  readonly rng?: () => number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/** Notes per band, with any remainder spread evenly across the bands. */
export function bandPopulations(count: number, bandCount = BAND_COUNT): number[] {
  const populations: number[] = [];
  for (let i = 0; i < bandCount; i += 1) {
    populations.push(Math.floor((count * (i + 1)) / bandCount) - Math.floor((count * i) / bandCount));
  }
  return populations;
}

/** Height of one band in pixels. */
export function bandHeight(height: number, bandCount = BAND_COUNT): number {
  return height / bandCount;
}

/** Vertical centre of a band. Band 0 sits at the bottom of the screen. */
export function bandCenterY(bandIndex: number, height: number, bandCount = BAND_COUNT): number {
  return height * (1 - (bandIndex + 0.5) / bandCount);
}

/** Note radius for a band: big orbs low down, small sparks up top. */
export function radiusForBand(bandIndex: number, bandCount = BAND_COUNT): number {
  const t = bandCount <= 1 ? 0 : bandIndex / (bandCount - 1);
  // Curved so the middle bands stay visibly different rather than clustering.
  return LOW_RADIUS + (HIGH_RADIUS - LOW_RADIUS) * t ** 0.78;
}

/** How far the slow current carries a note either side of its home spot. */
export function swayAmplitude(radius: number): { x: number; y: number } {
  return { x: 4 + radius * 0.35, y: 3 + radius * 0.22 };
}

/**
 * Home spots are inset by the radius plus the current's sway, so a drifting
 * note never ends up pinned against the edge of the screen.
 */
function homeMargin(radius: number): { x: number; y: number } {
  const sway = swayAmplitude(radius);
  return { x: radius + sway.x, y: radius + sway.y };
}

export function createField(options: FieldOptions): Note[] {
  const { width, height, count = DEFAULT_NOTE_COUNT, bandCount = BAND_COUNT, rng = Math.random } = options;
  const populations = bandPopulations(Math.max(0, Math.floor(count)), bandCount);
  const slotHeight = bandHeight(height, bandCount);
  const notes: Note[] = [];
  let id = 0;

  for (let band = 0; band < bandCount; band += 1) {
    const population = populations[band];
    const radius = radiusForBand(band, bandCount);
    const margin = homeMargin(radius);
    const centerY = bandCenterY(band, height, bandCount);
    const spacing = width / Math.max(1, population);
    // One stagger per band, so notes never line up into hard columns.
    const stagger = rng() * 0.6;
    const t = bandCount <= 1 ? 0 : band / (bandCount - 1);

    for (let slot = 0; slot < population; slot += 1) {
      const offsetXFrac = stagger + (rng() - 0.5) * 0.55;
      const offsetYFrac = (rng() - 0.5) * 0.52;
      const homeX = clamp((slot + 0.5 + offsetXFrac) * spacing, margin.x, width - margin.x);
      const homeY = clamp(centerY + offsetYFrac * slotHeight, margin.y, height - margin.y);

      notes.push({
        id: id++,
        bandIndex: band,
        layerIndex: layerIndexForBand(band, bandCount),
        midi: PITCHES[Math.min(PITCHES.length - 1, band)],
        freq: midiToFreq(PITCHES[Math.min(PITCHES.length - 1, band)]),
        slotIndex: slot,
        slotCount: population,
        offsetXFrac,
        offsetYFrac,
        homeX,
        homeY,
        x: homeX,
        y: homeY,
        vx: 0,
        vy: 0,
        radius,
        mass: 0.35 + (radius / LOW_RADIUS) * 1.5,
        // High notes are light and quick, low notes heavy and slow.
        springK: 3.2 + t * 5.4,
        damping: 1.25 + t * 1.5,
        twinklePhase: rng() * Math.PI * 2,
        twinkleRate: 0.35 + t * t * 5.5 + rng() * 0.9,
        driftPhase: rng() * Math.PI * 2,
        excitement: 0,
        ripple: -1,
      });
    }
  }

  return notes;
}

/** Rebuilds home spots for a resized window, keeping each note's own jitter. */
export function relayoutField(notes: readonly Note[], width: number, height: number, bandCount = BAND_COUNT): void {
  const slotHeight = bandHeight(height, bandCount);
  for (const note of notes) {
    const radius = radiusForBand(note.bandIndex, bandCount);
    const margin = homeMargin(radius);
    const spacing = width / Math.max(1, note.slotCount);
    note.radius = radius;
    note.mass = 0.35 + (radius / LOW_RADIUS) * 1.5;
    note.homeX = clamp((note.slotIndex + 0.5 + note.offsetXFrac) * spacing, margin.x, width - margin.x);
    note.homeY = clamp(
      bandCenterY(note.bandIndex, height, bandCount) + note.offsetYFrac * slotHeight,
      margin.y,
      height - margin.y,
    );
    note.x = clamp(note.x, radius, width - radius);
    note.y = clamp(note.y, radius, height - radius);
  }
}

/**
 * A hand passing through the water. Built from `Hand` by `HandWaves`, which
 * adds the direction of travel that the hand data does not carry.
 */
export interface Wave {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  /** Speed in pixels per second, never negative. */
  readonly speed: number;
  /** Unit direction of travel, or zero when the hand is still. */
  readonly dirX: number;
  readonly dirY: number;
}

/** Gesture energy, 0..1, from a hand speed in pixels per second. */
export function gestureEnergy(speed: number): number {
  if (!Number.isFinite(speed) || speed <= 0) return 0;
  return Math.min(1, speed / SPEED_CEILING);
}

/** Loudness for a strike: a faster sweep hits harder. */
export function velocityForSpeed(speed: number): number {
  return 0.22 + gestureEnergy(speed) * 0.78;
}

/** How far the wave reaches, in pixels. A faster sweep displaces more water. */
export function pushRadiusForSpeed(speed: number): number {
  return 58 + gestureEnergy(speed) * 150;
}

/** Peak impulse of the wave, in pixels per second. */
export function pushStrengthForSpeed(speed: number): number {
  return 90 + gestureEnergy(speed) * 1150;
}

/** Where a note's spring is pulling it right now: its home spot plus the current. */
export function driftTarget(note: Note, time: number): { x: number; y: number } {
  const sway = swayAmplitude(note.radius);
  return {
    x: note.homeX + Math.sin(time * 0.17 + note.driftPhase) * sway.x,
    y: note.homeY + Math.cos(time * 0.13 + note.driftPhase * 1.7) * sway.y,
  };
}

/**
 * One hand reaching one note, this frame.
 *
 * Which hand did the touching is the arranger's business: its rules are all per
 * hand, and "the touched note nearest the palm" needs the distance. The field
 * reports the fact and leaves the loudness and the choice to the arranger.
 */
export interface Touch {
  readonly note: Note;
  readonly wave: Wave;
  /** Distance in pixels from the palm to the note. */
  readonly distance: number;
}

export interface StepOptions {
  /** Seconds since the previous frame. */
  readonly dt: number;
  /** Seconds since the field came alive, for the current and the twinkle. */
  readonly time: number;
  readonly waves: readonly Wave[];
  readonly width: number;
  readonly height: number;
  /** Called once per hand per note per frame, for every note a hand reached. */
  readonly onTouch?: (touch: Touch) => void;
}

/**
 * Advances the whole field by `dt` seconds: applies each hand's wave, lets the
 * springs pull notes home, and fades the glow.
 */
export function stepField(notes: readonly Note[], options: StepOptions): void {
  const { dt, time, waves, width, height, onTouch } = options;
  if (!(dt > 0)) return;

  for (const note of notes) {
    const target = driftTarget(note, time);

    for (const wave of waves) {
      const dx = note.x - wave.x;
      const dy = note.y - wave.y;
      const distance = Math.hypot(dx, dy);
      const reach = pushRadiusForSpeed(wave.speed) + note.radius;
      if (distance >= reach) continue;

      const falloff = (1 - distance / reach) ** 2;
      const nx = distance > 0.0001 ? dx / distance : Math.cos(note.driftPhase);
      const ny = distance > 0.0001 ? dy / distance : Math.sin(note.driftPhase);
      // Push away from the palm, biased along the hand's direction of travel.
      const impulse = (pushStrengthForSpeed(wave.speed) * falloff * dt * 7) / note.mass;
      note.vx += (nx * 0.72 + wave.dirX * 0.52) * impulse;
      note.vy += (ny * 0.72 + wave.dirY * 0.52) * impulse;

      // Sounding takes a closer pass than pushing does.
      if (distance < note.radius + 26 + pushRadiusForSpeed(wave.speed) * 0.3) {
        onTouch?.({ note, wave, distance });
      }
    }

    note.vx += (target.x - note.x) * note.springK * dt;
    note.vy += (target.y - note.y) * note.springK * dt;
    const drag = Math.exp(-note.damping * dt);
    note.vx *= drag;
    note.vy *= drag;
    note.x += note.vx * dt;
    note.y += note.vy * dt;

    // Soft walls, so nothing is ever flung off screen.
    const margin = note.radius;
    if (note.x < margin) {
      note.x = margin;
      note.vx = Math.abs(note.vx) * 0.35;
    } else if (note.x > width - margin) {
      note.x = width - margin;
      note.vx = -Math.abs(note.vx) * 0.35;
    }
    if (note.y < margin) {
      note.y = margin;
      note.vy = Math.abs(note.vy) * 0.35;
    } else if (note.y > height - margin) {
      note.y = height - margin;
      note.vy = -Math.abs(note.vy) * 0.35;
    }

    note.excitement = Math.max(0, note.excitement - dt * 0.85);
    if (note.ripple >= 0) {
      note.ripple += dt * 1.25;
      if (note.ripple > 1) note.ripple = -1;
    }
  }
}

/** Lights a note up because it has just sounded. */
export function ignite(note: Note, velocity: number): void {
  note.excitement = Math.min(1, 0.55 + velocity * 0.6);
  note.ripple = 0;
}

/**
 * The note of a given pitch closest to a point, or null when no note holds that
 * pitch. A harmony, bass or arpeggio note has no touched note of its own, so
 * this is how the sea still lights where it sounds.
 */
export function nearestNoteWithPitch(notes: readonly Note[], midi: number, x: number, y: number): Note | null {
  let best: Note | null = null;
  let bestDistance = Infinity;
  for (const note of notes) {
    if (note.midi !== midi) continue;
    const distance = Math.hypot(note.x - x, note.y - y);
    if (distance < bestDistance) {
      best = note;
      bestDistance = distance;
    }
  }
  return best;
}
