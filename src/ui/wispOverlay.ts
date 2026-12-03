/**
 * The souls and the hands, on the canvas above the sea.
 *
 * A note that sounds gives up a wisp, which rises a little way and is gone inside
 * a second and a half. A hand carries a will-o'-the-wisp: a cold flame with a
 * short tail of where it has just been.
 *
 * Both are the same handful of sprites, painted once and afterwards only scaled,
 * moved and faded with `globalAlpha`. The pools are fixed size and nothing here
 * allocates while it draws, so a sweep that sounds a dozen notes costs no more
 * memory than a still hand.
 */

import { LAYERS } from '../sea/layers.ts';
import { LOW_RADIUS, type Note } from '../sea/field.ts';
import type { Hand } from '../vision/index.ts';
import { motionScale } from './motion.ts';

const MAX_PIXEL_RATIO = 2;

/**
 * The most wisps in the water at once. A harp run sounds eight notes on one
 * sweep, and two players can be sweeping, so the cap is what stops the surface
 * turning into a crowd.
 */
const MAX_WISPS = 24;

/** Seconds a wisp lasts, from leaving the note to gone. */
const WISP_LIFETIME = 1.5;

/** Seconds a wisp spends fading in, so it appears rather than popping. */
const WISP_ARRIVAL = 0.18;

/** Width of a sprite in pixels. Wisps and flames are drawn taller than wide. */
const SPRITE_WIDTH = 72;

/** How much taller than wide a flame is drawn: a flame, not a dot. */
const FLAME_STRETCH = 1.55;

/** Flame width in pixels at the palm. */
const FLAME_WIDTH = 46;

/** Positions remembered per hand. Together they are the tail. */
const TAIL_SAMPLES = 16;

/** Hands tracked at once, which is the tracker's own limit. */
const MAX_TAILS = 4;

/** How far a hand must travel before the tail remembers a new position, in pixels. */
const TAIL_STEP = 5;

/**
 * A jump this big in one frame is tracking losing the hand and finding it
 * somewhere else, not a sweep. The tail starts again rather than stretching
 * across the screen.
 */
const TAIL_JUMP = 260;

/**
 * Marker colours as [hue, saturation %, lightness %], from the deep teal of the
 * harp layer up to near-white at the surface. Hand ids pick one by turn, so two
 * players are told apart without leaving the sea's cold palette; hue rotation
 * across the spectrum would put warm, saturated flames over the water.
 */
const MARKER_HSL: readonly (readonly [number, number, number])[] = [
  [172, 78, 64],
  [186, 92, 84],
  [196, 70, 58],
  [180, 85, 74],
];

/** The violet of the moon's halo and the murk, here on the edge of every flame. */
const VIOLET = { hue: 262, saturation: 64, lightness: 58 } as const;

interface Wisp {
  /** Seconds left before it is gone; zero or less means the slot is free. */
  life: number;
  x: number;
  y: number;
  /** Pixels per second, negative because a soul goes up. */
  vy: number;
  /** How far it wanders sideways on its way up, in pixels. */
  sway: number;
  phase: number;
  /** Width in pixels at full size. */
  size: number;
  layerIndex: number;
}

interface Tail {
  /** The hand this tail belongs to, or -1 while the slot is free. */
  handId: number;
  /** Frame this tail was last fed, so the oldest slot is the one to reuse. */
  seen: number;
  count: number;
  /** Where the next position goes; the newest is the one before it. */
  head: number;
  readonly xs: Float32Array;
  readonly ys: Float32Array;
}

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('Canvas 2D is not supported.');
  return context;
}

/**
 * A cold flame: near-white at the heart, the layer's own colour through the body,
 * violet at the edge where it meets the water.
 */
function buildFlame(hue: number, saturation: number, lightness: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SPRITE_WIDTH;
  canvas.height = SPRITE_WIDTH;
  const context = context2d(canvas);
  const centre = SPRITE_WIDTH / 2;
  const flame = context.createRadialGradient(centre, centre, 0, centre, centre, centre);
  flame.addColorStop(0, `hsl(${hue} ${Math.min(100, saturation + 8)}% 98% / 94%)`);
  flame.addColorStop(0.2, `hsl(${hue} ${saturation}% ${Math.min(94, lightness + 16)}% / 72%)`);
  flame.addColorStop(0.46, `hsl(${hue} ${saturation}% ${lightness}% / 32%)`);
  flame.addColorStop(0.74, `hsl(${VIOLET.hue} ${VIOLET.saturation}% ${VIOLET.lightness}% / 16%)`);
  flame.addColorStop(1, `hsl(${VIOLET.hue} ${VIOLET.saturation}% ${VIOLET.lightness}% / 0%)`);
  context.fillStyle = flame;
  context.fillRect(0, 0, SPRITE_WIDTH, SPRITE_WIDTH);
  return canvas;
}

/** Draws the wisps rising off sounded notes and the flame on each hand. */
export class WispOverlay {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly wisps: Wisp[] = [];
  private readonly tails: Tail[] = [];
  /** One sprite per layer for the wisps, one per marker colour for the flames. */
  private readonly wispSprites: readonly HTMLCanvasElement[];
  private readonly flameSprites: readonly HTMLCanvasElement[];
  private width = 0;
  private height = 0;
  private frames = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.context = context2d(canvas);
    for (let i = 0; i < MAX_WISPS; i += 1) {
      this.wisps.push({ life: 0, x: 0, y: 0, vy: 0, sway: 0, phase: 0, size: 0, layerIndex: 0 });
    }
    for (let i = 0; i < MAX_TAILS; i += 1) {
      this.tails.push({
        handId: -1,
        seen: 0,
        count: 0,
        head: 0,
        xs: new Float32Array(TAIL_SAMPLES),
        ys: new Float32Array(TAIL_SAMPLES),
      });
    }
    this.wispSprites = LAYERS.map((layer) => buildFlame(...layer.hsl));
    this.flameSprites = MARKER_HSL.map(([hue, saturation, lightness]) => buildFlame(hue, saturation, lightness));
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /**
   * A note has just sounded, so a soul leaves it. Called at the moment the sound
   * arrives rather than when it was scheduled, so the wisp and the flare agree.
   */
  spawn(note: Note): void {
    const wisp = this.freeWisp();
    wisp.life = WISP_LIFETIME;
    wisp.x = note.x;
    wisp.y = note.y;
    // The big orbs of the deep give up slow, heavy wisps; the sparks at the
    // surface let theirs go quickly.
    const heaviness = Math.min(1, note.radius / LOW_RADIUS);
    wisp.vy = -(52 - heaviness * 26);
    wisp.sway = 5 + (1 - heaviness) * 7;
    wisp.phase = note.twinklePhase;
    wisp.size = 13 + note.radius * 0.8;
    wisp.layerIndex = note.layerIndex;
  }

  /**
   * Draws one frame.
   *
   * @param dt seconds since the previous frame
   * @param time seconds since the page came alive, for the flicker
   */
  draw(hands: readonly Hand[], dt: number, time: number): void {
    const context = this.context;
    const motion = motionScale();
    context.clearRect(0, 0, this.width, this.height);
    context.globalCompositeOperation = 'lighter';
    this.frames += 1;

    for (const wisp of this.wisps) {
      if (wisp.life <= 0) continue;
      // The fade keeps real time even when movement is slowed right down, or a
      // calmed wisp would hang in the water for half a minute.
      wisp.life -= dt;
      if (wisp.life <= 0) continue;
      wisp.y += wisp.vy * dt * motion;
      const age = WISP_LIFETIME - wisp.life;
      const left = wisp.life / WISP_LIFETIME;
      const sprite = this.wispSprites[wisp.layerIndex];
      if (sprite === undefined) continue;

      const arriving = Math.min(1, age / WISP_ARRIVAL);
      // Squared, so it is faintest for most of its life and never a flash.
      context.globalAlpha = arriving * left * left * 0.72;
      const width = wisp.size * (0.7 + (1 - left) * 0.55);
      const height = width * (FLAME_STRETCH + (1 - left) * 0.8);
      const x = wisp.x + Math.sin(age * 2.1 + wisp.phase) * wisp.sway * motion;
      context.drawImage(sprite, x - width / 2, wisp.y - height / 2, width, height);
    }

    for (const hand of hands) {
      // Ids only grow, so the modulo cycles the palette and a hand keeps its
      // colour for as long as it keeps its id.
      const sprite = this.flameSprites[hand.id % this.flameSprites.length];
      if (sprite === undefined) continue;
      const { x, y } = hand.palm;
      const tail = this.tailFor(hand.id);
      this.remember(tail, x, y);

      // Oldest first, so the freshest part of the tail lies on top.
      for (let i = 0; i < tail.count; i += 1) {
        const index = (tail.head - tail.count + i + TAIL_SAMPLES * 2) % TAIL_SAMPLES;
        const freshness = (i + 1) / tail.count;
        // The taper stays shallow on purpose. A fast sweep leaves its samples a
        // frame apart, which is far enough that a sharply tapering tail reads as
        // a string of separate beads instead of one trail.
        const width = FLAME_WIDTH * (0.3 + freshness * 0.45);
        const height = width * FLAME_STRETCH;
        context.globalAlpha = freshness * freshness * 0.34;
        context.drawImage(sprite, tail.xs[index] - width / 2, tail.ys[index] - height / 2, width, height);
      }

      // Two gentle rates beating against each other: a flame that never settles
      // and never blinks either.
      const flicker =
        1 +
        Math.sin(time * 5.5 * motion + hand.id) * 0.07 +
        Math.sin(time * 9.1 * motion + hand.id * 2) * 0.04;
      const width = FLAME_WIDTH * flicker;
      const height = width * FLAME_STRETCH;
      context.globalAlpha = 0.6;
      context.drawImage(sprite, x - width / 2, y - height / 2, width, height);
      const core = width * 0.38;
      context.globalAlpha = 0.95;
      context.drawImage(sprite, x - core / 2, y - (core * FLAME_STRETCH) / 2, core, core * FLAME_STRETCH);
    }

    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
  }

  /** A free slot, or the wisp closest to gone when every slot is taken. */
  private freeWisp(): Wisp {
    let faintest = this.wisps[0];
    for (const wisp of this.wisps) {
      if (wisp.life <= 0) return wisp;
      if (wisp.life < faintest.life) faintest = wisp;
    }
    return faintest;
  }

  /** The tail belonging to a hand, claiming the stalest slot for a hand that is new. */
  private tailFor(handId: number): Tail {
    let stalest = this.tails[0];
    for (const tail of this.tails) {
      if (tail.handId === handId) {
        tail.seen = this.frames;
        return tail;
      }
      if (tail.handId === -1 || tail.seen < stalest.seen) stalest = tail;
    }
    stalest.handId = handId;
    stalest.seen = this.frames;
    stalest.count = 0;
    stalest.head = 0;
    return stalest;
  }

  private remember(tail: Tail, x: number, y: number): void {
    if (tail.count > 0) {
      const newest = (tail.head - 1 + TAIL_SAMPLES) % TAIL_SAMPLES;
      const moved = Math.hypot(x - tail.xs[newest], y - tail.ys[newest]);
      if (moved > TAIL_JUMP) {
        tail.count = 0;
        tail.head = 0;
      } else if (moved < TAIL_STEP) {
        // Too small a move to be worth a slot: drag the newest point along instead,
        // so the tail's length follows the distance travelled and not the frame rate.
        tail.xs[newest] = x;
        tail.ys[newest] = y;
        return;
      }
    }
    tail.xs[tail.head] = x;
    tail.ys[tail.head] = y;
    tail.head = (tail.head + 1) % TAIL_SAMPLES;
    tail.count = Math.min(TAIL_SAMPLES, tail.count + 1);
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
