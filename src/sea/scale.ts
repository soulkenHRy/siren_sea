/**
 * The notes the sea can sing: A minor pentatonic over three octaves, A2 to A5.
 *
 * Pitch classes are A, C, D, E, G, which gives exactly 16 pitches in the range.
 * Each pitch owns one horizontal band of the screen: index 0 is the lowest
 * pitch and sits at the bottom, index 15 is the highest and sits at the top.
 */

/** Pitch classes of A minor pentatonic, as MIDI note numbers modulo 12. */
export const SCALE_PITCH_CLASSES: readonly number[] = [9, 0, 2, 4, 7]; // A C D E G

/** A2, the lowest note of a band. */
export const LOWEST_MIDI = 45;
/** A5, the highest note. */
export const HIGHEST_MIDI = 81;

/**
 * G2: the lowest pitch the instrument can sound at all.
 *
 * The bands stop at A2, but the bass answers Gsus2 with a G below it. The bass
 * is not a band and has no place on screen, so the field keeps its 16 bands and
 * this floor exists only for pitch, one tone lower.
 */
export const BASS_FLOOR_MIDI = 43;

/** Concert pitch: A4 is MIDI 69 at 440 Hz. */
const A4_MIDI = 69;
const A4_HZ = 440;

/** Pitch class of a MIDI note, 0 for C through 11 for B. */
export function pitchClassOf(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

/** True when `midi` belongs to A minor pentatonic, in any octave. */
export function isInScale(midi: number): boolean {
  if (!Number.isInteger(midi)) return false;
  return SCALE_PITCH_CLASSES.includes(pitchClassOf(midi));
}

/** True when `midi` is inside the three-octave window A2..A5. */
export function isInRange(midi: number): boolean {
  return Number.isInteger(midi) && midi >= LOWEST_MIDI && midi <= HIGHEST_MIDI;
}

/** True when `midi` is a note a band can hold: in the scale, inside A2..A5. */
export function isPlayablePitch(midi: number): boolean {
  return isInScale(midi) && isInRange(midi);
}

/**
 * True when `midi` is a pitch the instrument may sound: in the scale, between
 * the bass floor at G2 and A5. Wider than `isPlayablePitch` by one tone at the
 * bottom, which only the bass reaches.
 */
export function isSoundablePitch(midi: number): boolean {
  return isInScale(midi) && Number.isInteger(midi) && midi >= BASS_FLOOR_MIDI && midi <= HIGHEST_MIDI;
}

function buildPitches(): readonly number[] {
  const pitches: number[] = [];
  for (let midi = LOWEST_MIDI; midi <= HIGHEST_MIDI; midi += 1) {
    if (isInScale(midi)) pitches.push(midi);
  }
  return Object.freeze(pitches);
}

/** Every playable pitch, ascending. Low pitches first, so index 0 draws at the bottom. */
export const PITCHES: readonly number[] = buildPitches();

/** How many horizontal bands the screen is divided into: one per pitch. */
export const BAND_COUNT = PITCHES.length; // 16

/** Equal-tempered frequency of a MIDI note number, in hertz. */
export function midiToFreq(midi: number): number {
  return A4_HZ * 2 ** ((midi - A4_MIDI) / 12);
}

/** Note name with octave, for example 45 becomes "A2". */
export function midiToName(midi: number): string {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const pitchClass = ((midi % 12) + 12) % 12;
  return `${names[pitchClass]}${Math.floor(midi / 12) - 1}`;
}

/** The pitch of a band, counting up from the bottom of the screen. */
export function pitchForBand(bandIndex: number): number {
  const index = Number.isFinite(bandIndex) ? Math.round(bandIndex) : 0;
  return PITCHES[Math.min(BAND_COUNT - 1, Math.max(0, index))];
}

/** Where a pitch sits in the scale, or -1 when it is not one of ours. */
export function scaleIndexOf(midi: number): number {
  return PITCHES.indexOf(midi);
}

/** The pitch a given number of scale steps below `midi`, or null when it runs off the bottom. */
export function scaleStepsBelow(midi: number, steps: number): number | null {
  const index = scaleIndexOf(midi);
  if (index < 0 || index - steps < 0) return null;
  return PITCHES[index - steps];
}

/**
 * The octave of `midi`'s pitch class that lies nearest `target`, within A2..A5.
 *
 * Melody uses this to pull a wide jump closer without changing the note: an
 * octave shift keeps the pitch class, so the result is still in the scale. The
 * three-octave range means there is not always an octave close to `target`, so
 * the caller has to be prepared for a result that is still far away.
 */
export function nearestOctaveInRange(midi: number, target: number): number | null {
  if (!isInScale(midi) || !Number.isFinite(target)) return null;
  const pitchClass = pitchClassOf(midi);
  let best: number | null = null;
  for (const candidate of PITCHES) {
    if (pitchClassOf(candidate) !== pitchClass) continue;
    // Ties go to the lower octave, so the choice is reproducible.
    if (best === null || Math.abs(candidate - target) < Math.abs(best - target)) best = candidate;
  }
  return best;
}
