// Public API of the instrument layer: the note field and the rules of play.
export {
  BAND_COUNT,
  BASS_FLOOR_MIDI,
  HIGHEST_MIDI,
  LOWEST_MIDI,
  PITCHES,
  isInRange,
  isInScale,
  isPlayablePitch,
  isSoundablePitch,
  midiToFreq,
  midiToName,
  pitchClassOf,
} from './scale.ts';
export {
  ACCENTS,
  BAR,
  BEAT,
  BPM,
  EIGHTH,
  SIXTEENTH,
  STEPS_PER_BAR,
  accentForStep,
  isOnGrid,
  isQuarterBeat,
  isStrongBeat,
  quantize,
  type GridPoint,
} from './grid.ts';
export { BARS_PER_CHORD, PROGRESSION, chordAtStep, isChordTone, type Chord } from './chords.ts';
export {
  BASS_LAYER,
  BELL_LAYER,
  HARP_LAYER,
  LAYERS,
  LAYER_COUNT,
  layerForBand,
  layerIndexForBand,
  type Layer,
} from './layers.ts';
export {
  ARPEGGIO_LENGTH,
  Arranger,
  HARMONY_SPEED,
  SWEEP_SPEED,
  type HandTouches,
  type SoundEvent,
  type SoundKind,
  type TouchedNote,
} from './arranger.ts';
export {
  DEFAULT_NOTE_COUNT,
  createField,
  driftTarget,
  ignite,
  nearestNoteWithPitch,
  relayoutField,
  stepField,
  velocityForSpeed,
  type Note,
  type Touch,
  type Wave,
} from './field.ts';
export { HandWaves } from './waves.ts';
