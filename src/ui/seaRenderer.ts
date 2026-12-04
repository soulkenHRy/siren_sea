/**
 * Draws the sea of notes.
 *
 * Each band gets one pre-rendered glow sprite in its layer's Halloween colour,
 * composited in `lighter` mode, so two hundred layered glows stay cheap and
 * overlaps bloom like light through water. The canvas stays transparent and old
 * frames fade rather than being cleared, which leaves a wake behind moving notes
 * and lets the webcam show through.
 *
 * Nothing here allocates while it draws: the trail colour, the ripple colour of
 * every layer and each hand's wake are all built once, up front.
 */

import { LAYERS, layerIndexForBand } from '../sea/layers.ts';
import { radiusForBand, type Note, type Wave } from '../sea/field.ts';
import { BAND_COUNT } from '../sea/scale.ts';

const MAX_PIXEL_RATIO = 2;

/** Sprite width as a multiple of the note radius, leaving room for the halo. */
const SPRITE_SPREAD = 3.4;

/** How much of the previous frame is erased each frame: higher is a shorter wake. */
const TRAIL_FADE = 0.34;

/**
 * How bright a note sits when nothing has sounded it, as a base plus a share of
 * its depth up the screen plus a twinkle. Low on purpose: the resting sea has to
 * be nearly dark for a sounding note to read as a flare, and that contrast is the
 * whole effect.
 *
 * These came down by nearly half when the palette turned Halloween, and the
 * reason is luminance rather than taste. Green and orange are far brighter than
 * the blues and teals they replaced at the same lightness — green carries about
 * 0.72 of a pixel's luminance against blue's 0.07 — so two hundred resting notes
 * in the new colours measured a washed-out 0.21 mean on the idle screen at the
 * old numbers. These bring the resting field back to roughly the brightness it
 * always had, and the flares back to standing out against it.
 */
const RESTING_BASE = 0.055;
const RESTING_DEPTH = 0.066;
const RESTING_TWINKLE = 0.028;
const RESTING_TWINKLE_DEPTH = 0.055;

/** The erase colour, built once: a template string per frame is an allocation too. */
const TRAIL_STYLE = `rgb(0 0 0 / ${TRAIL_FADE * 100}%)`;

/** The ring a note throws when it sounds, one colour per layer, built once. */
const RIPPLE_STYLES: readonly string[] = LAYERS.map(
  ({ hsl: [hue, saturation, lightness] }) => `hsl(${hue} ${saturation}% ${lightness}%)`,
);

/** Radius of the hand-wake sprite in pixels, which is its widest reach. */
const WAKE_RADIUS = 220;

/** Speed at which a hand's wake is at full stretch, in pixels per second. */
const WAKE_SPEED_CEILING = 2200;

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

/**
 * The wake a hand drags through the water: candle-warm at the palm, ghost green
 * where it spreads, to agree with the flame the hand is carrying. Pre-rendered,
 * because a gradient built per hand per frame was an allocation in the loop.
 */
function buildWake(): HTMLCanvasElement {
  const size = WAKE_RADIUS * 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('Canvas 2D is not supported.');
  const centre = size / 2;
  const glow = context.createRadialGradient(centre, centre, 0, centre, centre, centre);
  glow.addColorStop(0, 'hsl(40 100% 86% / 100%)');
  glow.addColorStop(0.3, 'hsl(96 92% 68% / 46%)');
  glow.addColorStop(0.68, 'hsl(104 84% 54% / 12%)');
  glow.addColorStop(1, 'hsl(104 80% 50% / 0%)');
  context.fillStyle = glow;
  context.fillRect(0, 0, size, size);
  return canvas;
}

export class SeaRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private sprites: HTMLCanvasElement[] = [];
  private wake: HTMLCanvasElement | null = null;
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
    context.fillStyle = TRAIL_STYLE;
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
      const resting =
        RESTING_BASE + RESTING_DEPTH * depth + twinkle * (RESTING_TWINKLE + RESTING_TWINKLE_DEPTH * depth);
      const size = sprite.width * (1 + note.excitement * 0.75) * (0.94 + twinkle * 0.12);

      context.globalAlpha = Math.min(1, resting + note.excitement * 0.9);
      context.drawImage(sprite, note.x - size / 2, note.y - size / 2, size, size);

      if (note.ripple >= 0) {
        context.globalAlpha = (1 - note.ripple) * 0.4;
        context.strokeStyle = RIPPLE_STYLES[note.layerIndex];
        context.lineWidth = Math.max(0.6, note.radius * 0.14 * (1 - note.ripple));
        context.beginPath();
        context.arc(note.x, note.y, note.radius * (1.6 + note.ripple * 7), 0, Math.PI * 2);
        context.stroke();
      }
    }

    // Each hand's own faint wake in the water.
    const wake = this.wake;
    if (wake !== null) {
      for (const wave of waves) {
        const energy = Math.min(1, wave.speed / WAKE_SPEED_CEILING);
        const reach = 70 + energy * 150;
        context.globalAlpha = 0.1 + energy * 0.14;
        context.drawImage(wake, wave.x - reach, wave.y - reach, reach * 2, reach * 2);
      }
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
      this.wake = buildWake();
    }
  }
}
