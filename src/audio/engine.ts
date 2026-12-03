/**
 * The audio engine: one bus per depth layer, a tempo-synced echo, a cave-sized
 * reverb, and the backing groove. Everything is synthesised at runtime.
 *
 * Browsers only allow audio to start from a user gesture, so the AudioContext
 * is created inside the Start button's click handler and not before.
 */

import { chordAtStep } from '../sea/chords.ts';
import { SIXTEENTH } from '../sea/grid.ts';
import { LAYERS } from '../sea/layers.ts';
import { Groove } from './groove.ts';
import { VOICE_PLAYERS, type VoiceContext } from './voices.ts';

/** Echo length: a dotted eighth at 90 BPM, so its repeats land on the grid. */
export const ECHO_STEPS = 3;
export const ECHO_TIME = SIXTEENTH * ECHO_STEPS;

/** Seconds of silence before the timeline's origin, to absorb scheduling jitter. */
const START_PADDING = 0.12;

function makeNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 2);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/**
 * A synthetic impulse response: decaying noise plus a handful of early
 * reflections. Dark, like a flooded cave, but shorter than the first version:
 * a melody and a running arpeggio into a 4.6 s tail was a wash.
 */
function makeReverbImpulse(ctx: AudioContext, seconds = 3, decay = 2.8): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let channel = 0; channel < 2; channel += 1) {
    const data = impulse.getChannelData(channel);
    let low = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      // One-pole lowpass: trims the fizz, so the tail sounds like stone not
      // static. Heavier than before, which is what makes the room darker.
      low += (white - low) * 0.12;
      data[i] = low * (1 - i / length) ** decay;
    }
    // Early reflections, offset per channel for width.
    const reflections = [0.011, 0.023, 0.037, 0.055, 0.081, 0.117];
    reflections.forEach((offset, index) => {
      const at = Math.floor((offset + channel * 0.004) * ctx.sampleRate);
      if (at < length) data[at] += (index % 2 === 0 ? 1 : -1) * 0.45 * 0.72 ** index;
    });
  }
  return impulse;
}

export class SeaAudio {
  readonly ctx: AudioContext;
  /** `ctx.currentTime` when the timeline began. Grid times are relative to this. */
  readonly origin: number;

  private readonly noise: AudioBuffer;
  private readonly master: GainNode;
  private readonly reverbInput: GainNode;
  private readonly layerBuses: GainNode[] = [];
  private readonly groove: Groove;

  private constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.noise = makeNoiseBuffer(ctx);

    // Master chain, with a limiter so dense sweeps cannot clip.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 14;
    limiter.ratio.value = 4;
    limiter.attack.value = 0.005;
    limiter.release.value = 0.28;
    this.master = ctx.createGain();
    this.master.gain.value = 0.0001;
    this.master.connect(limiter).connect(ctx.destination);

    // Cave reverb.
    const convolver = ctx.createConvolver();
    convolver.buffer = makeReverbImpulse(ctx);
    const reverbCut = ctx.createBiquadFilter();
    reverbCut.type = 'highpass';
    reverbCut.frequency.value = 160;
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.55;
    this.reverbInput = ctx.createGain();
    this.reverbInput.connect(convolver).connect(reverbCut).connect(reverbReturn).connect(this.master);

    // Tempo-synced echo.
    const delay = ctx.createDelay(2);
    delay.delayTime.value = ECHO_TIME;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.3;
    const echoTone = ctx.createBiquadFilter();
    echoTone.type = 'lowpass';
    echoTone.frequency.value = 2400;
    const echoCut = ctx.createBiquadFilter();
    echoCut.type = 'highpass';
    echoCut.frequency.value = 260;
    const echoReturn = ctx.createGain();
    echoReturn.gain.value = 0.4;
    const echoInput = ctx.createGain();
    echoInput.connect(delay);
    delay.connect(echoTone).connect(echoCut).connect(feedback).connect(delay);
    echoCut.connect(echoReturn).connect(this.master);
    // Repeats drift off into the cave as they fade.
    const echoToReverb = ctx.createGain();
    echoToReverb.gain.value = 0.3;
    echoCut.connect(echoToReverb).connect(this.reverbInput);

    // One bus per depth layer, each with its own echo and reverb sends.
    for (const layer of LAYERS) {
      const input = ctx.createGain();
      const dry = ctx.createGain();
      dry.gain.value = 0.85;
      input.connect(dry).connect(this.master);
      const toEcho = ctx.createGain();
      toEcho.gain.value = layer.echoSend;
      input.connect(toEcho).connect(echoInput);
      const toReverb = ctx.createGain();
      toReverb.gain.value = layer.reverbSend;
      input.connect(toReverb).connect(this.reverbInput);
      this.layerBuses.push(input);
    }

    // Backing groove, on its own buses so the sweep never drowns it out.
    const drums = ctx.createGain();
    drums.gain.value = 0.5;
    const drumsReverb = ctx.createGain();
    drumsReverb.gain.value = 0.3;
    drums.connect(this.master);
    drums.connect(drumsReverb).connect(this.reverbInput);

    const hum = ctx.createGain();
    hum.gain.value = 0.42;
    const humReverb = ctx.createGain();
    humReverb.gain.value = 0.85;
    hum.connect(this.master);
    hum.connect(humReverb).connect(this.reverbInput);

    this.origin = ctx.currentTime + START_PADDING;
    this.groove = new Groove({ ctx, drums, hum, noise: this.noise }, this.origin);
  }

  /** Creates the context and fades the sea in. Must be called from a user gesture. */
  static async start(): Promise<SeaAudio> {
    const Constructor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (Constructor === undefined) throw new Error('Web Audio is not supported in this browser.');

    const ctx = new Constructor({ latencyHint: 'interactive' });
    await ctx.resume();
    const audio = new SeaAudio(ctx);
    audio.master.gain.setValueAtTime(0.0001, ctx.currentTime);
    audio.master.gain.linearRampToValueAtTime(0.85, ctx.currentTime + 2.2);
    audio.groove.start();
    return audio;
  }

  /** Seconds since the timeline origin: the clock the grid is measured on. */
  get now(): number {
    return this.ctx.currentTime - this.origin;
  }

  /** Name of the chord the groove is holding, for the heads-up display. */
  get currentChord(): string {
    return chordAtStep(Math.floor(Math.max(0, this.now) / SIXTEENTH)).name;
  }

  /**
   * Sounds one note.
   *
   * @param layerIndex which voice: 0 bass, 1 drowned voices, 2 harp, 3 bells
   * @param freq pitch in hertz
   * @param velocity loudness, 0..1
   * @param timelineTime seconds since the origin; already quantised to the grid
   */
  play(layerIndex: number, freq: number, velocity: number, timelineTime: number): void {
    const index = Math.min(this.layerBuses.length - 1, Math.max(0, layerIndex));
    const out = this.layerBuses[index];
    if (out === undefined) return;
    const vc: VoiceContext = { ctx: this.ctx, out, noise: this.noise };
    // Never schedule in the past: a late request plays as soon as it can.
    const when = Math.max(this.ctx.currentTime + 0.002, this.origin + timelineTime);
    VOICE_PLAYERS[index](vc, freq, Math.min(1, Math.max(0, velocity)), when);
  }

  /** Stops the groove and releases the audio hardware. */
  async stop(): Promise<void> {
    this.groove.stop();
    await this.ctx.close();
  }
}
