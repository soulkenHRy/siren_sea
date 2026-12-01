// Runs MediaPipe Hand Landmarker in a worker, so tracking never blocks rendering on the page.
import { HandLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
// MediaPipe's WebAssembly runtime, ES module build (module workers can't use the classic one).
// Served from this site, so it always matches the installed package version.
import wasmLoaderUrl from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import wasmBinaryUrl from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import type { CameraHand, Delegate, FromWorker, ToWorker } from './handWorkerMessages.ts';
import type { Point } from './types.ts';

/**
 * Google's published Hand Landmarker model (float16, about 7.8 MB). To self-host it, save the
 * file under `src/` and import it with `?url`, like the WebAssembly files above.
 */
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// MediaPipe hand landmark indices.
const WRIST = 0;
const KNUCKLES = [5, 9, 13, 17]; // base joints of the index, middle, ring, and pinky fingers
const INDEX_TIP = 8;

let landmarker: HandLandmarker | undefined;

function post(message: FromWorker): void {
  self.postMessage(message);
}

self.addEventListener('message', (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  if (message.type === 'init') void init(message.maxHands, message.delegate);
  else detect(message.frame, message.time);
});

/**
 * Loads the model. Only call this once per worker: MediaPipe reads its WebAssembly factory
 * from a global and clears it, and the module cache stops a second load from setting it again.
 * To retry on another delegate, the page starts a new worker.
 */
async function init(maxHands: number, requested: Delegate | 'auto'): Promise<void> {
  try {
    if (landmarker !== undefined) throw new Error('This worker is already initialized.');
    const delegate = requested === 'auto' ? chooseDelegate() : requested;
    landmarker = await HandLandmarker.createFromOptions(
      { wasmLoaderPath: wasmLoaderUrl, wasmBinaryPath: wasmBinaryUrl },
      {
        baseOptions: { modelAssetPath: MODEL_URL, delegate },
        runningMode: 'VIDEO',
        numHands: maxHands,
      },
    );
    post({ type: 'ready', delegate });
  } catch (error) {
    post({ type: 'error', message: String(error) });
  }
}

/** Graphics drivers that render WebGL on the CPU, where the GPU delegate is far slower. */
const SOFTWARE_RENDERER = /swiftshader|software|llvmpipe|basic render/i;

/**
 * Picks the backend for the model.
 *
 * MediaPipe needs WebGL to turn each frame into a tensor whichever backend runs the model, so
 * no WebGL means no hand tracking: fail here rather than load and then break on every frame.
 * When WebGL itself is emulated on the CPU (hardware acceleration off, blocklisted driver),
 * the GPU delegate measures about ten times slower than the CPU one, so prefer the CPU.
 */
function chooseDelegate(): Delegate {
  const canvas = new OffscreenCanvas(1, 1);
  const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
  if (gl === null) throw new Error('WebGL is not available.');
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  // Without the extension the renderer is masked ('WebKit WebGL'); assume a real GPU, the usual case.
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext(); // free the probe context right away
  return SOFTWARE_RENDERER.test(renderer) ? 'CPU' : 'GPU';
}

function detect(frame: VideoFrame, time: number): void {
  try {
    if (landmarker === undefined) throw new Error('Hand tracking is not ready yet.');
    const result = landmarker.detectForVideo(frame, time);
    post({ type: 'hands', hands: result.landmarks.map(toCameraHand) });
  } catch (error) {
    post({ type: 'error', message: String(error) });
  } finally {
    frame.close();
  }
}

function toCameraHand(landmarks: readonly NormalizedLandmark[]): CameraHand {
  const tip = landmarks[INDEX_TIP];
  return { palm: palmCenter(landmarks), indexTip: { x: tip.x, y: tip.y } };
}

/** Palm center: halfway between the wrist and the middle of the four knuckles. */
function palmCenter(landmarks: readonly NormalizedLandmark[]): Point {
  let x = 0;
  let y = 0;
  for (const index of KNUCKLES) {
    x += landmarks[index].x;
    y += landmarks[index].y;
  }
  const wrist = landmarks[WRIST];
  return { x: (wrist.x + x / KNUCKLES.length) / 2, y: (wrist.y + y / KNUCKLES.length) / 2 };
}
