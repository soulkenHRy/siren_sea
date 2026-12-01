// Public API of the instrument layer: the note field and the rules of play.
export {
  BAND_COUNT,
  HIGHEST_MIDI,
  LOWEST_MIDI,
  PITCHES,
  isInRange,
  isInScale,
  isPlayablePitch,
  midiToFreq,
  midiToName,
} from './scale.ts';
export { BAR, BEAT, BPM, SIXTEENTH, STEPS_PER_BAR, isOnGrid, quantize, type GridPoint } from './grid.ts';
export { LAYERS, LAYER_COUNT, layerForBand, layerIndexForBand, type Layer } from './layers.ts';
export { DEFAULT_COOLDOWN, MAX_NOTES_PER_TICK, NoteScheduler, type ScheduledNote } from './scheduler.ts';
export {
  DEFAULT_NOTE_COUNT,
  createField,
  driftTarget,
  ignite,
  relayoutField,
  stepField,
  velocityForSpeed,
  type Note,
  type Wave,
} from './field.ts';
export { HandWaves } from './waves.ts';
