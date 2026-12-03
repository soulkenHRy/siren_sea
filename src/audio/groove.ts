/**
 * The backing groove: a soft kick, a shaker you can only just hear, and a pad
 * moving through the progression. It starts with the audio and never stops.
 *
 * Scheduling uses the usual lookahead: a timer wakes often and books events a
 * short way into the future, so the timing comes from the audio clock rather
 * than from the browser's timer.
 *
 * The progression itself lives in `src/sea/chords.ts`, so the pad and the
 * arranger cannot disagree about which chord is current.
 */

import { STEPS_PER_BAR, SIXTEENTH } from '../sea/grid.ts';
import { STEPS_PER_CHORD, chordAtStep, type Chord } from '../sea/chords.ts';
import { midiToFreq } from '../sea/scale.ts';

const SILENCE = 0.0001;

/** Beat 1 and the "and" of beat 3. */
const KICK_STEPS: readonly number[] = [0, 10];

/** Every eighth note of the bar. */
const SHAKER_STEPS: readonly number[] = [0, 2, 4, 6, 8, 10, 12, 14];

export interface GrooveNodes {
  readonly ctx: AudioContext;
  /** Bus for the kick and the shaker. */
  readonly drums: AudioNode;
  /** Bus for the pad. */
  readonly hum: AudioNode;
  readonly noise: AudioBuffer;
}

export class Groove {
  private readonly nodes: GrooveNodes;
  private readonly origin: number;
  /** How far ahead events are booked, in seconds. */
  private readonly lookahead = 0.35;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextStep = 0;

  constructor(nodes: GrooveNodes, origin: number) {
    this.nodes = nodes;
    this.origin = origin;
  }

  start(): void {
    if (this.timer !== null) return;
    const elapsed = this.nodes.ctx.currentTime - this.origin;
    this.nextStep = Math.max(0, Math.ceil(elapsed / SIXTEENTH));
    this.pump();
    this.timer = setInterval(() => this.pump(), 60);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  /** Books every step that falls inside the lookahead window. */
  private pump(): void {
    const horizon = this.nodes.ctx.currentTime - this.origin + this.lookahead;
    while (this.nextStep * SIXTEENTH < horizon) {
      this.scheduleStep(this.nextStep, this.origin + this.nextStep * SIXTEENTH);
      this.nextStep += 1;
    }
  }

  private scheduleStep(step: number, time: number): void {
    const inBar = ((step % STEPS_PER_BAR) + STEPS_PER_BAR) % STEPS_PER_BAR;
    if (step % STEPS_PER_CHORD === 0) this.schedulePad(chordAtStep(step), time);
    if (KICK_STEPS.includes(inBar)) this.kick(time, inBar === 0 ? 1 : 0.72);
    if (SHAKER_STEPS.includes(inBar)) this.shaker(time, inBar === 0 || inBar === 8 ? 1 : 0.7);
  }

  private kick(time: number, amount: number): void {
    const { ctx, drums } = this.nodes;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.1);

    const env = ctx.createGain();
    env.gain.setValueAtTime(SILENCE, time);
    env.gain.linearRampToValueAtTime(0.5 * amount, time + 0.006);
    env.gain.exponentialRampToValueAtTime(SILENCE, time + 0.55);

    osc.connect(env).connect(drums);
    osc.start(time);
    osc.stop(time + 0.6);
    setTimeout(() => env.disconnect(), 1200);
  }

  /** A grain of noise, high and almost inaudible: the pulse, not a rhythm part. */
  private shaker(time: number, amount: number): void {
    const { ctx, drums, noise } = this.nodes;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;

    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 5200;
    band.Q.value = 0.9;

    const env = ctx.createGain();
    env.gain.setValueAtTime(SILENCE, time);
    env.gain.linearRampToValueAtTime(0.014 * amount, time + 0.004);
    env.gain.exponentialRampToValueAtTime(SILENCE, time + 0.06);

    source.connect(band).connect(env).connect(drums);
    source.start(time, Math.random() * 1.5);
    source.stop(time + 0.09);
    setTimeout(() => env.disconnect(), 800);
  }

  /** Sines with soft harmonics, swelling over 1.4 s and held for two bars. */
  private schedulePad(chord: Chord, time: number): void {
    const { ctx, hum } = this.nodes;
    const hold = SIXTEENTH * STEPS_PER_CHORD;
    const attack = 1.4;
    const release = 1.5;
    const until = time + hold + release + 0.1;

    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.setValueAtTime(420, time);
    tone.frequency.linearRampToValueAtTime(820, time + hold * 0.5);
    tone.frequency.linearRampToValueAtTime(440, time + hold + release);
    tone.Q.value = 0.7;

    /** One slow swell shape, shared by the chord tones. */
    const swell = (peak: number): GainNode => {
      const env = ctx.createGain();
      env.gain.setValueAtTime(SILENCE, time);
      env.gain.linearRampToValueAtTime(peak, time + attack);
      env.gain.setValueAtTime(peak, time + hold - 0.2);
      env.gain.linearRampToValueAtTime(SILENCE, time + hold + release);
      return env;
    };

    const padEnv = swell(0.1);
    tone.connect(padEnv).connect(hum);

    for (const midi of chord.notes) {
      /** Harmonic ratio, level, and detune in cents. */
      const partials: readonly (readonly [number, number, number])[] = [
        [1, 0.55, -4],
        [2, 0.11, 4],
        [3, 0.04, -7],
      ];
      for (const [ratio, level, cents] of partials) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = midiToFreq(midi) * ratio;
        osc.detune.value = cents;
        const gain = ctx.createGain();
        gain.gain.value = level;
        osc.connect(gain).connect(tone);
        osc.start(time);
        osc.stop(until);
      }
    }

    // Sub-bass root, an octave below the voicing. Kept low: the pad holds this
    // note continuously, and when it was louder it masked the sea floor's bass,
    // which sounds the same pitch class and only for a moment.
    const subEnv = swell(0.05);
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = midiToFreq(chord.notes[0] - 12);
    sub.connect(subEnv).connect(hum);
    sub.start(time);
    sub.stop(until);

    setTimeout(
      () => {
        padEnv.disconnect();
        subEnv.disconnect();
        tone.disconnect();
      },
      (hold + release + 1) * 1000,
    );
  }
}
