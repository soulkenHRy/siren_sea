import './style.css';
import { SeaAudio } from './audio/index.ts';
import {
  DEFAULT_NOTE_COUNT,
  HandWaves,
  NoteScheduler,
  createField,
  ignite,
  relayoutField,
  stepField,
  type Note,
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
const scheduler = new NoteScheduler();
const handWaves = new HandWaves();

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

    stepField(notes, { dt, time: elapsed, waves, width, height, onTouch: sound });
    showGlowsThatHaveSounded();

    renderer.draw(notes, waves, elapsed);
    overlay.draw(hands);
    fps.tick(now, source);
    updateChord();
  }

  requestAnimationFrame(frame);
}

/**
 * Asks the scheduler for permission to sound a note the hand just touched.
 * Most requests during a fast sweep are turned down, which is the point.
 */
function sound(note: Note, velocity: number): void {
  const engine = audio;
  if (engine === null) return;
  // A small offset ahead of now, so the grid point is still reachable.
  const slot = scheduler.request(note.id, engine.now + 0.045, velocity);
  if (slot === null) return;
  engine.play(note.layerIndex, note.freq, slot.velocity, slot.time);
  pending.push({ note, time: slot.time, velocity: slot.velocity });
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
