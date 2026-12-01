import type { Point } from './types.ts';

/** Which backend MediaPipe should run the model on. */
export type Delegate = 'GPU' | 'CPU';

/** Messages from the page to the hand tracking worker. */
export type ToWorker =
  /**
   * Sent once per worker. MediaPipe can only be initialized once in a given worker.
   * With 'auto' the worker picks a backend based on the graphics driver it finds.
   */
  | { readonly type: 'init'; readonly maxHands: number; readonly delegate: Delegate | 'auto' }
  /** `time` is in milliseconds and must increase with every frame. The worker closes `frame`. */
  | { readonly type: 'frame'; readonly frame: VideoFrame; readonly time: number };

/** A hand in normalized camera coordinates (0..1 across the raw, un-mirrored frame). */
export interface CameraHand {
  readonly palm: Point;
  readonly indexTip: Point;
}

/** Messages from the hand tracking worker to the page. */
export type FromWorker =
  | { readonly type: 'ready'; readonly delegate: Delegate }
  /** Sent once for each frame, in order. */
  | { readonly type: 'hands'; readonly hands: readonly CameraHand[] }
  | { readonly type: 'error'; readonly message: string };
