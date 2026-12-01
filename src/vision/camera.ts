/** Why webcam hand tracking isn't running. */
export type CameraProblem =
  | 'blocked' // the user or a browser policy denied camera access
  | 'missing' // no camera is connected
  | 'unavailable' // a camera exists but couldn't start (often: in use by another app)
  | 'unsupported' // no camera API here (needs HTTPS or localhost and a recent browser)
  | 'tracking-failed' // the hand tracking model couldn't load or stopped working
  | 'disconnected'; // the camera stopped during the session

export class CameraError extends Error {
  readonly problem: CameraProblem;

  constructor(problem: CameraProblem, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'CameraError';
    this.problem = problem;
  }
}

/** Asks for the front camera. Rejects with a `CameraError` describing what went wrong. */
export async function openCamera(): Promise<MediaStream> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    throw new CameraError('unsupported', 'getUserMedia is not available in this context.');
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (error) {
    throw new CameraError(problemFor(error), `Could not open the camera: ${String(error)}`, { cause: error });
  }
}

function problemFor(error: unknown): CameraProblem {
  const name = typeof error === 'object' && error !== null && 'name' in error ? String(error.name) : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'blocked';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'missing';
    case 'NotSupportedError':
    case 'TypeError':
      return 'unsupported';
    default: // NotReadableError, AbortError, ...
      return 'unavailable';
  }
}

export function stopStream(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}
