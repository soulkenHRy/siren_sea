/**
 * The four voices of the sea, all synthesised at runtime from oscillators,
 * filters and noise. There are no audio files.
 *
 * Each voice schedules itself at an absolute AudioContext time and tears its
 * own nodes down once the tail has faded. All four are additive: a stack of
 * sines with separate envelopes. That is deliberate — see `playHarp`.
 */

/** Gain nodes cannot ramp to zero exponentially, so fades end just above it. */
const SILENCE = 0.0001;

export interface VoiceContext {
  readonly ctx: BaseAudioContext;
  /** Where this voice sends its output: the bus for its depth layer. */
  readonly out: AudioNode;
  /** Shared white-noise buffer, used for the bell's mallet tick. */
  readonly noise: AudioBuffer;
}

function envelope(ctx: BaseAudioContext, time: number, peak: number, attack: number, decay: number): GainNode {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(SILENCE, time);
  gain.gain.linearRampToValueAtTime(Math.max(SILENCE, peak), time + attack);
  gain.gain.exponentialRampToValueAtTime(SILENCE, time + attack + decay);
  return gain;
}

function noiseBurst({ ctx, noise }: VoiceContext, time: number, duration: number): AudioBufferSourceNode {
  const source = ctx.createBufferSource();
  source.buffer = noise;
  source.loop = true;
  // Start from a random spot, so repeated hits are not identical.
  source.start(time, Math.random() * Math.max(0.001, noise.duration - duration - 0.01));
  source.stop(time + duration);
  return source;
}

/**
 * Ratio to the fundamental, relative amplitude, and decay in seconds.
 * A partial that fades faster than the fundamental is what makes a tone bright
 * at its attack and dark in its tail.
 */
type Partial = readonly [ratio: number, amplitude: number, decay: number];

/** Stacks partials on one body gain and returns the longest decay. */
function stack(vc: VoiceContext, partials: readonly Partial[], freq: number, time: number, detuneCents = 0): number {
  const { ctx } = vc;
  let longest = 0;
  for (const [ratio, amplitude, decay] of partials) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq * ratio;
    if (detuneCents !== 0) osc.detune.value = (Math.random() - 0.5) * detuneCents;
    osc.connect(envelope(ctx, time, amplitude, 0.004, decay)).connect(vc.out);
    osc.start(time);
    osc.stop(time + decay + 0.1);
    longest = Math.max(longest, decay);
  }
  return longest;
}

/** Top layer: glass bells. Four partials over a long shimmer. */
export function playBell(vc: VoiceContext, freq: number, velocity: number, time: number): void {
  const { ctx, out } = vc;
  const partials: readonly Partial[] = [
    [1, 1, 2.6],
    [2, 0.35, 1.9],
    [3, 0.14, 1.3],
    [4.2, 0.05, 0.9],
  ];

  const body = ctx.createGain();
  body.gain.value = 0.17 * velocity;
  body.connect(out);
  // A touch of detune stops stacked strikes phasing into one flat tone.
  const longest = stack({ ...vc, out: body }, partials, freq, time, 6);

  // Mallet tick: a very short band of noise, just enough to articulate the hit.
  const tick = ctx.createBiquadFilter();
  tick.type = 'bandpass';
  tick.frequency.value = Math.min(9000, freq * 4);
  tick.Q.value = 1.2;
  noiseBurst(vc, time, 0.02).connect(tick).connect(envelope(ctx, time, 0.05 * velocity, 0.001, 0.05)).connect(out);

  setTimeout(() => body.disconnect(), (longest + 0.4) * 1000);
}

/**
 * Upper-middle layer: the harp. Six harmonics, the higher ones decaying faster,
 * which is the bright attack and dark tail of a plucked string.
 *
 * This was a Karplus-Strong string: a noise burst circulating through a delay
 * one period long, so the pitch *was* the loop length. A `DelayNode` inside a
 * feedback loop is subject to a minimum delay of one render quantum, 128
 * samples, because the graph has to be cut somewhere to be computable. At
 * 48 kHz that floor is 2.67 ms, one period of 375 Hz, so every pitch above
 * about F#4 asked for a shorter loop than it could have, got 128 samples, and
 * came out at the same wrong pitch. Additive synthesis has no loop and no
 * minimum: the pitch is whatever the oscillators are set to.
 */
export function playHarp(vc: VoiceContext, freq: number, velocity: number, time: number): void {
  const { ctx, out } = vc;
  const partials: readonly Partial[] = [
    [1, 1, 1.7],
    [2, 0.5, 1.1],
    [3, 0.28, 0.72],
    [4, 0.15, 0.46],
    [5, 0.08, 0.29],
    [6, 0.04, 0.18],
  ];

  const body = ctx.createGain();
  body.gain.value = 0.2 * velocity;
  body.connect(out);
  const longest = stack({ ...vc, out: body }, partials, freq, time);

  setTimeout(() => body.disconnect(), (longest + 0.4) * 1000);
}

/**
 * Lower-middle layer: drowned voices. A sine with two quiet harmonics, swelling
 * in slowly under a vibrato that only arrives once the note has settled.
 *
 * It was three detuned sawtooths through vowel formants, which buzzed: a saw
 * carries every harmonic, and the formant peaks could not hide the ones between.
 */
export function playVoice(vc: VoiceContext, freq: number, velocity: number, time: number): void {
  const { ctx, out } = vc;
  const attack = 0.18;
  const decay = 2.6;
  const until = time + attack + decay + 0.2;

  const amp = envelope(ctx, time, 0.3 * velocity, attack, decay);
  // Soft rather than dull: enough top to hear the pitch, no edge.
  const warmth = ctx.createBiquadFilter();
  warmth.type = 'lowpass';
  warmth.frequency.value = 2600;
  amp.connect(warmth).connect(out);

  // Breath arrives after the note does: vibrato from 0.3 s, never before.
  const vibrato = ctx.createOscillator();
  vibrato.type = 'sine';
  vibrato.frequency.value = 4.4 + Math.random() * 0.7;
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0, time);
  depth.gain.setValueAtTime(0, time + 0.3);
  depth.gain.linearRampToValueAtTime(7, time + 0.9);
  vibrato.connect(depth);
  vibrato.start(time);
  vibrato.stop(until);

  for (const [ratio, level] of [
    [1, 1],
    [2, 0.25],
    [3, 0.06],
  ] as const) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq * ratio;
    depth.connect(osc.detune);
    const gain = ctx.createGain();
    gain.gain.value = level;
    osc.connect(gain).connect(amp);
    osc.start(time);
    osc.stop(until);
  }

  setTimeout(
    () => {
      amp.disconnect();
      warmth.disconnect();
    },
    (attack + decay + 0.6) * 1000,
  );
}

/**
 * Bottom layer: the bass the sea floor answers the chord with. A soft plucked
 * tone — the fundamental with partials 2 to 5 over it, each decaying faster
 * than the last, through a lowpass open to 1.2 kHz.
 *
 * It used to be a sine with a 16% second harmonic under a 520 Hz lowpass. The
 * bass notes are 98 to 131 Hz, mostly the pitch the pad's lowest voice already
 * holds, and a laptop speaker reproduces almost nothing down there: a recording
 * of the sea floor being played measured under 2 dB above the backing alone in
 * every band, so a quarter of the screen was inaudible. The partials put the
 * note's attack between 200 Hz and 1 kHz, where small speakers work and where
 * the pad is thin, and they are gone within half a second, which leaves a pluck
 * rather than a drone.
 */
export function playBass(vc: VoiceContext, freq: number, velocity: number, time: number): void {
  const { ctx, out } = vc;
  const partials: readonly Partial[] = [
    [1, 1, 0.8],
    [2, 0.9, 0.55],
    [3, 0.6, 0.4],
    [4, 0.35, 0.3],
    [5, 0.22, 0.2],
  ];

  // High enough to pass the 5th partial of the top bass note (C3, 131 Hz),
  // low enough that nothing up in the melody's range comes with it.
  const round = ctx.createBiquadFilter();
  round.type = 'lowpass';
  round.frequency.value = 1200;
  round.Q.value = 0.7;
  round.connect(out);

  const body = ctx.createGain();
  body.gain.value = 0.8 * velocity;
  body.connect(round);
  const longest = stack({ ...vc, out: body }, partials, freq, time);

  setTimeout(
    () => {
      body.disconnect();
      round.disconnect();
    },
    (longest + 0.4) * 1000,
  );
}

export type VoicePlayer = (vc: VoiceContext, freq: number, velocity: number, time: number) => void;

/** Indexed by depth layer: 0 is the bottom of the screen, 3 the top. */
export const VOICE_PLAYERS: readonly VoicePlayer[] = [playBass, playVoice, playHarp, playBell];
