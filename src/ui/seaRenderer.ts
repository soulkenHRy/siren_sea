/**
 * Draws the sea of notes.
 *
 * Each band gets one pre-rendered glow sprite, composited in `lighter` mode, so
 * two hundred layered glows stay cheap and overlaps bloom like light through
 * water. The canvas stays transparent and old frames fade rather than being
 * cleared, which leaves a wake behind moving notes and lets the background
 * (later, the webcam) show through.
 */

import { LAYERS, layerIndexForBand } from '../sea/layers.ts';
import { radiusForBand, type Note, type Wave } from '../sea/field.ts';
import { BAND_COUNT } from '../sea/scale.ts';

const MAX_PIXEL_RATIO = 2;

/** Sprite width as a multiple of the note radius, leaving room for the halo. */
const SPRITE_SPREAD = 3.4;

/** How much of the previous frame is erased each frame: higher is a shorter wake. */
const TRAIL_FADE = 0.34;

function buildSprite(bandIndex: number): HTMLCanvasElement {
  const [hue, saturation, lightness] = LAYERS[layerIndexForBand(bandIndex)].hsl;
  const radius = radiusForBand(bandIndex);
  const size = Math.ceil(radius * SPRITE_SPREAD * 2);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('Canvas 2D is not supported.');

  const centre = size / 2;
  const glow = context.createRadialGradient(centre, centre, 0, centre, centre, centre);
  glow.addColorStop(0, `hsl(${hue} ${Math.min(100, saturation + 10)}% 97%)`);
  glow.addColorStop(0.16, `hsl(${hue} ${saturation}% ${Math.min(92, lightness + 22)}% / 95%)`);
  glow.addColorStop(0.34, `hsl(${hue} ${saturation}% ${lightness}% / 55%)`);
  glow.addColorStop(0.62, `hsl(${hue} ${saturation}% ${Math.max(14, lightness - 22)}% / 16%)`);
  glow.addColorStop(1, `hsl(${hue} ${saturation}% ${Math.max(10, lightness - 30)}% / 0%)`);
  context.fillStyle = glow;
  context.fillRect(0, 0, size, size);
  return canvas;
}

export class SeaRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private sprites: HTMLCanvasElement[] = [];
  private width = 0;
  private height = 0;

  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (context === null) throw new Error('Canvas 2D is not supported.');
    this.canvas = canvas;
    this.context = context;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /**
   * Draws one frame.
   *
   * @param time seconds since the field came alive, for the twinkle
   */
  draw(notes: readonly Note[], waves: readonly Wave[], time: number): void {
    const context = this.context;

    // Fade the previous frame towards transparent instead of clearing it.
    context.globalCompositeOperation = 'destination-out';
    context.globalAlpha = 1;
    context.fillStyle = `rgb(0 0 0 / ${TRAIL_FADE * 100}%)`;
    context.fillRect(0, 0, this.width, this.height);

    context.globalCompositeOperation = 'lighter';

    for (const note of notes) {
      const sprite = this.sprites[note.bandIndex];
      if (sprite === undefined) continue;

      const twinkle = 0.5 + 0.5 * Math.sin(time * note.twinkleRate + note.twinklePhase);
      // Depth from the bottom of the screen: 0 for the deepest band, 1 for the top.
      const depth = note.bandIndex / (BAND_COUNT - 1);
      // At rest the sea is nearly dark, so a note that sounds really flares.
      // The low orbs are large, so they stay dimmest or they wash the screen out.
      const resting = 0.1 + 0.12 * depth + twinkle * (0.05 + 0.1 * depth);
      const size = sprite.width * (1 + note.excitement * 0.75) * (0.94 + twinkle * 0.12);

      context.globalAlpha = Math.min(1, resting + note.excitement * 0.9);
      context.drawImage(sprite, note.x - size / 2, note.y - size / 2, size, size);

      if (note.ripple >= 0) {
        const [hue, saturation, lightness] = LAYERS[note.layerIndex].hsl;
        context.globalAlpha = (1 - note.ripple) * 0.4;
        context.strokeStyle = `hsl(${hue} ${saturation}% ${lightness}%)`;
        context.lineWidth = Math.max(0.6, note.radius * 0.14 * (1 - note.ripple));
        context.beginPath();
        context.arc(note.x, note.y, note.radius * (1.6 + note.ripple * 7), 0, Math.PI * 2);
        context.stroke();
      }
    }

    // Each hand's own faint wake in the water.
    for (const wave of waves) {
      const energy = Math.min(1, wave.speed / 2200);
      const reach = 70 + energy * 150;
      const glow = this.context.createRadialGradient(wave.x, wave.y, 0, wave.x, wave.y, reach);
      glow.addColorStop(0, `rgb(190 240 255 / ${(0.1 + energy * 0.14) * 100}%)`);
      glow.addColorStop(1, 'rgb(120 190 255 / 0%)');
      context.globalAlpha = 1;
      context.fillStyle = glow;
      context.beginPath();
      context.arc(wave.x, wave.y, reach, 0, Math.PI * 2);
      context.fill();
    }

    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
  }

  private resize(): void {
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    // Sprite size follows the band radius, which does not depend on the window,
    // so they only need building once; a resize just resets the transform.
    if (this.sprites.length === 0) {
      this.sprites = Array.from({ length: BAND_COUNT }, (_, band) => buildSprite(band));
    }
  }
}
