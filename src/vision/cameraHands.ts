import { CameraError, openCamera, stopStream, type CameraProblem } from './camera.ts';
import type { Delegate, FromWorker, ToWorker } from './handWorkerMessages.ts';
import { cameraToScreen } from './mapping.ts';
import { HandTracker } from './tracker.ts';
import type { Hand, HandSource, Size } from './types.ts';

export const MAX_HANDS = 4;

export interface CameraHandsOptions {
  /** Called once the camera is streaming into the video element. The model may still be loading. */
  onCameraReady?(): void;
  /** Called if tracking stops after it started (camera unplugged, tracking crashed). The source is already stopped. */
  onLost?(problem: CameraProblem): void;
}

/**
 * Asks for the camera, shows it in `video`, and tracks up to four hands with MediaPipe Hand
 * Landmarker in a worker. Rejects with a `CameraError` if any step fails.
 */
export async function startCameraHands(
  video: HTMLVideoElement,
  options: CameraHandsOptions = {},
): Promise<HandSource> {
  if (
    typeof HTMLVideoElement.prototype.requestVideoFrameCallback !== 'function' ||
    typeof VideoFrame !== 'function' ||
    typeof OffscreenCanvas !== 'function'
  ) {
    throw new CameraError('unsupported', 'Needs requestVideoFrameCallback, VideoFrame, and OffscreenCanvas.');
  }
  // The worker downloads the model while the permission prompt is open.
  const tracking = startTracking();
  tracking.catch(() => {}); // Awaited below; this only avoids an "unhandled rejection" if the camera fails first.

  try {
    const stream = await openCamera();
    try {
      await playStream(video, stream);
      options.onCameraReady?.();
      return new CameraHands(video, stream, await tracking, options.onLost);
    } catch (error) {
      stopStream(stream);
      video.srcObject = null;
      throw error;
    }
  } catch (error) {
    tracking.then((worker) => worker.terminate(), () => {});
    throw error;
  }
}

function send(worker: Worker, message: ToWorker, transfer: Transferable[] = []): void {
  worker.postMessage(message, transfer);
}

/**
 * Starts a worker with the model loaded, letting it pick a backend, and retries on the CPU if
 * that fails. The retry needs a second worker: MediaPipe can only initialize once per worker.
 */
async function startTracking(): Promise<Worker> {
  try {
    return await startWorker('auto');
  } catch (error) {
    console.warn('Hand tracking failed to start, retrying on the CPU.', error);
    return startWorker('CPU');
  }
}

function startWorker(delegate: Delegate | 'auto'): Promise<Worker> {
  const worker = new Worker(new URL('./handWorker.ts', import.meta.url), {
    type: 'module',
    name: 'hand-tracking',
  });
  return new Promise((resolve, reject) => {
    const fail = (reason: string) => {
      worker.terminate();
      reject(new CameraError('tracking-failed', `Could not load hand tracking: ${reason}`));
    };
    worker.onmessage = (event: MessageEvent<FromWorker>) => {
      if (event.data.type === 'ready') {
        console.info(`Hand tracking running on the ${event.data.delegate}.`);
        resolve(worker);
      } else if (event.data.type === 'error') fail(event.data.message);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      fail(event.message || 'the worker script failed');
    };
    send(worker, { type: 'init', maxHands: MAX_HANDS, delegate });
  });
}

async function playStream(video: HTMLVideoElement, stream: MediaStream): Promise<void> {
  video.srcObject = stream;
  try {
    await video.play();
  } catch (error) {
    throw new CameraError('unavailable', `Could not play the camera video: ${String(error)}`, { cause: error });
  }
}

/**
 * Sends each new camera frame to the worker and turns the results into screen-space hands.
 * Only one frame is in flight at a time: if tracking is slower than the camera, frames are
 * skipped instead of queueing up, so the hand data never lags behind.
 */
class CameraHands implements HandSource {
  readonly kind = 'camera';
  updates = 0;

  private hands: readonly Hand[] = [];
  private readonly tracker = new HandTracker();
  /** The frame the worker is tracking right now. */
  private inFlight: { time: number; size: Size } | null = null;
  private lastTime = -Infinity;
  private frameRequest: number;
  private stopped = false;
  private readonly video: HTMLVideoElement;
  private readonly stream: MediaStream;
  private readonly worker: Worker;
  private readonly onLost: ((problem: CameraProblem) => void) | undefined;

  constructor(
    video: HTMLVideoElement,
    stream: MediaStream,
    worker: Worker,
    onLost?: (problem: CameraProblem) => void,
  ) {
    this.video = video;
    this.stream = stream;
    this.worker = worker;
    this.onLost = onLost;
    worker.onmessage = this.handleMessage;
    worker.onerror = this.handleWorkerError;
    for (const track of stream.getVideoTracks()) track.addEventListener('ended', this.handleEnded);
    this.frameRequest = video.requestVideoFrameCallback(this.handleFrame);
  }

  poll(): readonly Hand[] {
    return this.hands;
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.video.cancelVideoFrameCallback(this.frameRequest);
    for (const track of this.stream.getVideoTracks()) track.removeEventListener('ended', this.handleEnded);
    stopStream(this.stream);
    this.video.srcObject = null;
    this.worker.terminate(); // also frees the model and its GPU context
    this.inFlight = null;
    this.hands = [];
  }

  private readonly handleFrame = (now: number, metadata: VideoFrameCallbackMetadata): void => {
    if (this.stopped) return;
    this.frameRequest = this.video.requestVideoFrameCallback(this.handleFrame);
    if (this.inFlight !== null) return; // still tracking the previous frame

    // MediaPipe needs strictly increasing timestamps. Capture time keeps speeds accurate
    // even when this callback runs late.
    const time = Math.max(metadata.captureTime ?? now, this.lastTime + 1);
    let frame: VideoFrame;
    try {
      frame = new VideoFrame(this.video, { timestamp: Math.round(time * 1000) });
    } catch {
      return; // no frame available right now; try again on the next one
    }
    this.lastTime = time;
    this.inFlight = { time, size: { width: frame.displayWidth, height: frame.displayHeight } };
    send(this.worker, { type: 'frame', frame, time }, [frame]);
  };

  private readonly handleMessage = (event: MessageEvent<FromWorker>): void => {
    const message = event.data;
    if (this.stopped) return;
    if (message.type === 'error') {
      console.error('Hand tracking stopped.', message.message);
      this.lose('tracking-failed');
      return;
    }
    if (message.type !== 'hands' || this.inFlight === null) return;

    const { time, size } = this.inFlight;
    this.inFlight = null;
    const screen: Size = { width: window.innerWidth, height: window.innerHeight };
    const detections = message.hands.map((hand) => ({
      palm: cameraToScreen(hand.palm, size, screen),
      indexTip: cameraToScreen(hand.indexTip, size, screen),
    }));
    this.hands = this.tracker.update(detections, time, screen);
    this.updates += 1;
  };

  private readonly handleWorkerError = (event: ErrorEvent): void => {
    event.preventDefault();
    console.error('Hand tracking worker crashed.', event.message);
    this.lose('tracking-failed');
  };

  private readonly handleEnded = (): void => {
    this.lose('disconnected');
  };

  private lose(problem: CameraProblem): void {
    if (this.stopped) return;
    this.stop();
    this.onLost?.(problem);
  }
}
