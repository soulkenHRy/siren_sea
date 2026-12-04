/**
 * The souls and the hands, on the canvas above the sea.
 *
 * A note that sounds gives up a little sheet ghost — white, two dark eyes, a
 * wavy hem, tinted with its own note's colour — which rises a short way and is
 * gone inside a second and a half. A hand carries ghost fire: green flame around
 * an orange core, with a short tail of where it has just been.
 *
 * Both are a handful of sprites, painted once and afterwards only scaled, moved
 * and faded with `globalAlpha`. The pools are fixed size and nothing here
 * allocates while it draws, so a sweep that sounds a dozen notes costs no more
 * memory than a still hand.
 */

import { LAYERS } from '../sea/layers.ts';
import { LOW_RADIUS, type Note } from '../sea/field.ts';
import type { Hand } from '../vision/index.ts';
import { motionScale } from './motion.ts';

const MAX_PIXEL_RATIO = 2;

/**
 * The most ghosts in the water at once. A harp run sounds eight notes on one
 * sweep, and two players can be sweeping, so the cap is what stops the surface
 * turning into a crowd.
 */
const MAX_WISPS = 24;

/** Seconds a ghost lasts, from leaving the note to gone. */
const WISP_LIFETIME = 1.5;

/** Seconds a ghost spends fading in, so it appears rather than popping. */
const WISP_ARRIVAL = 0.18;

/** The sheet-ghost sprite, in pixels. Taller than wide, like a ghost. */
const GHOST_WIDTH = 72;
const GHOST_HEIGHT = 94;
const GHOST_ASPECT = GHOST_HEIGHT / GHOST_WIDTH;

/** Points along the hem of a little ghost. */
const GHOST_HEM_POINTS = 4;

/** Width of a flame sprite in pixels. */
const FLAME_SPRITE = 72;

/** How much taller than wide a flame is drawn: a flame, not a dot. */
const FLAME_STRETCH = 1.55;

/** Flame width in pixels at the palm. */
const FLAME_WIDTH = 54;

/** How bright the body of the flame and its core sit. The hand is the cursor:
 *  it has to be as plain to find as a note that has just sounded. */
const FLAME_BODY_ALPHA = 0.74;
const FLAME_CORE_ALPHA = 0.96;
const FLAME_CORE_SHARE = 0.42;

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
 * Flame colours as [hue, saturation %, lightness %]: the green body of the fire
 * each hand carries. Hand ids pick one by turn, so two players are told apart
 * without either of them leaving the Halloween palette — four shades of ghost
 * green rather than four different colours.
 */
const MARKER_HSL: readonly (readonly [number, number, number])[] = [
  [104, 82, 58],
  [94, 88, 64],
  [116, 76, 52],
  [84, 84, 62],
];

/** The orange heart every flame burns at, whatever green is around it. */
const FLAME_CORE = { hue: 32, saturation: 100, lightness: 62 } as const;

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
 * A little sheet ghost in a note's own colour: white cloth over a coloured glow,
 * with a domed head, a wavy hem and two dark eyes.
 *
 * The eyes are the reason these are drawn with plain alpha rather than added to
 * the water like everything else on this canvas. Added light cannot make a dark
 * mark, so under `lighter` the eyes simply would not be there, and a sheet ghost
 * with no eyes is a smudge.
 */
function buildGhost(hue: number, saturation: number, lightness: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = GHOST_WIDTH;
  canvas.height = GHOST_HEIGHT;
  const context = context2d(canvas);

  const cx = GHOST_WIDTH / 2;
  const head = GHOST_WIDTH * 0.33;
  const top = GHOST_HEIGHT * 0.1;
  const hem = GHOST_HEIGHT * 0.82;

  // The note's colour as a glow behind the cloth, so a bell ghost is orange and
  // a bass ghost is ember even though both are wearing a white sheet.
  const aura = context.createRadialGradient(cx, GHOST_HEIGHT * 0.45, 0, cx, GHOST_HEIGHT * 0.45, GHOST_WIDTH * 0.5);
  aura.addColorStop(0, `hsl(${hue} ${saturation}% ${Math.min(92, lightness + 20)}% / 62%)`);
  aura.addColorStop(0.55, `hsl(${hue} ${saturation}% ${lightness}% / 30%)`);
  aura.addColorStop(1, `hsl(${hue} ${saturation}% ${lightness}% / 0%)`);
  context.fillStyle = aura;
  context.fillRect(0, 0, GHOST_WIDTH, GHOST_HEIGHT);

  // The sheet itself.
  context.beginPath();
  context.moveTo(cx - head, top + head);
  context.arc(cx, top + head, head, Math.PI, 0);
  context.quadraticCurveTo(cx + head * 1.24, GHOST_HEIGHT * 0.56, cx + head * 1.1, hem);
  for (let i = 0; i < GHOST_HEM_POINTS; i += 1) {
    const x0 = cx + head * 1.1 - (i * head * 2.2) / GHOST_HEM_POINTS;
    const x1 = cx + head * 1.1 - ((i + 1) * head * 2.2) / GHOST_HEM_POINTS;
    // Alternating: a point hanging down, then a notch cut up into the cloth.
    const dip = i % 2 === 0 ? GHOST_HEIGHT * 0.1 : -GHOST_HEIGHT * 0.035;
    context.quadraticCurveTo((x0 + x1) / 2, hem + dip, x1, hem);
  }
  context.quadraticCurveTo(cx - head * 1.24, GHOST_HEIGHT * 0.56, cx - head, top + head);
  context.closePath();

  const cloth = context.createLinearGradient(0, top, 0, hem + GHOST_HEIGHT * 0.1);
  cloth.addColorStop(0, 'hsl(0 0% 100% / 96%)');
  cloth.addColorStop(0.5, `hsl(${hue} ${Math.min(60, saturation)}% 94% / 88%)`);
  // The hem fades out, so the ghost has no bottom edge to look cut off at.
  cloth.addColorStop(1, `hsl(${hue} ${saturation}% ${Math.min(88, lightness + 26)}% / 18%)`);
  context.fillStyle = cloth;
  context.fill();

  // Two dark eyes, set in the dome of the head.
  context.fillStyle = 'rgb(14 8 22 / 78%)';
  for (const side of [-1, 1]) {
    context.beginPath();
    context.ellipse(cx + side * head * 0.4, top + head * 1.02, head * 0.19, head * 0.28, 0, 0, Math.PI * 2);
    context.fill();
  }
  // A small open mouth: enough to be a face, not enough to be a cartoon.
  context.fillStyle = 'rgb(14 8 22 / 54%)';
  context.beginPath();
  context.ellipse(cx, top + head * 1.62, head * 0.14, head * 0.17, 0, 0, Math.PI * 2);
  context.fill();
  return canvas;
}

/**
 * Ghost fire: white-hot at the very heart, an orange core around that, and green
 * flame out to the edge where it meets the water.
 */
function buildFlame(hue: number, saturation: number, lightness: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = FLAME_SPRITE;
  canvas.height = FLAME_SPRITE;
  const context = context2d(canvas);
  const centre = FLAME_SPRITE / 2;
  const flame = context.createRadialGradient(centre, centre, 0, centre, centre, centre);
  flame.addColorStop(0, `hsl(44 100% 98% / 98%)`);
  flame.addColorStop(0.13, `hsl(${FLAME_CORE.hue} ${FLAME_CORE.saturation}% ${FLAME_CORE.lightness + 8}% / 94%)`);
  flame.addColorStop(0.3, `hsl(${hue} ${saturation}% ${Math.min(94, lightness + 24)}% / 70%)`);
  flame.addColorStop(0.56, `hsl(${hue} ${saturation}% ${lightness}% / 34%)`);
  flame.addColorStop(1, `hsl(${hue} ${saturation}% ${Math.max(30, lightness - 18)}% / 0%)`);
  context.fillStyle = flame;
  context.fillRect(0, 0, FLAME_SPRITE, FLAME_SPRITE);
  return canvas;
}

/** Draws the sheet ghosts rising off sounded notes and the fire on each hand. */
export class WispOverlay {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly wisps: Wisp[] = [];
  private readonly tails: Tail[] = [];
  /** One ghost sprite per layer, one flame per marker colour. */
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
    this.wispSprites = LAYERS.map((layer) => buildGhost(...layer.hsl));
    this.flameSprites = MARKER_HSL.map(([hue, saturation, lightness]) => buildFlame(hue, saturation, lightness));
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /**
   * A note has just sounded, so a soul leaves it. Called at the moment the sound
   * arrives rather than when it was scheduled, so the ghost and the flare agree.
   */
  spawn(note: Note): void {
    const wisp = this.freeWisp();
    wisp.life = WISP_LIFETIME;
    wisp.x = note.x;
    wisp.y = note.y;
    // The big orbs of the deep give up slow, heavy souls; the sparks at the
    // surface let theirs go quickly.
    const heaviness = Math.min(1, note.radius / LOW_RADIUS);
    wisp.vy = -(52 - heaviness * 26);
    wisp.sway = 5 + (1 - heaviness) * 7;
    wisp.phase = note.twinklePhase;
    // Big enough to read as a ghost with a face rather than a pale smudge: below
    // about twenty pixels across, the eyes and the hem are gone.
    wisp.size = 24 + note.radius * 1.1;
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
    this.frames += 1;

    // The ghosts go on with plain alpha, because their eyes are dark.
    context.globalCompositeOperation = 'source-over';
    for (const wisp of this.wisps) {
      if (wisp.life <= 0) continue;
      // The fade keeps real time even when movement is slowed right down, or a
      // calmed ghost would hang in the water for half a minute.
      wisp.life -= dt;
      if (wisp.life <= 0) continue;
      wisp.y += wisp.vy * dt * motion;
      const age = WISP_LIFETIME - wisp.life;
      const left = wisp.life / WISP_LIFETIME;
      const sprite = this.wispSprites[wisp.layerIndex];
      if (sprite === undefined) continue;

      const arriving = Math.min(1, age / WISP_ARRIVAL);
      // Squared, so it is faintest for most of its life and never a flash.
      context.globalAlpha = arriving * left * left * 0.92;
      // It swells a little as it goes, the way a sheet fills with air.
      const width = wisp.size * (0.8 + (1 - left) * 0.4);
      const height = width * GHOST_ASPECT;
      const x = wisp.x + Math.sin(age * 2.1 + wisp.phase) * wisp.sway * motion;
      context.drawImage(sprite, x - width / 2, wisp.y - height / 2, width, height);
    }

    // The fire adds light, as fire does.
    context.globalCompositeOperation = 'lighter';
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
      context.globalAlpha = FLAME_BODY_ALPHA;
      context.drawImage(sprite, x - width / 2, y - height / 2, width, height);
      const core = width * FLAME_CORE_SHARE;
      context.globalAlpha = FLAME_CORE_ALPHA;
      context.drawImage(sprite, x - core / 2, y - (core * FLAME_STRETCH) / 2, core, core * FLAME_STRETCH);
    }

    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
  }

  /** A free slot, or the ghost closest to gone when every slot is taken. */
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
