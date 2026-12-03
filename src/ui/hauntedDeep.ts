/**
 * The deep behind the notes: the moon seen from under the surface, the beams it
 * pushes down into the water, the bats that cross it, and the murk that drifts
 * along the surface and the sea floor.
 *
 * Every piece is painted once into an offscreen sprite and afterwards only moved,
 * so a frame is a few dozen `drawImage` calls and allocates nothing. The layer
 * owns its own canvas beneath the sea canvas, which is what keeps a sounding note
 * the brightest thing on screen however full the moon is.
 */

import { motionScale, prefersReducedMotion } from './motion.ts';

/**
 * Backing store size as a fraction of CSS pixels, before the display's own ratio.
 *
 * This layer is the most expensive thing on screen by area — a full-window clear,
 * two drifting fog bands and three rotated beams every frame — and every pixel of
 * it is a soft gradient with no edge to sharpen. Drawing it at half resolution and
 * letting the compositor scale it up costs a quarter of the fill, and measurably
 * decides whether the page holds 60 fps: at full resolution this layer took about
 * 16 ms a frame and halved the frame rate on its own.
 *
 * Clamped so the upscale is 2x in device pixels whatever the display: half of CSS
 * pixels on a 1x screen, CSS pixels on a 2x one.
 */
const DEEP_SCALE = 0.5;
const DEEP_RATIO_MIN = 0.5;
const DEEP_RATIO_MAX = 1;

/**
 * The one Halloween accent, as [hue, saturation %, lightness %]. Violet is cold
 * enough to sit in the sea's palette: it belongs to the moon's halo, the murk and
 * the edges of the wisps, and nothing else.
 */
const VIOLET = { hue: 262, saturation: 64, lightness: 56 } as const;

/** Moon disc radius in pixels, as a fraction of the window width, and its limits. */
const MOON_RADIUS_FRACTION = 0.075;
const MOON_RADIUS_MIN = 62;
const MOON_RADIUS_MAX = 132;

/** Halo sprite radius as a multiple of the disc radius. */
const MOON_SPREAD = 2.25;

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
const MOON_X_FRACTION = 0.72;
const MOON_Y_FRACTION_OF_RADIUS = 1.12;

const BEAM_COUNT = 3;
/**
 * Resting angle of each beam in radians, measured from straight down. Positive
 * leans left, which is where the open water is: the moon sits on the right, so
 * beams leaning the other way would leave the screen immediately.
 */
const BEAM_ANGLES: readonly number[] = [0.52, 0.24, -0.14];
/** How far a beam swings either side of its resting angle, in radians. */
const BEAM_SWAY = 0.05;

/** The most bats that can be in the air at once. */
const MAX_BATS = 4;
/** Wing poses, cycled to flap. */
const BAT_POSES = 3;
const BAT_SPRITE_WIDTH = 68;
const BAT_SPRITE_HEIGHT = 44;
/** Seconds between one flight of bats and the next. */
const FLIGHT_GAP_MIN = 30;
const FLIGHT_GAP_SPAN = 30;

/** Soft blobs per murk band, placed on a fixed pattern so the fog looks the same every run. */
const MURK_BLOBS = 9;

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
  scale: number;
  /** Advances with time; its whole part picks the wing pose. */
  flap: number;
}

interface MurkBand {
  sprite: HTMLCanvasElement;
  /** Top of the band in pixels. */
  y: number;
  /** Pixels per second, signed. */
  readonly speed: number;
  /** How far the band has drifted, kept inside one sprite width. */
  offset: number;
  readonly alpha: number;
}

function violet(lightness: number, alpha: number): string {
  return `hsl(${VIOLET.hue} ${VIOLET.saturation}% ${lightness}% / ${alpha * 100}%)`;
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

/** The violet glow around the moon. One draw, so its brightness can breathe. */
function buildHalo(radius: number): HTMLCanvasElement {
  const size = Math.ceil(radius * MOON_SPREAD * 2);
  const canvas = sprite(size, size);
  const context = context2d(canvas);
  const centre = size / 2;
  const halo = context.createRadialGradient(centre, centre, radius * 0.6, centre, centre, centre);
  halo.addColorStop(0, violet(VIOLET.lightness, 0.32));
  halo.addColorStop(0.34, violet(50, 0.16));
  halo.addColorStop(0.68, violet(44, 0.05));
  halo.addColorStop(1, violet(44, 0));
  context.fillStyle = halo;
  context.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * The moon's face. Its height is a whole number of slices, so every slice lands
 * on an exact source row and no resampling seam can appear between them.
 */
function buildDisc(radius: number): HTMLCanvasElement {
  const size = Math.ceil((radius * 2.2) / MOON_SLICES) * MOON_SLICES;
  const canvas = sprite(size, size);
  const context = context2d(canvas);
  const centre = size / 2;

  // A soft rim rather than a cut edge: the surface is above it, not glass.
  const disc = context.createRadialGradient(centre, centre, 0, centre, centre, radius);
  disc.addColorStop(0, 'hsl(192 40% 99% / 90%)');
  disc.addColorStop(0.56, 'hsl(196 44% 94% / 85%)');
  disc.addColorStop(0.87, 'hsl(206 46% 85% / 64%)');
  disc.addColorStop(1, 'hsl(214 48% 76% / 0%)');
  context.fillStyle = disc;
  context.fillRect(0, 0, size, size);

  // Faint seas on the face, so it reads as a full moon and not a lamp.
  const maria: readonly (readonly [number, number, number])[] = [
    [-0.3, -0.26, 0.4],
    [0.26, 0.1, 0.32],
    [-0.08, 0.36, 0.24],
  ];
  for (const [dx, dy, spread] of maria) {
    const x = centre + dx * radius;
    const y = centre + dy * radius;
    const patch = context.createRadialGradient(x, y, 0, x, y, radius * spread);
    patch.addColorStop(0, 'hsl(214 34% 72% / 30%)');
    patch.addColorStop(1, 'hsl(214 34% 72% / 0%)');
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
  fall.addColorStop(0, 'hsl(196 60% 94% / 72%)');
  fall.addColorStop(0.28, 'hsl(200 58% 88% / 40%)');
  fall.addColorStop(0.68, violet(62, 0.14));
  fall.addColorStop(1, violet(56, 0));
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
 * the band tiles seamlessly and can be scrolled forever with two draws.
 */
function buildMurk(width: number, height: number): HTMLCanvasElement {
  const canvas = sprite(width, height);
  const context = context2d(canvas);
  for (let i = 0; i < MURK_BLOBS; i += 1) {
    // Irrational strides, so the blobs never line up into a visible rhythm.
    const t = (i * 0.6180339887) % 1;
    const x = t * canvas.width;
    const y = canvas.height * (0.3 + 0.4 * ((i * 0.4142135624) % 1));
    const spread = canvas.height * (0.5 + 0.45 * ((i * 0.7320508076) % 1));
    for (const centreX of [x, x - canvas.width, x + canvas.width]) {
      const fog = context.createRadialGradient(centreX, y, 0, centreX, y, spread);
      fog.addColorStop(0, violet(i % 2 === 0 ? 58 : 48, 0.1));
      fog.addColorStop(0.55, violet(46, 0.045));
      fog.addColorStop(1, violet(44, 0));
      context.fillStyle = fog;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
  }
  return canvas;
}

/**
 * A bat silhouette for one wing pose. Only its alpha is ever used: the bats are
 * punched out of the scenery with `destination-out`, so they darken the moon they
 * cross without having to know what colour it is.
 */
function buildBat(pose: number): HTMLCanvasElement {
  const canvas = sprite(BAT_SPRITE_WIDTH, BAT_SPRITE_HEIGHT);
  const context = context2d(canvas);
  const cx = canvas.width / 2;
  const cy = canvas.height * 0.52;
  const lift = [10, 1.5, -7][pose];
  // A hair of blur: a razor-edged shape would be the one hard thing in the water.
  context.filter = 'blur(0.7px)';
  context.fillStyle = '#000';

  context.beginPath();
  context.ellipse(cx, cy, 3.6, 8.4, 0, 0, Math.PI * 2);
  context.fill();

  // Head and ears.
  context.beginPath();
  context.ellipse(cx, cy - 8, 3, 3, 0, 0, Math.PI * 2);
  context.fill();
  for (const side of [-1, 1]) {
    context.beginPath();
    context.moveTo(cx + side * 0.6, cy - 10);
    context.lineTo(cx + side * 2.6, cy - 15.5);
    context.lineTo(cx + side * 3.4, cy - 9.4);
    context.closePath();
    context.fill();
  }

  // One wing, then the same path mirrored.
  for (const side of [-1, 1]) {
    context.beginPath();
    context.moveTo(cx + side * 2, cy - 6);
    context.quadraticCurveTo(cx + side * 14, cy - 8 - lift * 0.6, cx + side * 30, cy - lift);
    context.quadraticCurveTo(cx + side * 24, cy + 5 - lift * 0.4, cx + side * 19, cy + 1 - lift * 0.3);
    context.quadraticCurveTo(cx + side * 15, cy + 7 - lift * 0.2, cx + side * 11, cy + 3);
    context.quadraticCurveTo(cx + side * 8, cy + 8, cx + side * 3, cy + 5);
    context.closePath();
    context.fill();
  }
  return canvas;
}

/** Draws the moon, its beams, the bats and the murk, behind everything else. */
export class HauntedDeep {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly bats: Bat[] = [];
  private batSprites: HTMLCanvasElement[] = [];
  private halo: HTMLCanvasElement | null = null;
  private disc: HTMLCanvasElement | null = null;
  private beam: HTMLCanvasElement | null = null;
  private murk: MurkBand[] = [];
  private width = 0;
  private height = 0;
  private ratio = 1;
  private moonRadius = 0;
  private moonX = 0;
  private moonY = 0;
  /** Seconds on the field clock when the next flight of bats sets off. */
  private nextFlightAt = FLIGHT_GAP_MIN + Math.random() * FLIGHT_GAP_SPAN;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.context = context2d(canvas);
    for (let i = 0; i < MAX_BATS; i += 1) {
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
   */
  draw(dt: number, time: number): void {
    const context = this.context;
    const motion = motionScale();
    context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    context.globalCompositeOperation = 'source-over';
    context.globalAlpha = 1;
    context.clearRect(0, 0, this.width, this.height);

    // The beams go on before the moon: light comes from behind the disc, and a
    // beam drawn over its bright face leaves a visible wedge across it instead.
    this.drawMurk(dt, motion);
    this.drawBeams(time, motion);
    this.drawMoon(time, motion);
    this.drawBats(dt, time);

    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
  }

  private drawMurk(dt: number, motion: number): void {
    const context = this.context;
    for (const band of this.murk) {
      const span = band.sprite.width;
      band.offset = (((band.offset + band.speed * dt * motion) % span) + span) % span;
      context.globalAlpha = band.alpha;
      // Two draws cover the window whatever the offset, because the sprite tiles.
      context.drawImage(band.sprite, band.offset - span, band.y);
      context.drawImage(band.sprite, band.offset, band.y);
    }
  }

  private drawMoon(time: number, motion: number): void {
    const halo = this.halo;
    const disc = this.disc;
    if (halo === null || disc === null) return;
    const context = this.context;

    context.globalAlpha = 0.78 + 0.1 * Math.sin(time * 0.12 * motion);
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

  private drawBats(dt: number, time: number): void {
    // A silhouette flitting over the moon is the one quick movement here, so when
    // less motion is asked for the bats simply stay in the belfry.
    if (!prefersReducedMotion() && time >= this.nextFlightAt) this.launchFlight(time);

    const context = this.context;
    context.globalCompositeOperation = 'destination-out';
    for (const bat of this.bats) {
      if (bat.life <= 0) continue;
      bat.life -= dt;
      bat.x += bat.vx * dt;
      bat.flap += dt * 9;
      const pose = this.batSprites[Math.floor(bat.flap) % BAT_POSES];
      if (pose === undefined) continue;
      const y = bat.y + Math.sin(time * 1.7 + bat.phase) * bat.bob;
      const width = pose.width * bat.scale;
      const height = pose.height * bat.scale;
      context.globalAlpha = 0.92;
      context.save();
      context.translate(bat.x, y);
      // Face the way it is flying.
      if (bat.vx < 0) context.scale(-1, 1);
      context.drawImage(pose, -width / 2, -height / 2, width, height);
      context.restore();
    }
    context.globalCompositeOperation = 'source-over';
  }

  /** Two to four bats, strung out behind one another, cross the moon and are gone. */
  private launchFlight(time: number): void {
    const rightward = Math.random() < 0.5;
    const speed = 230 + Math.random() * 110;
    const count = 2 + Math.floor(Math.random() * (MAX_BATS - 1));
    const edge = BAT_SPRITE_WIDTH;
    for (let i = 0; i < count; i += 1) {
      const bat = this.bats[i];
      const spacing = (90 + Math.random() * 150) * i;
      bat.vx = rightward ? speed : -speed;
      bat.x = rightward ? -edge - spacing : this.width + edge + spacing;
      bat.y = this.moonY + (Math.random() - 0.5) * this.moonRadius * 1.5;
      bat.bob = 6 + Math.random() * 12;
      bat.phase = Math.random() * Math.PI * 2;
      bat.scale = 0.7 + Math.random() * 0.5;
      bat.flap = Math.random() * BAT_POSES;
      // Enough to clear the far edge, plus the stagger it starts behind.
      bat.life = (this.width + edge * 2 + spacing) / speed;
    }
    this.nextFlightAt = time + FLIGHT_GAP_MIN + Math.random() * FLIGHT_GAP_SPAN;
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
    // well before its end, and every extra row is fill nobody sees.
    this.beam = buildBeam(radius * 1.4, this.height * 0.8);
    if (this.batSprites.length === 0) {
      this.batSprites = Array.from({ length: BAT_POSES }, (_, pose) => buildBat(pose));
    }
    // Fog gathers where the water meets something: the surface and the floor.
    // Kept low: the murk may suggest the black level, never lift it.
    this.murk = [
      { sprite: buildMurk(this.width, this.height * 0.22), y: 0, speed: 11, offset: 0, alpha: 0.5 },
      {
        sprite: buildMurk(this.width, this.height * 0.22),
        y: this.height * 0.78,
        speed: -7,
        offset: this.width * 0.4,
        alpha: 0.38,
      },
    ];
  }
}
