/** A position on screen, in CSS pixels from the top-left corner of the viewport. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A width and height in pixels. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/**
 * One tracked hand. Positions are screen coordinates of the mirrored (selfie) view,
 * so they line up with what the player sees.
 */
export interface Hand {
  /** Same value for as long as the hand stays tracked, including brief dropouts. Never reused. */
  readonly id: number;
  /** Center of the palm. */
  readonly palm: Point;
  /** Tip of the index finger. */
  readonly indexTip: Point;
  /** Smoothed speed of the palm in CSS pixels per second. Never negative. */
  readonly speed: number;
}

/** Where hand data comes from: webcam tracking, or the mouse when there is no camera. */
export type HandSourceKind = 'camera' | 'mouse';

/** Produces the current hands. Both the webcam tracker and the mouse fallback implement this. */
export interface HandSource {
  readonly kind: HandSourceKind;
  /** How many times the hand data has been refreshed (camera frames processed, or mouse samples). */
  readonly updates: number;
  /** Returns the latest hands. Call once per animation frame with the frame's timestamp. */
  poll(now: number): readonly Hand[];
  /** Releases the camera, the tracking model, and event listeners. */
  stop(): void;
}
