/**
 * The four voices of the sea, all synthesised at runtime from oscillators,
 * filters and noise. There are no audio files.
 *
 * Each voice schedules itself at an absolute AudioContext time and tears its
 * own nodes down once the tail has faded.
 */

/** Gain nodes cannot ramp to zero exponentially, so fades end just above it. */
const SILENCE = 0.0001;

export interface VoiceContext {
  readonly ctx: BaseAudioContext;
  /** Where this voice sends its output: the bus for its depth layer. */
  readonly out: AudioNode;
  /** Shared white-noise buffer, used for mallet ticks and drum skins. */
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

/** Top layer: glass bells. Inharmonic partials over a long shimmer. */
export function playBell(vc: VoiceContext, freq: number, velocity: number, time: number): void {
  const { ctx, out } = vc;
  /** Ratio to the fundamental, relative amplitude, decay in seconds. */
  const partials: readonly (readonly [number, number, number])[] = [
    [1, 1, 3.4],
    [2, 0.38, 2.6],
    [2.76, 0.3, 2],
    [5.4, 0.12, 1.1],
    [8.2, 0.06, 0.7],
  ];

  const body = ctx.createGain();
  body.gain.value = 0.16 * velocity;
  body.connect(out);

  let longest = 0;
  for (const [ratio, amp, decay] of partials) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq * ratio;
    // A touch of detune stops stacked strikes phasing into one flat tone.
    osc.detune.value = (Math.random() - 0.5) * 6;
    osc.connect(envelope(ctx, time, amp, 0.003, decay)).connect(body);
    osc.start(time);
    osc.stop(time + decay + 0.1);
    longest = Math.max(longest, decay);
  }

  // Mallet tick: a very short band of noise.
  const tick = ctx.createBiquadFilter();
  tick.type = 'bandpass';
  tick.frequency.value = Math.min(9000, freq * 4);
  tick.Q.value = 1.2;
  noiseBurst(vc, time, 0.02).connect(tick).connect(envelope(ctx, time, 0.07 * velocity, 0.001, 0.05)).connect(out);

  setTimeout(() => body.disconnect(), (longest + 0.4) * 1000);
}

/**
 * Upper-middle layer: a harp-like pluck, as a Karplus-Strong string. A burst of
 * noise circulates through a delay the length of one period, losing its high
 * frequencies on each pass, which is what makes a plucked string.
 */
export function playPluck(vc: VoiceContext, freq: number, velocity: number, time: number): void {
  const { ctx, out } = vc;
  const decay = 1.9;

  const exciterTone = ctx.createBiquadFilter();
  exciterTone.type = 'lowpass';
  exciterTone.frequency.value = Math.min(6000, freq * 8);

  const delay = ctx.createDelay(0.05);
  delay.delayTime.value = 1 / Math.max(40, freq);

  const damper = ctx.createBiquadFilter();
  damper.type = 'lowpass';
  damper.frequency.value = Math.min(7000, freq * 6);

  const feedback = ctx.createGain();
  feedback.gain.value = 0.88;

  const body = ctx.createBiquadFilter();
  body.type = 'lowpass';
  body.frequency.value = 4200;

  const amp = envelope(ctx, time, 0.5 * velocity, 0.004, decay);

  noiseBurst(vc, time, 0.012).connect(exciterTone).connect(delay);
  delay.connect(damper).connect(feedback).connect(delay);
  delay.connect(body).connect(amp).connect(out);

  setTimeout(() => {
    feedback.gain.value = 0;
    amp.disconnect();
    delay.disconnect();
  }, (decay + 0.4) * 1000);
}

/** Lower-middle layer: drowned "ooh" voices, shaped by two vowel formants. */
export function playVoice(vc: VoiceContext, freq: number, velocity: number, time: number): void {
  const { ctx, out } = vc;
  const attack = 0.4;
  const decay = 2.6;
  const until = time + attack + decay + 0.1;

  const sum = ctx.createGain();
  sum.gain.value = 0.33;

  const vibrato = ctx.createOscillator();
  vibrato.type = 'sine';
  vibrato.frequency.value = 4.3 + Math.random() * 0.8;
  const vibratoDepth = ctx.createGain();
  vibratoDepth.gain.setValueAtTime(0, time);
  vibratoDepth.gain.linearRampToValueAtTime(8, time + attack + 0.4);
  vibrato.connect(vibratoDepth);
  vibrato.start(time);
  vibrato.stop(until);

  for (const cents of [-9, 0, 9]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = freq;
    osc.detune.value = cents;
    vibratoDepth.connect(osc.detune);
    osc.connect(sum);
    osc.start(time);
    osc.stop(until);
  }

  const dull = ctx.createBiquadFilter();
  dull.type = 'lowpass';
  dull.frequency.value = 1700;
  sum.connect(dull);

  const amp = envelope(ctx, time, 0.19 * velocity, attack, decay);
  /** Centre frequency, Q, and level of each vowel formant. */
  const formants: readonly (readonly [number, number, number])[] = [
    [320, 6, 1],
    [780, 9, 0.42],
    [2500, 12, 0.06],
  ];
  for (const [centre, q, level] of formants) {
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = centre;
    band.Q.value = q;
    const mix = ctx.createGain();
    mix.gain.value = level;
    dull.connect(band).connect(mix).connect(amp);
  }
  // A little raw tone keeps the pitch legible under the formants.
  const through = ctx.createGain();
  through.gain.value = 0.12;
  dull.connect(through).connect(amp);
  amp.connect(out);

  setTimeout(() => {
    amp.disconnect();
    sum.disconnect();
    dull.disconnect();
  }, (attack + decay + 0.5) * 1000);
}

/** Bottom layer: a deep tuned drum boom. */
export function playBoom(vc: VoiceContext, freq: number, velocity: number, time: number): void {
  const { ctx, out } = vc;
  const decay = 1.9;

  const round = ctx.createBiquadFilter();
  round.type = 'lowpass';
  round.frequency.value = 900;
  round.connect(out);

  // Pitched body with a fast downward sweep: the thump.
  const body = ctx.createOscillator();
  body.type = 'sine';
  body.frequency.setValueAtTime(freq * 2.4, time);
  body.frequency.exponentialRampToValueAtTime(freq * 0.995, time + 0.11);
  body.connect(envelope(ctx, time, 0.85 * velocity, 0.005, decay)).connect(round);
  body.start(time);
  body.stop(time + decay + 0.1);

  // Sub octave, for weight.
  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.value = freq * 0.5;
  sub.connect(envelope(ctx, time, 0.42 * velocity, 0.02, decay + 0.5)).connect(round);
  sub.start(time);
  sub.stop(time + decay + 0.7);

  // Skin impact.
  const skin = ctx.createBiquadFilter();
  skin.type = 'lowpass';
  skin.frequency.value = 450;
  noiseBurst(vc, time, 0.05).connect(skin).connect(envelope(ctx, time, 0.22 * velocity, 0.002, 0.07)).connect(round);

  setTimeout(() => round.disconnect(), (decay + 1.2) * 1000);
}

export type VoicePlayer = (vc: VoiceContext, freq: number, velocity: number, time: number) => void;

/** Indexed by depth layer: 0 is the bottom of the screen, 3 the top. */
export const VOICE_PLAYERS: readonly VoicePlayer[] = [playBoom, playVoice, playPluck, playBell];
