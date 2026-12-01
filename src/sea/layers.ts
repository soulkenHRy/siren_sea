/**
 * Four voices by depth. The screen is a water column: the shallows at the top
 * shimmer like glass, the trench at the bottom booms.
 *
 * The 16 bands split evenly, four bands per layer.
 */

import { BAND_COUNT } from './scale.ts';

export type LayerId = 'booms' | 'voices' | 'plucks' | 'bells';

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

/** Index 0 is the bottom of the screen, index 3 the top. */
export const LAYERS: readonly Layer[] = [
  { id: 'booms', label: 'deep booms', hsl: [228, 72, 58], echoSend: 0.1, reverbSend: 0.4 },
  { id: 'voices', label: 'drowned voices', hsl: [202, 80, 62], echoSend: 0.22, reverbSend: 0.85 },
  { id: 'plucks', label: 'harp plucks', hsl: [172, 78, 64], echoSend: 0.38, reverbSend: 0.6 },
  { id: 'bells', label: 'glass bells', hsl: [186, 92, 84], echoSend: 0.55, reverbSend: 0.7 },
];

export const LAYER_COUNT = LAYERS.length;

/** Which layer a band belongs to. Bands count up from the bottom of the screen. */
export function layerIndexForBand(bandIndex: number, bandCount = BAND_COUNT): number {
  const bandsPerLayer = bandCount / LAYER_COUNT;
  const band = Math.min(bandCount - 1, Math.max(0, bandIndex));
  return Math.min(LAYER_COUNT - 1, Math.floor(band / bandsPerLayer));
}

export function layerForBand(bandIndex: number, bandCount = BAND_COUNT): Layer {
  return LAYERS[layerIndexForBand(bandIndex, bandCount)];
}
