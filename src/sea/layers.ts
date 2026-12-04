/**
 * Four voices by depth. The screen is a water column: the shallows at the top
 * shimmer like glass, the trench at the bottom booms.
 *
 * The 16 bands split evenly, four bands per layer.
 */

import { BAND_COUNT } from './scale.ts';

export type LayerId = 'bass' | 'voices' | 'harp' | 'bells';

export interface Layer {
  readonly id: LayerId;
  /** Short name, for the heads-up display. */
  readonly label: string;
  /** Note colour as [hue, saturation %, lightness %]. */
  readonly hsl: readonly [number, number, number];
  /** How much of this layer is sent to the tempo-synced echo, 0..1. */
  readonly echoSend: number;
  /** How much of this layer is sent to the cave reverb, 0..1. */
  readonly reverbSend: number;
}

/**
 * Index 0 is the bottom of the screen, index 3 the top.
 *
 * The colours are the Halloween palette, read bottom to top: embers on the sea
 * floor, witch purple through the middle water, ghost green for the harp and
 * pumpkin orange for the bells at the surface. Four hues far enough apart that
 * you can hear the sea by looking at it, and warm at both ends of the column so
 * no part of the screen reads as cold water.
 *
 * The sends are untouched by the colour work: a melody stays in front of its own
 * tail, as before.
 */
export const LAYERS: readonly Layer[] = [
  { id: 'bass', label: 'sea floor bass', hsl: [8, 88, 54], echoSend: 0.06, reverbSend: 0.22 },
  { id: 'voices', label: 'drowned voices', hsl: [278, 74, 62], echoSend: 0.14, reverbSend: 0.5 },
  { id: 'harp', label: 'harp', hsl: [104, 80, 58], echoSend: 0.22, reverbSend: 0.34 },
  { id: 'bells', label: 'glass bells', hsl: [26, 96, 62], echoSend: 0.3, reverbSend: 0.4 },
];

export const LAYER_COUNT = LAYERS.length;

/** The bass, which the four lowest bands sound instead of their own pitch. */
export const BASS_LAYER = 0;

/** The harp, which sounds every arpeggio whatever bands the sweep crossed. */
export const HARP_LAYER = 2;

/** The bells, which only ring off the beat. */
export const BELL_LAYER = LAYER_COUNT - 1;

/** Which layer a band belongs to. Bands count up from the bottom of the screen. */
export function layerIndexForBand(bandIndex: number, bandCount = BAND_COUNT): number {
  const bandsPerLayer = bandCount / LAYER_COUNT;
  const band = Math.min(bandCount - 1, Math.max(0, bandIndex));
  return Math.min(LAYER_COUNT - 1, Math.floor(band / bandsPerLayer));
}

export function layerForBand(bandIndex: number, bandCount = BAND_COUNT): Layer {
  return LAYERS[layerIndexForBand(bandIndex, bandCount)];
}
