/**
 * The haunted scenery behind the notes.
 *
 * A harvest moon over the water, amber beams pushed down into it, bats crossing
 * the face of the moon, a sheet ghost drifting past, and a graveyard along the
 * bottom of the screen: carved pumpkins with candles in them, tombstones, webs
 * in the corners with a spider on a thread, and green and purple fog rolling
 * over the lot.
 *
 * Every piece is painted once into an offscreen sprite and afterwards only moved,
 * scaled, rotated and faded, so a frame is a few dozen `drawImage` calls and
 * allocates nothing at all — no arrays, no objects, no colour strings. The layer
 * owns the canvas beneath the sea canvas, which is what keeps a sounding note the
 * brightest thing on screen however many pumpkins are lit.
 */

import { motionScale, prefersReducedMotion } from './motion.ts';

/**
 * Backing store size as a fraction of CSS pixels, before the display's own ratio.
 *
 * This layer is the most expensive thing on screen by area — a full-window clear,
 * three drifting fog bands and three rotated beams every frame — and almost every
 * pixel of it is a soft gradient with no edge to sharpen. Drawing it at half
 * resolution and letting the compositor scale it up costs a quarter of the fill,
 * and measurably decides whether the page holds 60 fps: at full resolution this
 * layer took about 16 ms a frame and halved the frame rate on its own.
 *
 * Clamped so the upscale is 2x in device pixels whatever the display: half of CSS
 * pixels on a 1x screen, CSS pixels on a 2x one. The decorations are drawn large
 * and softly lit for this reason — at this scale a thin line would not survive.
 */
const DEEP_SCALE = 0.5;
const DEEP_RATIO_MIN = 0.5;
const DEEP_RATIO_MAX = 1;

interface Tone {
  readonly hue: number;
  readonly saturation: number;
  readonly lightness: number;
}

/**
 * The Halloween palette. Pumpkin orange and candle amber carry the light, witch
 * purple and ghost green carry the cold, and ember red sits on the sea floor.
 * Every colour on this layer is one of these five, and they are built into
 * sprites at startup: a `hsl(...)` string per frame would be an allocation.
 */
const PUMPKIN: Tone = { hue: 26, saturation: 96, lightness: 56 };
const AMBER: Tone = { hue: 40, saturation: 100, lightness: 64 };
const PURPLE: Tone = { hue: 278, saturation: 72, lightness: 58 };
const GHOST_GREEN: Tone = { hue: 104, saturation: 80, lightness: 54 };
const EMBER: Tone = { hue: 8, saturation: 88, lightness: 50 };

function tone(base: Tone, lightness: number, alpha: number): string {
  return `hsl(${base.hue} ${base.saturation}% ${lightness}% / ${alpha * 100}%)`;
}

/** Moon disc radius in pixels, as a fraction of the window width, and its limits. */
const MOON_RADIUS_FRACTION = 0.095;
const MOON_RADIUS_MIN = 80;
const MOON_RADIUS_MAX = 170;

/**
 * Halo sprite radius as a multiple of the disc radius. Every tenth here is fill
 * that grows with the square: the harvest moon is half again as wide as the old
 * white one, so the halo around it was trimmed to pay for the difference.
 */
const MOON_SPREAD = 1.95;

/**
 * Horizontal slices the disc is redrawn in. Each slice slides on its own slow
 * sine, which is what makes the moon wobble like light coming through water
 * rather than a circle sitting on glass.
 *
 * The slices are drawn at full alpha and overlap by a pixel. Both matter: at any
 * alpha below 1 the overlapping row blends twice and the moon wears a set of
 * bright horizontal stripes, and without the overlap a rounding crack opens
 * between slices instead. The halo is a separate sprite for the same reason —
 * it is one draw, so its brightness can breathe without striping.
 */
const MOON_SLICES = 24;

/** Radians of phase between one slice and the next. Small, so the wobble bends
 *  the disc smoothly instead of stepping it. */
const MOON_SLICE_PHASE = 0.26;

/** Moon centre, as fractions of the window. Off to one side, clear of the title. */
const MOON_X_FRACTION = 0.74;
const MOON_Y_FRACTION_OF_RADIUS = 1.1;

const BEAM_COUNT = 3;
/**
 * Resting angle of each beam in radians, measured from straight down. Positive
 * leans left, which is where the open water is: the moon sits on the right, so
 * beams leaning the other way would leave the screen immediately.
 */
const BEAM_ANGLES: readonly number[] = [0.52, 0.24, -0.14];
/** How far a beam swings either side of its resting angle, in radians. */
const BEAM_SWAY = 0.05;

/**
 * Bats. Big enough to read as bats rather than specks: the sprite is drawn
 * wingtip to wingtip, so the scale range is the wingspan range in pixels.
 */
const BAT_SPRITE_WIDTH = 128;
const BAT_SPRITE_HEIGHT = 78;
/** Wingspan in pixels is this fraction of the sprite width, times the scale. */
const BAT_WINGSPAN_MIN = 60;
const BAT_WINGSPAN_MAX = 120;
/** Wing poses, cycled to flap. */
const BAT_POSES = 4;
/** Flaps per second. */
const BAT_FLAP_RATE = 9;
/** The most bats in one flock, and the fewest. */
const FLOCK_MAX = 6;
const FLOCK_MIN = 3;
/** Seconds between one flock and the next. */
const FLIGHT_GAP_MIN = 15;
const FLIGHT_GAP_SPAN = 10;

/** Soft blobs per fog band, placed on a fixed pattern so the fog looks the same every run. */
const FOG_BLOBS = 10;

/** Spider web size in pixels, as a fraction of the window width, and its limits. */
const WEB_FRACTION = 0.18;
const WEB_MIN = 170;
const WEB_MAX = 300;
/** Spokes and rings in a corner web. */
const WEB_SPOKES = 7;
const WEB_RINGS = 6;

/** The spider on its thread: sprite size, where it hangs, and how far it bobs. */
const SPIDER_SIZE = 76;
const SPIDER_X_FRACTION = 0.17;
const SPIDER_HANG_FRACTION = 0.19;
const SPIDER_BOB = 26;

/** The thread it hangs on. A constant: a colour string built in `draw` is an allocation. */
const SPIDER_THREAD = tone(GHOST_GREEN, 80, 0.55);

/**
 * The graveyard along the bottom. Pumpkins and stones are placed on fixed
 * fractions of the width with fixed relative sizes, so the row is composed
 * rather than random: big, small, biggest, small, big, with stones in the gaps.
 */
const PUMPKIN_COUNT = 5;
const PUMPKIN_X_FRACTIONS: readonly number[] = [0.07, 0.25, 0.47, 0.68, 0.9];
const PUMPKIN_SCALES: readonly number[] = [0.88, 0.58, 1, 0.66, 0.8];
/** Width of the biggest pumpkin, as a fraction of the window width, and its limits. */
const PUMPKIN_FRACTION = 0.1;
const PUMPKIN_WIDTH_MIN = 100;
const PUMPKIN_WIDTH_MAX = 176;
/** Carved faces, cycled through the row so no two neighbours match. */
const PUMPKIN_FACES = 3;
/** Side of the square sprite a pumpkin is painted into, before scaling. */
const PUMPKIN_REF = 220;

/**
 * How bright a candle sits, how far it flickers, and how far a beat lifts it.
 *
 * `CANDLE_SPILL` is separate and deliberately low: it scales the wide glow that
 * leaks out around the gourd, which is full-screen-width fill along the bottom
 * edge and the one thing here that can lift the sea's black level. The carved
 * face takes the full brightness; the spill takes a fraction of it.
 */
const CANDLE_BASE = 0.6;
const CANDLE_FLICKER = 0.17;
const CANDLE_BEAT = 0.5;
const CANDLE_SPILL = 0.44;

const STONE_COUNT = 3;
const STONE_X_FRACTIONS: readonly number[] = [0.16, 0.58, 0.8];
const STONE_SCALES: readonly number[] = [0.82, 1, 0.7];
/** The stone that is carved `RIP`; the others get the usual illegible scratches. */
const STONE_WITH_RIP = 1;
const STONE_FRACTION = 0.072;
const STONE_WIDTH_MIN = 74;
const STONE_WIDTH_MAX = 126;
const STONE_REF_WIDTH = 150;
const STONE_REF_HEIGHT = 196;

/** The sheet ghost that crosses the sea: size, pace, and how long between visits. */
const GHOST_FRACTION = 0.17;
const GHOST_WIDTH_MIN = 170;
const GHOST_WIDTH_MAX = 320;
const GHOST_ASPECT = 1.45;
const GHOST_SPEED_MIN = 46;
const GHOST_SPEED_SPAN = 26;
const GHOST_ALPHA = 0.3;
const GHOST_GAP_MIN = 20;
const GHOST_GAP_SPAN = 20;

interface Bat {
  /** Seconds of flight left; zero or less means this slot is free. */
  life: number;
  x: number;
  y: number;
  /** Pixels per second, signed: the sign is also the direction the sprite faces. */
  vx: number;
  /** How far it bobs up and down as it flies, in pixels. */
  bob: number;
  phase: number;
  /** Wingspan in pixels, divided by the sprite width. */
  scale: number;
  /** Advances with time; its whole part picks the wing pose. */
  flap: number;
}

interface FogBand {
  sprite: HTMLCanvasElement;
  /** Top of the band in pixels. */
  y: number;
  /** Pixels per second, signed. */
  readonly speed: number;
  /** How far the band has drifted, kept inside one sprite width. */
  offset: number;
  readonly alpha: number;
}

interface Pumpkin {
  /** Centre of the pumpkin in pixels. */
  readonly x: number;
  readonly y: number;
  /** Drawn width in pixels, divided by the sprite width. */
  readonly scale: number;
  /** Which carved face this one wears. */
  readonly face: number;
  /** Offsets this candle's flicker from its neighbours'. */
  readonly phase: number;
}

interface Stone {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  /** Which stone sprite: the one carved `RIP`, or a scratched one. */
  readonly sprite: number;
  /** Radians of lean, so the row is not a fence. */
  readonly tilt: number;
}

interface Sheet {
  /** Seconds of drifting left; zero or less means no ghost is out. */
  life: number;
  x: number;
  y: number;
  /** Pixels per second, signed. */
  vx: number;
  phase: number;
}

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('Canvas 2D is not supported.');
  return context;
}

function sprite(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return canvas;
}

/** The warm glow around the harvest moon. One draw, so its brightness can breathe. */
function buildHalo(radius: number): HTMLCanvasElement {
  const size = Math.ceil(radius * MOON_SPREAD * 2);
  const canvas = sprite(size, size);
  const context = context2d(canvas);
  const centre = size / 2;
  const halo = context.createRadialGradient(centre, centre, radius * 0.58, centre, centre, centre);
  halo.addColorStop(0, tone(PUMPKIN, 58, 0.46));
  halo.addColorStop(0.3, tone(PUMPKIN, 52, 0.26));
  halo.addColorStop(0.62, tone(EMBER, 44, 0.1));
  halo.addColorStop(1, tone(EMBER, 42, 0));
  context.fillStyle = halo;
  context.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * The harvest moon's face: a big orange disc with craters darker than the face
 * around them. Its height is a whole number of slices, so every slice lands on
 * an exact source row and no resampling seam can appear between them.
 */
function buildDisc(radius: number): HTMLCanvasElement {
  const size = Math.ceil((radius * 2.2) / MOON_SLICES) * MOON_SLICES;
  const canvas = sprite(size, size);
  const context = context2d(canvas);
  const centre = size / 2;

  // A soft rim rather than a cut edge: the surface is above it, not glass.
  const disc = context.createRadialGradient(centre, centre, 0, centre, centre, radius);
  disc.addColorStop(0, tone(AMBER, 86, 0.95));
  disc.addColorStop(0.46, tone(AMBER, 72, 0.94));
  disc.addColorStop(0.82, tone(PUMPKIN, 58, 0.84));
  disc.addColorStop(0.95, tone(EMBER, 48, 0.48));
  disc.addColorStop(1, tone(EMBER, 44, 0));
  context.fillStyle = disc;
  context.fillRect(0, 0, size, size);

  // Craters, darker than the face: a harvest moon with a surface, not a lamp.
  // Kept inside 0.7 of the radius so none of them touches the soft rim.
  const craters: readonly (readonly [number, number, number])[] = [
    [-0.3, -0.28, 0.36],
    [0.26, 0.08, 0.3],
    [-0.1, 0.34, 0.24],
    [0.34, -0.36, 0.17],
    [-0.42, 0.14, 0.14],
  ];
  for (const [dx, dy, spread] of craters) {
    const x = centre + dx * radius;
    const y = centre + dy * radius;
    const patch = context.createRadialGradient(x, y, 0, x, y, radius * spread);
    patch.addColorStop(0, tone(EMBER, 30, 0.5));
    patch.addColorStop(0.62, tone(EMBER, 32, 0.26));
    patch.addColorStop(1, tone(EMBER, 34, 0));
    context.fillStyle = patch;
    context.fillRect(0, 0, size, size);
  }
  return canvas;
}

/** One moonbeam, hanging from the top of the sprite and fading into the deep. */
function buildBeam(width: number, height: number): HTMLCanvasElement {
  const canvas = sprite(width, height);
  const context = context2d(canvas);

  const fall = context.createLinearGradient(0, 0, 0, canvas.height);
  fall.addColorStop(0, tone(AMBER, 78, 0.6));
  fall.addColorStop(0.28, tone(PUMPKIN, 62, 0.34));
  fall.addColorStop(0.68, tone(PURPLE, 58, 0.13));
  fall.addColorStop(1, tone(PURPLE, 54, 0));
  context.fillStyle = fall;
  context.fillRect(0, 0, canvas.width, canvas.height);

  // Keep only the middle of the shaft, so the sides are soft instead of sheared.
  const sides = context.createLinearGradient(0, 0, canvas.width, 0);
  sides.addColorStop(0, 'rgb(0 0 0 / 0%)');
  sides.addColorStop(0.5, 'rgb(0 0 0 / 100%)');
  sides.addColorStop(1, 'rgb(0 0 0 / 0%)');
  context.globalCompositeOperation = 'destination-in';
  context.fillStyle = sides;
  context.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * A band of fog. Every blob is painted a second time one sprite width away, so
 * the band tiles seamlessly and can be scrolled forever with two draws, and the
 * whole band is then masked to fade out away from the ground it clings to.
 *
 * @param rising true for fog on the ground, which is thickest at the bottom of
 *   the band; false for haze at the surface, which is thickest at the top
 */
function buildFog(width: number, height: number, base: Tone, rising: boolean): HTMLCanvasElement {
  const canvas = sprite(width, height);
  const context = context2d(canvas);
  for (let i = 0; i < FOG_BLOBS; i += 1) {
    // Irrational strides, so the blobs never line up into a visible rhythm.
    const t = (i * 0.6180339887) % 1;
    const x = t * canvas.width;
    const y = canvas.height * (0.3 + 0.45 * ((i * 0.4142135624) % 1));
    const spread = canvas.height * (0.5 + 0.5 * ((i * 0.7320508076) % 1));
    for (const centreX of [x, x - canvas.width, x + canvas.width]) {
      const fog = context.createRadialGradient(centreX, y, 0, centreX, y, spread);
      fog.addColorStop(0, tone(base, i % 2 === 0 ? base.lightness : base.lightness - 10, 0.3));
      fog.addColorStop(0.55, tone(base, base.lightness - 12, 0.13));
      fog.addColorStop(1, tone(base, base.lightness - 14, 0));
      context.fillStyle = fog;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
  }

  // Ground fog lies on the ground: mask the band so it thins out as it climbs.
  const mask = context.createLinearGradient(0, 0, 0, canvas.height);
  mask.addColorStop(rising ? 0 : 1, 'rgb(0 0 0 / 0%)');
  mask.addColorStop(rising ? 0.55 : 0.45, 'rgb(0 0 0 / 62%)');
  mask.addColorStop(rising ? 1 : 0, 'rgb(0 0 0 / 100%)');
  context.globalCompositeOperation = 'destination-in';
  context.fillStyle = mask;
  context.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * A bat for one wing pose, drawn wingtip to wingtip across the sprite.
 *
 * The body is near-black and the edges carry a thin purple rim light. That rim is
 * the whole reason you can see a bat here: a plain silhouette reads against the
 * moon and vanishes over dark water, so the shape is lit from behind instead.
 */
function buildBat(pose: number): HTMLCanvasElement {
  const canvas = sprite(BAT_SPRITE_WIDTH, BAT_SPRITE_HEIGHT);
  const context = context2d(canvas);
  const cx = canvas.width / 2;
  const cy = canvas.height * 0.54;
  // Wingtip height through the flap: up, level, down, level.
  const lift = [18, 2, -14, 2][pose];
  const reach = canvas.width / 2 - 4;

  function wings(): void {
    for (const side of [-1, 1]) {
      context.beginPath();
      context.moveTo(cx + side * 4, cy - 10);
      // Out along the leading edge to the wingtip.
      context.quadraticCurveTo(cx + side * reach * 0.46, cy - 14 - lift * 0.7, cx + side * reach, cy - lift);
      // Back along the trailing edge, scalloped between the finger bones.
      context.quadraticCurveTo(cx + side * reach * 0.8, cy + 9 - lift * 0.4, cx + side * reach * 0.63, cy + 3 - lift * 0.3);
      context.quadraticCurveTo(cx + side * reach * 0.5, cy + 13 - lift * 0.2, cx + side * reach * 0.37, cy + 6 - lift * 0.1);
      context.quadraticCurveTo(cx + side * reach * 0.26, cy + 15, cx + side * reach * 0.14, cy + 8);
      context.quadraticCurveTo(cx + side * 8, cy + 13, cx + side * 4, cy + 8);
      context.closePath();
      context.fill();
    }
  }

  function body(): void {
    context.beginPath();
    context.ellipse(cx, cy, 6, 14, 0, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.ellipse(cx, cy - 13, 5, 5, 0, 0, Math.PI * 2);
    context.fill();
    for (const side of [-1, 1]) {
      context.beginPath();
      context.moveTo(cx + side * 1, cy - 16);
      context.lineTo(cx + side * 4.4, cy - 26);
      context.lineTo(cx + side * 5.8, cy - 15.5);
      context.closePath();
      context.fill();
    }
  }

  // The rim first, wider and blurred, so the body lands inside it and only a thin
  // edge of purple is left showing all the way round.
  context.filter = 'blur(2.4px)';
  context.fillStyle = tone(PURPLE, 68, 0.95);
  context.lineWidth = 7;
  context.strokeStyle = tone(PURPLE, 70, 0.95);
  wings();
  context.stroke();
  body();
  context.stroke();

  // A hair of blur on the body too: a razor edge would be the one hard thing here.
  context.filter = 'blur(0.8px)';
  context.fillStyle = 'rgb(7 3 14 / 97%)';
  wings();
  body();
  return canvas;
}

/**
 * A quarter web for a corner, spun from the origin of the sprite. Faint and
 * glowing: it is drawn additively, so it catches the light rather than hanging
 * as grey thread over the water.
 */
function buildWeb(size: number): HTMLCanvasElement {
  const canvas = sprite(size, size);
  const context = context2d(canvas);
  context.filter = 'blur(0.9px)';
  context.lineCap = 'round';

  // Radii first, out from the corner. Each one fades as it goes, so the web
  // thins into the dark instead of ending in seven lines all stopping together
  // on the edge of the sprite.
  context.lineWidth = 2.1;
  for (let i = 0; i < WEB_SPOKES; i += 1) {
    const angle = (i / (WEB_SPOKES - 1)) * (Math.PI / 2);
    const tipX = Math.cos(angle) * size;
    const tipY = Math.sin(angle) * size;
    const fade = context.createLinearGradient(0, 0, tipX, tipY);
    fade.addColorStop(0, tone(GHOST_GREEN, 80, 0.5));
    fade.addColorStop(0.55, tone(GHOST_GREEN, 76, 0.26));
    fade.addColorStop(1, tone(GHOST_GREEN, 74, 0));
    context.strokeStyle = fade;
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(tipX, tipY);
    context.stroke();
  }

  // Then the rings, sagging inwards between one radius and the next, fading the
  // same way the radii do.
  context.lineWidth = 1.7;
  for (let ring = 1; ring <= WEB_RINGS; ring += 1) {
    // Wider apart further out, the way a real web is spun.
    const radius = size * (ring / WEB_RINGS) ** 1.35;
    context.strokeStyle = tone(GHOST_GREEN, 76, 0.07 + 0.4 * (1 - ring / WEB_RINGS) ** 1.4);
    context.beginPath();
    for (let i = 0; i < WEB_SPOKES - 1; i += 1) {
      const a = (i / (WEB_SPOKES - 1)) * (Math.PI / 2);
      const b = ((i + 1) / (WEB_SPOKES - 1)) * (Math.PI / 2);
      const mid = (a + b) / 2;
      if (i === 0) context.moveTo(Math.cos(a) * radius, Math.sin(a) * radius);
      context.quadraticCurveTo(
        Math.cos(mid) * radius * 0.84,
        Math.sin(mid) * radius * 0.84,
        Math.cos(b) * radius,
        Math.sin(b) * radius,
      );
    }
    context.stroke();
  }
  return canvas;
}

/** The spider: a dark body with a purple rim, and eight legs. */
function buildSpider(size: number): HTMLCanvasElement {
  const canvas = sprite(size, size);
  const context = context2d(canvas);
  const cx = size / 2;
  const cy = size * 0.56;
  const body = size * 0.17;

  context.filter = 'blur(0.7px)';
  context.lineCap = 'round';

  // Legs: four a side, reaching up over the body and down past it.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i += 1) {
      const spread = size * (0.3 + i * 0.07);
      const knee = cy - size * (0.17 - i * 0.1);
      const foot = cy + size * (0.04 + i * 0.12);
      for (const pass of [0, 1]) {
        // Twice: a wide purple pass for the rim, a dark pass inside it.
        context.strokeStyle = pass === 0 ? tone(PURPLE, 66, 0.9) : 'rgb(8 4 16 / 96%)';
        context.lineWidth = pass === 0 ? size * 0.075 : size * 0.042;
        context.beginPath();
        context.moveTo(cx + side * body * 0.5, cy);
        context.quadraticCurveTo(cx + side * spread * 0.72, knee, cx + side * spread, foot);
        context.stroke();
      }
    }
  }

  // Abdomen and head, rim then body, so a thin purple edge is left showing.
  for (const pass of [0, 1]) {
    context.fillStyle = pass === 0 ? tone(PURPLE, 66, 0.92) : 'rgb(8 4 16 / 97%)';
    const grow = pass === 0 ? size * 0.035 : 0;
    context.beginPath();
    context.ellipse(cx, cy + body * 0.45, body + grow, body * 1.2 + grow, 0, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.ellipse(cx, cy - body * 0.75, body * 0.62 + grow, body * 0.55 + grow, 0, 0, Math.PI * 2);
    context.fill();
  }

  // Two small eyes, the only bright thing on it.
  context.filter = 'blur(0.4px)';
  context.fillStyle = tone(AMBER, 76, 0.9);
  for (const side of [-1, 1]) {
    context.beginPath();
    context.ellipse(cx + side * body * 0.26, cy - body * 0.92, body * 0.13, body * 0.13, 0, 0, Math.PI * 2);
    context.fill();
  }
  return canvas;
}

/**
 * The carved face of a jack-o'-lantern, as a path on the given context. Used
 * twice per pumpkin: once to cut the holes out of the body, once to fill them
 * with candlelight.
 */
function facePath(context: CanvasRenderingContext2D, face: number, cx: number, cy: number, unit: number): void {
  context.beginPath();

  // Eyes. Triangles, slanted the other way, or round.
  for (const side of [-1, 1]) {
    const ex = cx + side * unit * 0.34;
    const ey = cy - unit * 0.22;
    if (face === 2) {
      context.moveTo(ex - unit * 0.17, ey - unit * 0.1);
      context.lineTo(ex + unit * 0.17, ey - unit * 0.02);
      context.lineTo(ex + side * unit * 0.04, ey + unit * 0.15);
      context.closePath();
    } else if (face === 1) {
      context.moveTo(ex, ey - unit * 0.17);
      context.lineTo(ex + unit * 0.17, ey + unit * 0.12);
      context.lineTo(ex - unit * 0.17, ey + unit * 0.12);
      context.closePath();
    } else {
      context.moveTo(ex, ey - unit * 0.18);
      context.lineTo(ex + unit * 0.19, ey + unit * 0.13);
      context.lineTo(ex, ey + unit * 0.07);
      context.lineTo(ex - unit * 0.19, ey + unit * 0.13);
      context.closePath();
    }
  }

  // A little triangular nose.
  context.moveTo(cx, cy + unit * 0.02);
  context.lineTo(cx + unit * 0.1, cy + unit * 0.2);
  context.lineTo(cx - unit * 0.1, cy + unit * 0.2);
  context.closePath();

  // The mouth: a wide grin with teeth left standing in it.
  const mouthWidth = unit * 0.62;
  const top = cy + unit * 0.34;
  const teeth = face === 1 ? 4 : 5;
  context.moveTo(cx - mouthWidth, top);
  for (let i = 0; i < teeth; i += 1) {
    const x0 = cx - mouthWidth + (i * 2 * mouthWidth) / teeth;
    const x1 = cx - mouthWidth + ((i + 1) * 2 * mouthWidth) / teeth;
    // The grin sags towards the corners, so it is a smile and not a ruler.
    const sag = unit * 0.26 * (1 - Math.abs((x0 + x1) / 2 - cx) / mouthWidth) ** 0.6;
    context.lineTo(x0, top + sag * 0.3);
    context.lineTo((x0 + x1) / 2, top + sag + unit * 0.12);
    context.lineTo(x1, top + sag * 0.3);
  }
  context.closePath();
}

/**
 * A carved pumpkin with its face cut clean through, so whatever is drawn behind
 * it shows out of the holes. That is how the candle gets out.
 */
function buildPumpkinBody(face: number): HTMLCanvasElement {
  const canvas = sprite(PUMPKIN_REF, PUMPKIN_REF);
  const context = context2d(canvas);
  const cx = PUMPKIN_REF / 2;
  const cy = PUMPKIN_REF * 0.62;
  const rx = PUMPKIN_REF * 0.42;
  const ry = PUMPKIN_REF * 0.33;

  // Stem first, so the body overlaps its foot.
  context.fillStyle = 'hsl(96 42% 24%)';
  context.beginPath();
  context.moveTo(cx - PUMPKIN_REF * 0.045, cy - ry * 0.86);
  context.quadraticCurveTo(cx - PUMPKIN_REF * 0.02, cy - ry * 1.5, cx + PUMPKIN_REF * 0.06, cy - ry * 1.62);
  context.quadraticCurveTo(cx + PUMPKIN_REF * 0.015, cy - ry * 1.3, cx + PUMPKIN_REF * 0.05, cy - ry * 0.84);
  context.closePath();
  context.fill();

  // The body: lit from the top left, falling to ember at the bottom.
  const skin = context.createRadialGradient(cx - rx * 0.3, cy - ry * 0.45, 0, cx, cy, rx * 1.15);
  skin.addColorStop(0, tone(PUMPKIN, 62, 1));
  skin.addColorStop(0.5, tone(PUMPKIN, 50, 1));
  skin.addColorStop(0.84, tone(EMBER, 38, 1));
  skin.addColorStop(1, tone(EMBER, 26, 1));
  context.fillStyle = skin;
  context.beginPath();
  context.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  context.fill();

  // Ribs: darker seams down the gourd, plus a highlight on the leftmost one.
  context.filter = 'blur(2px)';
  for (const offset of [-0.72, -0.34, 0.34, 0.72]) {
    context.fillStyle = tone(EMBER, 32, 0.34);
    context.beginPath();
    context.ellipse(cx + rx * offset, cy, rx * 0.09, ry * 0.97, 0, 0, Math.PI * 2);
    context.fill();
  }
  context.fillStyle = tone(AMBER, 72, 0.18);
  context.beginPath();
  context.ellipse(cx - rx * 0.52, cy - ry * 0.1, rx * 0.14, ry * 0.6, 0, 0, Math.PI * 2);
  context.fill();
  context.filter = 'none';

  // Cut the face clean through the body.
  context.globalCompositeOperation = 'destination-out';
  context.fillStyle = '#000';
  facePath(context, face, cx, cy + ry * 0.04, rx);
  context.fill();
  return canvas;
}

/** The same face, filled with candlelight, to lay back over the hole it came from. */
function buildPumpkinFace(face: number): HTMLCanvasElement {
  const canvas = sprite(PUMPKIN_REF, PUMPKIN_REF);
  const context = context2d(canvas);
  const cx = PUMPKIN_REF / 2;
  const cy = PUMPKIN_REF * 0.62;
  const rx = PUMPKIN_REF * 0.42;
  const ry = PUMPKIN_REF * 0.33;

  context.filter = 'blur(2.6px)';
  context.fillStyle = tone(AMBER, 72, 0.95);
  facePath(context, face, cx, cy + ry * 0.04, rx);
  context.fill();
  // A second, tighter pass: a hot centre inside the glow.
  context.filter = 'blur(0.9px)';
  context.fillStyle = tone(AMBER, 88, 0.8);
  facePath(context, face, cx, cy + ry * 0.04, rx);
  context.fill();
  return canvas;
}

/**
 * The candle itself: a warm glow that leaks out around the whole gourd.
 *
 * The spread is kept tight because this is drawn once per pumpkin per frame and
 * costs the square of it: at twice the gourd's width, five candles are half a
 * screen of alpha blending on their own.
 */
function buildCandle(): HTMLCanvasElement {
  const canvas = sprite(PUMPKIN_REF * 1.5, PUMPKIN_REF * 1.5);
  const context = context2d(canvas);
  const centre = canvas.width / 2;
  const glow = context.createRadialGradient(centre, centre, 0, centre, centre, centre);
  glow.addColorStop(0, tone(AMBER, 70, 0.62));
  glow.addColorStop(0.22, tone(PUMPKIN, 58, 0.34));
  glow.addColorStop(0.55, tone(PUMPKIN, 50, 0.1));
  glow.addColorStop(1, tone(EMBER, 44, 0));
  context.fillStyle = glow;
  context.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * A tombstone. Cold stone against all that orange, with the fog meeting it at
 * the foot and a faint green glow picking out the carving.
 *
 * @param rip true for the stone that says so
 */
function buildStone(rip: boolean): HTMLCanvasElement {
  const canvas = sprite(STONE_REF_WIDTH, STONE_REF_HEIGHT);
  const context = context2d(canvas);
  const w = STONE_REF_WIDTH;
  const h = STONE_REF_HEIGHT;
  const shoulder = h * 0.36;

  const face = context.createLinearGradient(0, 0, w, h);
  face.addColorStop(0, 'hsl(276 16% 38%)');
  face.addColorStop(0.45, 'hsl(272 14% 28%)');
  face.addColorStop(1, 'hsl(270 18% 16%)');
  context.fillStyle = face;
  context.beginPath();
  context.moveTo(w * 0.1, h);
  context.lineTo(w * 0.1, shoulder);
  // The rounded head of the stone.
  context.arc(w / 2, shoulder, w * 0.4, Math.PI, 0);
  context.lineTo(w * 0.9, h);
  context.closePath();
  context.fill();

  // A lit left edge, so the slab has a thickness.
  context.fillStyle = 'hsl(280 20% 48% / 40%)';
  context.beginPath();
  context.moveTo(w * 0.1, h);
  context.lineTo(w * 0.1, shoulder);
  context.arc(w / 2, shoulder, w * 0.4, Math.PI, Math.PI * 1.25);
  context.lineTo(w * 0.22, h);
  context.closePath();
  context.fill();

  context.textAlign = 'center';
  context.filter = 'blur(0.6px)';
  if (rip) {
    // Carved: a dark cut with a faint green glow coming out of it.
    context.font = `600 ${Math.round(h * 0.2)}px Georgia, 'Times New Roman', serif`;
    context.fillStyle = 'rgb(10 6 16 / 70%)';
    context.fillText('RIP', w / 2, shoulder + h * 0.1);
    context.fillStyle = tone(GHOST_GREEN, 70, 0.3);
    context.fillText('RIP', w / 2, shoulder + h * 0.1 - 1.5);
  } else {
    // Weathered past reading: a few scratched lines where the name was.
    context.strokeStyle = 'rgb(12 7 20 / 55%)';
    context.lineWidth = h * 0.016;
    for (let i = 0; i < 4; i += 1) {
      const y = shoulder + h * (0.02 + i * 0.09);
      const half = w * (0.26 - i * 0.03);
      context.beginPath();
      context.moveTo(w / 2 - half, y);
      context.lineTo(w / 2 + half, y);
      context.stroke();
    }
  }
  return canvas;
}

/**
 * The big sheet ghost that crosses the sea: a hooded figure with hollow eyes and
 * a hem torn into points. Translucent, so the water and the notes show through it.
 */
function buildSheet(width: number): HTMLCanvasElement {
  const height = width * GHOST_ASPECT;
  const canvas = sprite(width, height);
  const context = context2d(canvas);
  const cx = width / 2;
  const head = width * 0.3;
  const top = height * 0.1;
  const hem = height * 0.86;

  context.filter = `blur(${Math.max(1.5, width * 0.012)}px)`;

  // The sheet: a domed head, shoulders that fall away, and a ragged hem.
  context.beginPath();
  context.moveTo(cx - head, top + head);
  context.arc(cx, top + head, head, Math.PI, 0);
  context.quadraticCurveTo(cx + head * 1.5, height * 0.52, cx + head * 1.28, hem);
  const points = 5;
  for (let i = 0; i < points; i += 1) {
    const x0 = cx + head * 1.28 - (i * head * 2.56) / points;
    const x1 = cx + head * 1.28 - ((i + 1) * head * 2.56) / points;
    // Alternating: a point hanging down, then a notch cut up into the sheet.
    const dip = i % 2 === 0 ? height * 0.1 : -height * 0.045;
    context.quadraticCurveTo((x0 + x1) / 2, hem + dip, x1, hem);
  }
  context.quadraticCurveTo(cx - head * 1.5, height * 0.52, cx - head, top + head);
  context.closePath();

  const cloth = context.createLinearGradient(0, top, 0, hem);
  cloth.addColorStop(0, 'hsl(140 24% 96% / 92%)');
  cloth.addColorStop(0.42, tone(GHOST_GREEN, 86, 0.6));
  cloth.addColorStop(1, tone(GHOST_GREEN, 70, 0.14));
  context.fillStyle = cloth;
  context.fill();

  // Hollow eyes and a long open mouth: dark, so they read against the sheet.
  context.fillStyle = 'rgb(6 14 8 / 62%)';
  for (const side of [-1, 1]) {
    context.beginPath();
    context.ellipse(cx + side * head * 0.38, top + head * 0.95, head * 0.17, head * 0.26, 0, 0, Math.PI * 2);
    context.fill();
  }
  context.beginPath();
  context.ellipse(cx, top + head * 1.55, head * 0.16, head * 0.22, 0, 0, Math.PI * 2);
  context.fill();
  return canvas;
}

/** Draws the moon, the beams, the bats, the graveyard and the fog, behind everything else. */
export class HauntedDeep {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly bats: Bat[] = [];
  /** The one bat that never leaves: it flutters around the moon for ever. */
  private readonly moonBat: Bat = { life: Infinity, x: 0, y: 0, vx: 0, bob: 0, phase: 0, scale: 0.6, flap: 0 };
  private readonly sheet: Sheet = { life: 0, x: 0, y: 0, vx: 0, phase: 0 };
  private batSprites: HTMLCanvasElement[] = [];
  private halo: HTMLCanvasElement | null = null;
  private disc: HTMLCanvasElement | null = null;
  private beam: HTMLCanvasElement | null = null;
  private web: HTMLCanvasElement | null = null;
  private spider: HTMLCanvasElement | null = null;
  private sheetSprite: HTMLCanvasElement | null = null;
  private candle: HTMLCanvasElement | null = null;
  private pumpkinBodies: HTMLCanvasElement[] = [];
  private pumpkinFaces: HTMLCanvasElement[] = [];
  private stoneSprites: HTMLCanvasElement[] = [];
  private fog: FogBand[] = [];
  private pumpkins: Pumpkin[] = [];
  private stones: Stone[] = [];
  private width = 0;
  private height = 0;
  private ratio = 1;
  private moonRadius = 0;
  private moonX = 0;
  private moonY = 0;
  private webSize = 0;
  private spiderX = 0;
  private spiderY = 0;
  private pumpkinWidth = 0;
  private stoneWidth = 0;
  private sheetWidth = 0;
  /** Seconds on the field clock when the next flock sets off. */
  private nextFlightAt = FLIGHT_GAP_MIN + Math.random() * FLIGHT_GAP_SPAN;
  /** Seconds on that clock when the next sheet ghost drifts in. */
  private nextSheetAt = GHOST_GAP_MIN * 0.3 + Math.random() * GHOST_GAP_SPAN;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.context = context2d(canvas);
    for (let i = 0; i < FLOCK_MAX; i += 1) {
      this.bats.push({ life: 0, x: 0, y: 0, vx: 0, bob: 0, phase: 0, scale: 1, flap: 0 });
    }
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /**
   * Draws one frame.
   *
   * @param dt seconds since the previous frame
   * @param time seconds since the page came alive
   * @param beatPhase where the groove is between one beat and the next, 0 at the
   *   beat and approaching 1 just before the next one. The candles pulse on it.
   */
  draw(dt: number, time: number, beatPhase: number): void {
    const context = this.context;
    const motion = motionScale();
    context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    context.globalCompositeOperation = 'source-over';
    context.globalAlpha = 1;
    context.clearRect(0, 0, this.width, this.height);

    // Back to front. The beams go on before the moon: light comes from behind the
    // disc, and a beam drawn over its bright face leaves a visible wedge across
    // it instead. The fog goes on last of all, so it rolls over the feet of the
    // stones and the pumpkins rather than under them.
    this.drawSurfaceHaze(dt, motion);
    this.drawBeams(time, motion);
    this.drawMoon(time, motion);
    this.drawSheet(dt, time, motion);
    this.drawBats(dt, time, motion);
    this.drawWebs(time, motion);
    this.drawStones();
    this.drawPumpkins(time, beatPhase, motion);
    this.drawGroundFog(dt, motion);

    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
  }

  /** The first fog band, the haze up at the surface. */
  private drawSurfaceHaze(dt: number, motion: number): void {
    const band = this.fog[0];
    if (band === undefined) return;
    this.scrollFog(band, dt, motion);
  }

  /** The thick stuff on the ground, which is every band after the first. */
  private drawGroundFog(dt: number, motion: number): void {
    for (let i = 1; i < this.fog.length; i += 1) {
      this.scrollFog(this.fog[i], dt, motion);
    }
  }

  private scrollFog(band: FogBand, dt: number, motion: number): void {
    const context = this.context;
    const span = band.sprite.width;
    band.offset = (((band.offset + band.speed * dt * motion) % span) + span) % span;
    context.globalAlpha = band.alpha;
    // Two draws cover the window whatever the offset, because the sprite tiles.
    context.drawImage(band.sprite, band.offset - span, band.y);
    context.drawImage(band.sprite, band.offset, band.y);
  }

  private drawMoon(time: number, motion: number): void {
    const halo = this.halo;
    const disc = this.disc;
    if (halo === null || disc === null) return;
    const context = this.context;

    context.globalAlpha = 0.82 + 0.1 * Math.sin(time * 0.12 * motion);
    context.drawImage(halo, this.moonX - halo.width / 2, this.moonY - halo.height / 2);

    const wobble = this.moonRadius * 0.035;
    const left = this.moonX - disc.width / 2;
    const source = disc.height / MOON_SLICES;

    // The slices must abut on exact device rows. A fractional row either leaves a
    // hairline crack or covers the row twice, and the sprite is semi-transparent,
    // so covering a row twice blends it twice and the moon ends up wearing a set
    // of bright horizontal stripes. Rounding the slice height to whole device
    // pixels and starting from a whole device row is what keeps the face clean.
    const rows = Math.max(1, Math.round(source * this.ratio));
    const height = rows / this.ratio;
    const top = Math.round((this.moonY - disc.height / 2) * this.ratio) / this.ratio;

    context.globalAlpha = 1;
    for (let i = 0; i < MOON_SLICES; i += 1) {
      // Each slice lags the one above it, so the wobble travels down the face.
      const shift = Math.sin(time * 0.55 * motion + i * MOON_SLICE_PHASE) * wobble;
      context.drawImage(disc, 0, i * source, disc.width, source, left + shift, top + i * height, disc.width, height);
    }
  }

  private drawBeams(time: number, motion: number): void {
    const beam = this.beam;
    if (beam === null) return;
    const context = this.context;
    context.globalCompositeOperation = 'lighter';
    for (let i = 0; i < BEAM_COUNT; i += 1) {
      const angle = BEAM_ANGLES[i] + Math.sin(time * (0.07 + i * 0.013) * motion + i * 1.7) * BEAM_SWAY;
      context.globalAlpha = 0.12 + 0.04 * Math.sin(time * 0.09 * motion + i * 2.1);
      context.save();
      context.translate(this.moonX, this.moonY);
      context.rotate(angle);
      context.drawImage(beam, -beam.width / 2, -this.moonRadius * 0.3);
      context.restore();
    }
    context.globalCompositeOperation = 'source-over';
  }

  private drawWebs(time: number, motion: number): void {
    const web = this.web;
    const spider = this.spider;
    const context = this.context;

    if (web !== null) {
      // Additive, so the web catches light instead of hanging as grey thread.
      context.globalCompositeOperation = 'lighter';
      context.globalAlpha = 0.72 + 0.08 * Math.sin(time * 0.21 * motion);
      context.drawImage(web, 0, 0, this.webSize, this.webSize);
      context.save();
      // The same corner, mirrored into the other one.
      context.translate(this.width, 0);
      context.scale(-1, 1);
      context.drawImage(web, 0, 0, this.webSize, this.webSize);
      context.restore();
      context.globalCompositeOperation = 'source-over';
    }

    if (spider === null) return;
    const y = this.spiderY + Math.sin(time * 0.52 * motion) * SPIDER_BOB * motion;
    // The thread, down from the top edge to the spider's back.
    context.globalAlpha = 0.5;
    context.strokeStyle = SPIDER_THREAD;
    context.lineWidth = 1.4;
    context.beginPath();
    context.moveTo(this.spiderX, 0);
    context.lineTo(this.spiderX, y);
    context.stroke();
    context.globalAlpha = 1;
    context.drawImage(spider, this.spiderX - SPIDER_SIZE / 2, y - SPIDER_SIZE * 0.3, SPIDER_SIZE, SPIDER_SIZE);
  }

  private drawStones(): void {
    const context = this.context;
    context.globalAlpha = 1;
    for (const stone of this.stones) {
      const art = this.stoneSprites[stone.sprite];
      if (art === undefined) continue;
      const width = this.stoneWidth * stone.scale;
      const height = (width / STONE_REF_WIDTH) * STONE_REF_HEIGHT;
      context.save();
      context.translate(stone.x, stone.y);
      context.rotate(stone.tilt);
      context.drawImage(art, -width / 2, -height, width, height);
      context.restore();
    }
  }

  private drawPumpkins(time: number, beatPhase: number, motion: number): void {
    const candle = this.candle;
    if (candle === null) return;
    const context = this.context;

    // Sharp at the beat, gone before the next one: the pulse is a swell in the
    // candle, not a switch. Cubed, so it lands rather than wafts.
    const pulse = (1 - Math.min(1, Math.max(0, beatPhase))) ** 3;

    for (const pumpkin of this.pumpkins) {
      const body = this.pumpkinBodies[pumpkin.face];
      const face = this.pumpkinFaces[pumpkin.face];
      if (body === undefined || face === undefined) continue;

      // Two slow rates beating against each other, as everything here flickers:
      // never an on and an off, even with a beat under it.
      const flicker =
        Math.sin(time * 3.1 * motion + pumpkin.phase) * 0.6 + Math.sin(time * 5.7 * motion + pumpkin.phase * 2.3) * 0.4;
      const lit = CANDLE_BASE + flicker * CANDLE_FLICKER + pulse * CANDLE_BEAT;
      const width = this.pumpkinWidth * pumpkin.scale;
      const unit = width / PUMPKIN_REF;

      // The glow goes on before the gourd, so it shines out of the carved holes.
      const glowSize = candle.width * unit;
      context.globalCompositeOperation = 'lighter';
      context.globalAlpha = Math.min(1, lit * CANDLE_SPILL);
      context.drawImage(candle, pumpkin.x - glowSize / 2, pumpkin.y - glowSize * 0.52, glowSize, glowSize);

      context.globalCompositeOperation = 'source-over';
      context.globalAlpha = 1;
      context.drawImage(body, pumpkin.x - width / 2, pumpkin.y - width, width, width);

      context.globalCompositeOperation = 'lighter';
      context.globalAlpha = Math.min(1, lit);
      context.drawImage(face, pumpkin.x - width / 2, pumpkin.y - width, width, width);
    }
    context.globalCompositeOperation = 'source-over';
    context.globalAlpha = 1;
  }

  private drawSheet(dt: number, time: number, motion: number): void {
    const art = this.sheetSprite;
    if (art === null) return;
    // A whole figure crossing the screen is a big movement, so when less of it is
    // asked for the ghost stays wherever ghosts wait.
    if (!prefersReducedMotion() && this.sheet.life <= 0 && time >= this.nextSheetAt) this.launchSheet(time);
    if (this.sheet.life <= 0) return;

    this.sheet.life -= dt;
    this.sheet.x += this.sheet.vx * dt * motion;

    const context = this.context;
    const width = this.sheetWidth;
    const height = width * GHOST_ASPECT;
    // The wobble is a lean and a stretch rather than a wave through the cloth:
    // one draw inside a transform, where slicing it would stripe a sprite this
    // translucent the way it would stripe the moon.
    const lean = Math.sin(time * 0.9 * motion + this.sheet.phase) * 0.07;
    const stretch = 1 + Math.sin(time * 1.3 * motion + this.sheet.phase * 1.7) * 0.05;
    const drift = Math.sin(time * 0.6 * motion + this.sheet.phase * 0.5) * height * 0.04;

    context.globalAlpha = GHOST_ALPHA;
    context.save();
    context.translate(this.sheet.x, this.sheet.y + drift);
    context.rotate(lean);
    context.scale(this.sheet.vx < 0 ? -1 : 1, stretch);
    context.drawImage(art, -width / 2, -height / 2, width, height);
    context.restore();
    context.globalAlpha = 1;
  }

  private launchSheet(time: number): void {
    const rightward = Math.random() < 0.5;
    const speed = GHOST_SPEED_MIN + Math.random() * GHOST_SPEED_SPAN;
    const edge = this.sheetWidth;
    this.sheet.vx = rightward ? speed : -speed;
    this.sheet.x = rightward ? -edge : this.width + edge;
    // Across the open water, clear of the moon above and the graveyard below.
    this.sheet.y = this.height * (0.4 + Math.random() * 0.2);
    this.sheet.phase = Math.random() * Math.PI * 2;
    this.sheet.life = (this.width + edge * 2) / speed;
    this.nextSheetAt = time + this.sheet.life + GHOST_GAP_MIN + Math.random() * GHOST_GAP_SPAN;
  }

  private drawBats(dt: number, time: number, motion: number): void {
    if (!prefersReducedMotion() && time >= this.nextFlightAt) this.launchFlight(time);

    const context = this.context;
    context.globalAlpha = 1;

    // The resident bat: a slow lopsided orbit of the moon, so the screen is never
    // without a bat even between flocks.
    const bat = this.moonBat;
    bat.flap += dt * BAT_FLAP_RATE * motion;
    const orbit = time * 0.19 * motion + bat.phase;
    const reach = this.moonRadius * 1.5;
    bat.x = this.moonX + Math.cos(orbit) * reach;
    bat.y = this.moonY + Math.sin(orbit * 1.4) * this.moonRadius * 0.62;
    // Face the way the orbit is taking it.
    this.paintBat(bat, Math.sin(orbit) > 0);

    for (const flier of this.bats) {
      if (flier.life <= 0) continue;
      flier.life -= dt;
      flier.x += flier.vx * dt * motion;
      flier.flap += dt * BAT_FLAP_RATE * motion;
      const y = flier.y + Math.sin(time * 1.7 + flier.phase) * flier.bob;
      this.paintBat(flier, flier.vx < 0, y);
    }
    context.globalAlpha = 1;
  }

  /** One bat, at its current pose and facing. */
  private paintBat(bat: Bat, facingLeft: boolean, y = bat.y): void {
    const pose = this.batSprites[Math.floor(Math.abs(bat.flap)) % BAT_POSES];
    if (pose === undefined) return;
    const context = this.context;
    const width = BAT_SPRITE_WIDTH * bat.scale;
    const height = BAT_SPRITE_HEIGHT * bat.scale;
    context.save();
    context.translate(bat.x, y);
    if (facingLeft) context.scale(-1, 1);
    context.drawImage(pose, -width / 2, -height / 2, width, height);
    context.restore();
  }

  /** Three to six bats, strung out behind one another, cross the whole screen. */
  private launchFlight(time: number): void {
    const rightward = Math.random() < 0.5;
    const speed = 230 + Math.random() * 110;
    const count = FLOCK_MIN + Math.floor(Math.random() * (FLOCK_MAX - FLOCK_MIN + 1));
    const edge = BAT_SPRITE_WIDTH;
    let last = 0;
    for (let i = 0; i < count; i += 1) {
      const bat = this.bats[i];
      const spacing = (90 + Math.random() * 150) * i;
      const span = BAT_WINGSPAN_MIN + Math.random() * (BAT_WINGSPAN_MAX - BAT_WINGSPAN_MIN);
      bat.vx = rightward ? speed : -speed;
      bat.x = rightward ? -edge - spacing : this.width + edge + spacing;
      // Spread over the upper half: the graveyard is along the bottom.
      bat.y = this.height * (0.08 + Math.random() * 0.42);
      bat.bob = 8 + Math.random() * 16;
      bat.phase = Math.random() * Math.PI * 2;
      bat.scale = span / BAT_SPRITE_WIDTH;
      bat.flap = Math.random() * BAT_POSES;
      // Enough to clear the far edge, plus the stagger it starts behind.
      bat.life = (this.width + edge * 2 + spacing) / speed;
      last = Math.max(last, bat.life);
    }
    // Count the gap from when the sky is empty again, not from the launch.
    this.nextFlightAt = time + last + FLIGHT_GAP_MIN + Math.random() * FLIGHT_GAP_SPAN;
  }

  private resize(): void {
    const scaled = (window.devicePixelRatio || 1) * DEEP_SCALE;
    const ratio = Math.min(DEEP_RATIO_MAX, Math.max(DEEP_RATIO_MIN, scaled));
    this.ratio = ratio;
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);

    const radius = Math.min(MOON_RADIUS_MAX, Math.max(MOON_RADIUS_MIN, this.width * MOON_RADIUS_FRACTION));
    this.moonX = this.width * MOON_X_FRACTION;
    this.moonY = radius * MOON_Y_FRACTION_OF_RADIUS;
    if (this.disc === null || radius !== this.moonRadius) {
      this.moonRadius = radius;
      this.halo = buildHalo(radius);
      this.disc = buildDisc(radius);
    }
    // Long enough to reach the deep, no longer: the beam has faded to nothing
    // well before its end, and every extra row is fill nobody sees. Three of
    // these are drawn rotated and additive every frame, which makes them the
    // largest single fill on the layer, so the harvest moon's extra radius is
    // taken back out of the shaft rather than paid for.
    this.beam = buildBeam(radius * 1.15, this.height * 0.68);

    // Everything below is window-independent in shape and only placed here, so
    // the sprites are built once and a resize re-places them.
    if (this.batSprites.length === 0) {
      this.batSprites = Array.from({ length: BAT_POSES }, (_, pose) => buildBat(pose));
      this.moonBat.phase = Math.random() * Math.PI * 2;
      this.moonBat.scale = 0.58;
      this.pumpkinBodies = Array.from({ length: PUMPKIN_FACES }, (_, face) => buildPumpkinBody(face));
      this.pumpkinFaces = Array.from({ length: PUMPKIN_FACES }, (_, face) => buildPumpkinFace(face));
      this.candle = buildCandle();
      this.stoneSprites = [buildStone(false), buildStone(true)];
      this.spider = buildSpider(SPIDER_SIZE * 2);
    }

    this.webSize = Math.min(WEB_MAX, Math.max(WEB_MIN, this.width * WEB_FRACTION));
    if (this.web === null) this.web = buildWeb(WEB_MAX);
    this.spiderX = this.width * SPIDER_X_FRACTION;
    this.spiderY = this.height * SPIDER_HANG_FRACTION;

    this.sheetWidth = Math.min(GHOST_WIDTH_MAX, Math.max(GHOST_WIDTH_MIN, this.width * GHOST_FRACTION));
    if (this.sheetSprite === null) this.sheetSprite = buildSheet(GHOST_WIDTH_MAX);

    // The graveyard stands on the bottom edge, with the pumpkins' bases a few
    // pixels below it so no gourd looks like it is floating.
    this.pumpkinWidth = Math.min(PUMPKIN_WIDTH_MAX, Math.max(PUMPKIN_WIDTH_MIN, this.width * PUMPKIN_FRACTION));
    this.pumpkins = Array.from({ length: PUMPKIN_COUNT }, (_, i) => ({
      x: this.width * PUMPKIN_X_FRACTIONS[i],
      y: this.height + 6,
      scale: PUMPKIN_SCALES[i],
      face: i % PUMPKIN_FACES,
      phase: i * 1.7,
    }));

    this.stoneWidth = Math.min(STONE_WIDTH_MAX, Math.max(STONE_WIDTH_MIN, this.width * STONE_FRACTION));
    this.stones = Array.from({ length: STONE_COUNT }, (_, i) => ({
      x: this.width * STONE_X_FRACTIONS[i],
      y: this.height - 4,
      scale: STONE_SCALES[i],
      sprite: i === STONE_WITH_RIP ? 1 : 0,
      tilt: (i % 2 === 0 ? -1 : 1) * 0.035,
    }));

    // Fog gathers where the water meets something. Band 0 is the haze at the
    // surface; the rest is the thick stuff on the ground, one green and one
    // purple, crossing each other so the bottom of the screen never settles.
    // Band heights are the frame budget on this layer: each one is drawn twice a
    // frame across the full window, so a tenth of the window height added here
    // costs a fifth of a screen of alpha blending. Three thin bands buy the
    // rolling, crossing look for less fill than two thick ones would.
    this.fog = [
      { sprite: buildFog(this.width, this.height * 0.17, PURPLE, false), y: 0, speed: 11, offset: 0, alpha: 0.42 },
      {
        sprite: buildFog(this.width, this.height * 0.22, GHOST_GREEN, true),
        y: this.height * 0.78,
        speed: -16,
        offset: this.width * 0.4,
        alpha: 0.66,
      },
      {
        sprite: buildFog(this.width, this.height * 0.17, PURPLE, true),
        y: this.height * 0.83,
        speed: 23,
        offset: this.width * 0.7,
        alpha: 0.6,
      },
    ];
  }
}
