/**
 * The backing groove: a quiet pulse of soft drums under a low hum that moves
 * through Am, F, C, G, two bars each. It starts with the audio and never stops.
 *
 * Scheduling uses the usual lookahead: a timer wakes often and books events a
 * short way into the future, so the timing comes from the audio clock rather
 * than from the browser's timer.
 */

import { SIXTEENTH, STEPS_PER_BAR } from '../sea/grid.ts';
import { midiToFreq } from '../sea/scale.ts';

export interface Chord {
  readonly name: string;
  /** Voicing as MIDI notes: root, fifth, then the note that colours the chord. */
  readonly notes: readonly number[];
}

export const PROGRESSION: readonly Chord[] = [
  { name: 'Am', notes: [45, 52, 60] }, // A2 E3 C4
  { name: 'F', notes: [41, 48, 57] }, // F2 C3 A3
  { name: 'C', notes: [48, 55, 64] }, // C3 G3 E4
  { name: 'G', notes: [43, 50, 59] }, // G2 D3 B3
];

/** How many bars each chord is held. */
export const BARS_PER_CHORD = 2;

const STEPS_PER_CHORD = STEPS_PER_BAR * BARS_PER_CHORD;
const SILENCE = 0.0001;

/** Steps within a bar that carry a soft kick, a low tom, and a brushed hat. */
const KICK_STEPS: readonly number[] = [0, 10];
const TOM_STEPS: readonly number[] = [6];
const HAT_STEPS: readonly number[] = [4, 7, 12, 14];

/** The chord sounding at a given 16th-note step. */
export function chordAtStep(step: number): Chord {
  const index = Math.floor(Math.max(0, step) / STEPS_PER_CHORD) % PROGRESSION.length;
  return PROGRESSION[index];
}

export interface GrooveNodes {
  readonly ctx: AudioContext;
  /** Bus for the drums. */
  readonly drums: AudioNode;
  /** Bus for the hum and the noise swells. */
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
    if (step % STEPS_PER_CHORD === 0) this.scheduleChord(chordAtStep(step), time);
    if (KICK_STEPS.includes(inBar)) this.kick(time, inBar === 0 ? 1 : 0.7);
    if (TOM_STEPS.includes(inBar)) this.kick(time, 0.4, 1.35);
    if (HAT_STEPS.includes(inBar)) this.hat(time, inBar === 4 || inBar === 12 ? 1 : 0.6);
    // A slow breath of noise once every two bars, like water over a reef.
    if (step % (STEPS_PER_BAR * 2) === STEPS_PER_BAR) this.swell(time);
  }

  private kick(time: number, amount: number, pitchScale = 1): void {
    const { ctx, drums } = this.nodes;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110 * pitchScale, time);
    osc.frequency.exponentialRampToValueAtTime(42 * pitchScale, time + 0.1);

    const env = ctx.createGain();
    env.gain.setValueAtTime(SILENCE, time);
    env.gain.linearRampToValueAtTime(0.5 * amount, time + 0.006);
    env.gain.exponentialRampToValueAtTime(SILENCE, time + 0.55);

    osc.connect(env).connect(drums);
    osc.start(time);
    osc.stop(time + 0.6);
    setTimeout(() => env.disconnect(), 1200);
  }

  private hat(time: number, amount: number): void {
    const { ctx, drums, noise } = this.nodes;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;

    const band = ctx.createBiquadFilter();
    band.type = 'highpass';
    band.frequency.value = 6500;

    const env = ctx.createGain();
    env.gain.setValueAtTime(SILENCE, time);
    env.gain.linearRampToValueAtTime(0.045 * amount, time + 0.004);
    env.gain.exponentialRampToValueAtTime(SILENCE, time + 0.1);

    source.connect(band).connect(env).connect(drums);
    source.start(time, Math.random() * 1.5);
    source.stop(time + 0.14);
    setTimeout(() => env.disconnect(), 800);
  }

  private swell(time: number): void {
    const { ctx, hum, noise } = this.nodes;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;

    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(400, time);
    band.frequency.linearRampToValueAtTime(1500, time + 1.6);
    band.Q.value = 0.8;

    const env = ctx.createGain();
    env.gain.setValueAtTime(SILENCE, time);
    env.gain.linearRampToValueAtTime(0.035, time + 0.9);
    env.gain.exponentialRampToValueAtTime(SILENCE, time + 2.4);

    source.connect(band).connect(env).connect(hum);
    source.start(time, Math.random() * 1.2);
    source.stop(time + 2.5);
    setTimeout(() => env.disconnect(), 3400);
  }

  /** A slow swell of detuned tone, held for two bars then faded out. */
  private scheduleChord(chord: Chord, time: number): void {
    const { ctx, hum } = this.nodes;
    const hold = SIXTEENTH * STEPS_PER_CHORD;
    const attack = 1.3;
    const release = 1.5;
    const until = time + hold + release + 0.1;

    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.setValueAtTime(380, time);
    tone.frequency.linearRampToValueAtTime(760, time + hold * 0.5);
    tone.frequency.linearRampToValueAtTime(400, time + hold + release);
    tone.Q.value = 0.9;

    /** One slow swell shape, shared by the chord tones. */
    const swell = (peak: number): GainNode => {
      const env = ctx.createGain();
      env.gain.setValueAtTime(SILENCE, time);
      env.gain.linearRampToValueAtTime(peak, time + attack);
      env.gain.setValueAtTime(peak, time + hold - 0.2);
      env.gain.linearRampToValueAtTime(SILENCE, time + hold + release);
      return env;
    };

    const chordEnv = swell(0.1);
    tone.connect(chordEnv).connect(hum);

    for (const midi of chord.notes) {
      /** Oscillator type, detune in cents, and level. */
      const pair: readonly (readonly [OscillatorType, number, number])[] = [
        ['triangle', -6, 0.55],
        ['sawtooth', 6, 0.16],
      ];
      for (const [type, cents, level] of pair) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = midiToFreq(midi);
        osc.detune.value = cents;
        const gain = ctx.createGain();
        gain.gain.value = level;
        osc.connect(gain).connect(tone);
        osc.start(time);
        osc.stop(until);
      }
    }

    // Sub-bass root, an octave below the voicing.
    const subEnv = swell(0.13);
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = midiToFreq(chord.notes[0] - 12);
    sub.connect(subEnv).connect(hum);
    sub.start(time);
    sub.stop(until);

    setTimeout(
      () => {
        chordEnv.disconnect();
        subEnv.disconnect();
        tone.disconnect();
      },
      (hold + release + 1) * 1000,
    );
  }
}
