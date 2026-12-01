/**
 * The notes the sea can sing: A minor pentatonic over three octaves, A2 to A5.
 *
 * Pitch classes are A, C, D, E, G, which gives exactly 16 pitches in the range.
 * Each pitch owns one horizontal band of the screen: index 0 is the lowest
 * pitch and sits at the bottom, index 15 is the highest and sits at the top.
 */

/** Pitch classes of A minor pentatonic, as MIDI note numbers modulo 12. */
export const SCALE_PITCH_CLASSES: readonly number[] = [9, 0, 2, 4, 7]; // A C D E G

/** A2, the lowest note. */
export const LOWEST_MIDI = 45;
/** A5, the highest note. */
export const HIGHEST_MIDI = 81;

/** Concert pitch: A4 is MIDI 69 at 440 Hz. */
const A4_MIDI = 69;
const A4_HZ = 440;

/** True when `midi` belongs to A minor pentatonic, in any octave. */
export function isInScale(midi: number): boolean {
  if (!Number.isInteger(midi)) return false;
  return SCALE_PITCH_CLASSES.includes(((midi % 12) + 12) % 12);
}

/** True when `midi` is inside the three-octave window A2..A5. */
export function isInRange(midi: number): boolean {
  return Number.isInteger(midi) && midi >= LOWEST_MIDI && midi <= HIGHEST_MIDI;
}

/** True when `midi` is a note this instrument can actually sound. */
export function isPlayablePitch(midi: number): boolean {
  return isInScale(midi) && isInRange(midi);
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
