import type { Hand } from '../vision/index.ts';

const MAX_PIXEL_RATIO = 2;

/** Draws a glowing dot on each palm, colored by hand id, on a full-screen canvas. */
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
      // Golden-angle hue steps give each new id a clearly different color.
      const hue = (hand.id * 137.508) % 360;
      const { x, y } = hand.palm;
      context.beginPath();
      context.arc(x, y, 24, 0, Math.PI * 2);
      context.fillStyle = `hsl(${hue} 100% 65% / 0.3)`;
      context.fill();
      context.beginPath();
      context.arc(x, y, 11, 0, Math.PI * 2);
      context.fillStyle = `hsl(${hue} 100% 72%)`;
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
