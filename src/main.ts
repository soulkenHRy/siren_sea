import './style.css';
import { SeaAudio } from './audio/index.ts';
import {
  Arranger,
  BEAT,
  DEFAULT_NOTE_COUNT,
  HandWaves,
  createField,
  ignite,
  midiToFreq,
  nearestNoteWithPitch,
  relayoutField,
  stepField,
  type HandTouches,
  type Note,
  type TouchedNote,
  type Wave,
} from './sea/index.ts';
import { FpsCounter, HauntedDeep, SeaRenderer, WispOverlay } from './ui/index.ts';
import {
  CameraError,
  MouseHand,
  startCameraHands,
  type CameraProblem,
  type HandSource,
} from './vision/index.ts';

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id} in index.html`);
  return element as T;
}

const intro = byId('intro');
const startButton = byId<HTMLButtonElement>('start');
const status = byId('status');
const notice = byId('notice');
const hud = byId('hud');
const chordLabel = byId('chord');
const nudge = byId('nudge');
const video = byId<HTMLVideoElement>('camera');
const deep = new HauntedDeep(byId<HTMLCanvasElement>('deep'));
const wisps = new WispOverlay(byId<HTMLCanvasElement>('overlay'));
const renderer = new SeaRenderer(byId<HTMLCanvasElement>('sea'));
const fps = new FpsCounter(byId('fps'));

/** Seconds of quiet before the sea asks to be played. */
const IDLE_PROMPT_SECONDS = 10;

/** The fps readout is for developing, so it stays hidden unless ?debug asks for it. */
const debug = new URLSearchParams(window.location.search).has('debug');

let width = window.innerWidth;
let height = window.innerHeight;

const notes: Note[] = createField({ width, height, count: DEFAULT_NOTE_COUNT });
const arranger = new Arranger();
const handWaves = new HandWaves();
const byNoteId = new Map<number, Note>(notes.map((note) => [note.id, note]));

let source: HandSource | null = null;
let audio: SeaAudio | null = null;
/** Notes whose glow is waiting for the moment their sound actually arrives. */
let pending: { note: Note; time: number; velocity: number }[] = [];

window.addEventListener('resize', () => {
  width = window.innerWidth;
  height = window.innerHeight;
  relayoutField(notes, width, height);
});

/** One short sentence for each way the camera can leave the player on the mouse. */
const FALLBACK_SENTENCE: Record<CameraProblem, string> = {
  blocked: 'Camera access was blocked, so your mouse plays the sea.',
  missing: 'No camera was found, so your mouse plays the sea.',
  unavailable: 'The camera is busy elsewhere, so your mouse plays the sea.',
  unsupported: 'This browser cannot open the camera here, so your mouse plays the sea.',
  'tracking-failed': 'Hand tracking could not start, so your mouse plays the sea.',
  disconnected: 'The camera stopped, so your mouse plays the sea.',
};

startButton.addEventListener('click', async () => {
  startButton.disabled = true;
  status.textContent = 'Waking the water…';
  try {
    // Must happen inside the click: browsers only start audio from a gesture.
    audio = await SeaAudio.start();
  } catch (error) {
    console.warn(error);
    say('Sound could not start, so the sea is silent. The notes still move.');
  }

  // The camera is the instrument. The start screen stays up through the permission
  // prompt and the model download, which is most of the wait, then the sea appears.
  try {
    const hands = await startCameraHands(video, {
      onCameraReady: () => document.body.classList.add('camera-on'),
      onLost: fallBackToMouse,
    });
    run(hands);
  } catch (error) {
    console.warn(error);
    fallBackToMouse(error instanceof CameraError ? error.problem : 'tracking-failed');
  }
});

/**
 * The pointer takes over whenever the camera cannot: at start, or later if
 * tracking dies mid-session. Every failure path ends here, so the page is never
 * left on the start screen with nothing to press.
 */
function fallBackToMouse(problem: CameraProblem): void {
  document.body.classList.remove('camera-on');
  say(FALLBACK_SENTENCE[problem]);
  run(new MouseHand());
}

/** Sentences already shown are kept, so a silent sea still says so after a camera failure. */
const said: string[] = [];

function say(sentence: string): void {
  if (said.includes(sentence)) return;
  said.push(sentence);
  notice.textContent = said.join(' ');
  notice.hidden = false;
}

function run(next: HandSource): void {
  source?.stop();
  source = next;
  intro.hidden = true;
  hud.hidden = false;
  nudge.hidden = false;
  // The quiet starts counting from here, not from when the page loaded.
  handPlayedAt = elapsed;
}

let lastFrameMs = performance.now();
/** Seconds the field has been alive, which drives the current and the twinkle. */
let elapsed = 0;
/** Seconds on that same clock when a hand last reached into the notes. */
let handPlayedAt = 0;
let nudging = false;

function frame(now: number): void {
  // A tab that was in the background can hand us a huge gap: cap it.
  const dt = Math.min(0.05, Math.max(0, (now - lastFrameMs) / 1000));
  lastFrameMs = now;
  elapsed += dt;

  // The moon, the fog, the bats and the graveyard run from the moment the page
  // loads: the start screen sits in the same water the instrument does.
  //
  // The candles pulse on the groove, so the beat is read off the same grid clock
  // the music is measured on. Before Start there is no audio clock to read, so
  // the page clock stands in at the same tempo and the start screen still has a
  // pulse in it; after Start the pumpkins and the bass line agree.
  const beats = (audio === null ? elapsed : Math.max(0, audio.now)) / BEAT;
  deep.draw(dt, elapsed, beats - Math.floor(beats));

  if (source !== null) {
    // Hand data for the rest of the app: stable id, palm and index fingertip
    // (screen px), speed (px/s). HandWaves adds the direction of travel.
    const hands = source.poll(now);
    const waves = handWaves.update(hands);

    // The arranger's rules are all per hand, so touches are grouped by the hand
    // that made them before anything decides what sounds.
    const touchesByHand = new Map<number, TouchedNote[]>();
    stepField(notes, {
      dt,
      time: elapsed,
      waves,
      width,
      height,
      onTouch: ({ note, wave, distance }) => {
        const touched: TouchedNote = { noteId: note.id, bandIndex: note.bandIndex, midi: note.midi, distance };
        const existing = touchesByHand.get(wave.id);
        if (existing === undefined) touchesByHand.set(wave.id, [touched]);
        else existing.push(touched);
      },
    });

    play(waves, touchesByHand);
    showGlowsThatHaveSounded();
    // A hand in among the notes counts as playing even when audio failed to
    // start, so a silent sea still stops asking to be played.
    if (touchesByHand.size > 0) handPlayedAt = elapsed;

    renderer.draw(notes, waves, elapsed);
    wisps.draw(hands, dt, elapsed);
    if (debug) fps.tick(now, source);
    updateChord();
    askForHands();
  }

  requestAnimationFrame(frame);
}

/** Fades one faint line in after ten seconds of nobody playing, and out again at a touch. */
function askForHands(): void {
  const idle = elapsed - handPlayedAt >= IDLE_PROMPT_SECONDS;
  if (idle === nudging) return;
  nudging = idle;
  nudge.classList.toggle('listening', idle);
}

/**
 * Hands the frame's touches to the arranger and sounds whatever it decides on.
 * Far fewer notes come back than went in, which is the point.
 */
function play(waves: readonly Wave[], touchesByHand: ReadonlyMap<number, TouchedNote[]>): void {
  const engine = audio;
  if (engine === null) return;

  const hands: HandTouches[] = waves.map((wave) => ({
    handId: wave.id,
    speed: wave.speed,
    dirY: wave.dirY,
    touches: touchesByHand.get(wave.id) ?? [],
  }));

  // A small offset ahead of now, so the grid point is still reachable.
  for (const event of arranger.arrange(hands, engine.now + 0.045)) {
    engine.play(event.layerIndex, midiToFreq(event.midi), event.velocity, event.time);
    const note = noteToFlare(event.sourceNoteId, event.midi, waves, event.handId);
    if (note !== null) pending.push({ note, time: event.time, velocity: event.velocity });
  }
}

/**
 * Which note in the water lights up for a sound. A harmony, bass or arpeggio
 * note has no touched note of its own, so the nearest note of that pitch to the
 * palm stands in for it; without that the sea would sound notes it never lit.
 */
function noteToFlare(sourceNoteId: number | null, midi: number, waves: readonly Wave[], handId: number): Note | null {
  if (sourceNoteId !== null) return byNoteId.get(sourceNoteId) ?? null;
  const hand = waves.find((wave) => wave.id === handId);
  if (hand === undefined) return null;
  return nearestNoteWithPitch(notes, midi, hand.x, hand.y);
}

/** Quantising delays a note by up to a 16th, so hold its glow back to match. */
function showGlowsThatHaveSounded(): void {
  if (audio === null || pending.length === 0) return;
  const timeline = audio.now;
  const waiting: typeof pending = [];
  for (const item of pending) {
    if (item.time <= timeline) {
      ignite(item.note, item.velocity);
      // The soul leaves at the moment the sound arrives, so the wisp and the
      // flare are the same event seen twice.
      wisps.spawn(item.note);
    } else waiting.push(item);
  }
  pending = waiting;
}

function updateChord(): void {
  if (audio === null) return;
  const chord = audio.currentChord;
  if (chordLabel.textContent !== chord) chordLabel.textContent = chord;
}

// The haunted deep draws from the first frame, long before anyone presses Start.
requestAnimationFrame(frame);
