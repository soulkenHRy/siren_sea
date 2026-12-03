import './style.css';
import { SeaAudio } from './audio/index.ts';
import {
  Arranger,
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
import { FpsCounter } from './ui/fpsCounter.ts';
import { PalmOverlay } from './ui/palmOverlay.ts';
import { SeaRenderer } from './ui/seaRenderer.ts';
import { MouseHand, type HandSource } from './vision/index.ts';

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
const overlay = new PalmOverlay(byId<HTMLCanvasElement>('overlay'));
const renderer = new SeaRenderer(byId<HTMLCanvasElement>('sea'));
const fps = new FpsCounter(byId('fps'));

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

startButton.addEventListener('click', async () => {
  startButton.disabled = true;
  status.textContent = 'Waking the water…';
  try {
    // Must happen inside the click: browsers only start audio from a gesture.
    audio = await SeaAudio.start();
  } catch (error) {
    console.warn(error);
    notice.textContent = 'Sound could not start, so the sea is silent. The notes still move.';
    notice.hidden = false;
  }

  // The mouse is one hand, with the same data the webcam tracker produces.
  // Swapping in the camera is one line: await startCameraHands(video).
  run(new MouseHand());
});

function run(next: HandSource): void {
  const firstRun = source === null;
  source?.stop();
  source = next;
  intro.hidden = true;
  hud.hidden = false;
  if (firstRun) requestAnimationFrame(frame);
}

let lastFrameMs = performance.now();
/** Seconds the field has been alive, which drives the current and the twinkle. */
let elapsed = 0;

function frame(now: number): void {
  // A tab that was in the background can hand us a huge gap: cap it.
  const dt = Math.min(0.05, Math.max(0, (now - lastFrameMs) / 1000));
  lastFrameMs = now;
  elapsed += dt;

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

    renderer.draw(notes, waves, elapsed);
    overlay.draw(hands);
    fps.tick(now, source);
    updateChord();
  }

  requestAnimationFrame(frame);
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
    if (item.time <= timeline) ignite(item.note, item.velocity);
    else waiting.push(item);
  }
  pending = waiting;
}

function updateChord(): void {
  if (audio === null) return;
  const chord = audio.currentChord;
  if (chordLabel.textContent !== chord) chordLabel.textContent = chord;
}
