import type { Hand } from '../vision/index.ts';

const MAX_PIXEL_RATIO = 2;

/**
 * Marker colours as [hue, saturation %, lightness %], from the deep teal of the
 * harp layer up to near-white at the surface. Hand ids pick one by turn, so two
 * players are told apart without leaving the sea's cold palette; hue rotation
 * across the spectrum would put warm, saturated dots over the water.
 */
const MARKER_HSL: readonly (readonly [number, number, number])[] = [
  [172, 78, 64],
  [186, 92, 84],
  [196, 70, 58],
  [180, 85, 74],
];

/** Draws a glowing dot on each palm, coloured by hand id, on a full-screen canvas. */
export class PalmOverlay {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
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

  draw(hands: readonly Hand[]): void {
    const context = this.context;
    context.clearRect(0, 0, this.width, this.height);
    for (const hand of hands) {
      // Ids only grow, so the modulo cycles the palette and a hand keeps its
      // colour for as long as it keeps its id.
      const [hue, saturation, lightness] = MARKER_HSL[hand.id % MARKER_HSL.length];
      const { x, y } = hand.palm;
      context.beginPath();
      context.arc(x, y, 24, 0, Math.PI * 2);
      context.fillStyle = `hsl(${hue} ${saturation}% ${lightness}% / 0.26)`;
      context.fill();
      context.beginPath();
      context.arc(x, y, 11, 0, Math.PI * 2);
      context.fillStyle = `hsl(${hue} ${saturation}% ${Math.min(96, lightness + 12)}%)`;
      context.fill();
    }
  }

  private resize(): void {
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
}
