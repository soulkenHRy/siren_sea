import './style.css';
import { FpsCounter } from './ui/fpsCounter.ts';
import { PalmOverlay } from './ui/palmOverlay.ts';
import { CameraError, MouseHand, startCameraHands, type CameraProblem, type HandSource } from './vision/index.ts';

const PROBLEM_MESSAGES: Record<CameraProblem, string> = {
  blocked: 'Camera access is blocked. To play with your hands, allow the camera for this site and reload.',
  missing: 'No camera found.',
  unavailable: "The camera couldn't start. It may be in use by another app.",
  unsupported: "This browser can't open the camera here. It needs a recent browser and HTTPS (or localhost).",
  'tracking-failed': "Hand tracking couldn't start. Try reloading, or turn on hardware acceleration in your browser.",
  disconnected: 'The camera disconnected.',
};

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id} in index.html`);
  return element as T;
}

const video = byId<HTMLVideoElement>('camera');
const intro = byId('intro');
const startButton = byId<HTMLButtonElement>('start');
const status = byId('status');
const notice = byId('notice');
const overlay = new PalmOverlay(byId<HTMLCanvasElement>('overlay'));
const fps = new FpsCounter(byId('fps'));

let source: HandSource | null = null;

startButton.addEventListener('click', async () => {
  startButton.disabled = true;
  status.textContent = 'Waiting for camera permission…';
  try {
    const camera = await startCameraHands(video, {
      onCameraReady() {
        document.body.classList.add('camera-on');
        status.textContent = 'Loading hand tracking…';
      },
      onLost: useMouse,
    });
    run(camera);
  } catch (error) {
    console.warn(error);
    useMouse(error instanceof CameraError ? error.problem : 'unavailable');
  }
});

function useMouse(problem: CameraProblem): void {
  document.body.classList.remove('camera-on');
  notice.textContent = `${PROBLEM_MESSAGES[problem]} Move your mouse to play.`;
  notice.hidden = false;
  run(new MouseHand());
}

function run(next: HandSource): void {
  const firstRun = source === null;
  source?.stop();
  source = next;
  intro.hidden = true;
  if (firstRun) requestAnimationFrame(frame);
}

function frame(now: number): void {
  if (source !== null) {
    // Hand data for the rest of the app: stable id, palm and index fingertip (screen px), speed (px/s).
    const hands = source.poll(now);
    overlay.draw(hands);
    fps.tick(now, source);
  }
  requestAnimationFrame(frame);
}
