import { clampToScreen } from './mapping.ts';
import { HandTracker } from './tracker.ts';
import type { Hand, HandSource, Point, Size } from './types.ts';

/**
 * Fallback when there is no camera: the mouse (or a finger on a touch screen) acts as one hand.
 * The palm and index fingertip are both at the pointer, and speed is measured the same way as
 * for camera hands. The hand disappears when the pointer leaves the window.
 */
export class MouseHand implements HandSource {
  readonly kind = 'mouse';
  updates = 0;

  private pointer: Point | null = null;
  private hands: readonly Hand[] = [];
  private readonly tracker = new HandTracker();

  constructor() {
    window.addEventListener('pointermove', this.handleMove);
    window.addEventListener('pointerdown', this.handleMove);
    window.addEventListener('pointerout', this.handleOut);
  }

  poll(now: number): readonly Hand[] {
    const screen: Size = { width: window.innerWidth, height: window.innerHeight };
    const position = this.pointer === null ? null : clampToScreen(this.pointer, screen);
    const detections = position === null ? [] : [{ palm: position, indexTip: position }];
    this.hands = this.tracker.update(detections, now, screen);
    this.updates += 1;
    return this.hands;
  }

  stop(): void {
    window.removeEventListener('pointermove', this.handleMove);
    window.removeEventListener('pointerdown', this.handleMove);
    window.removeEventListener('pointerout', this.handleOut);
    this.pointer = null;
    this.hands = [];
  }

  private readonly handleMove = (event: PointerEvent): void => {
    if (event.isPrimary) this.pointer = { x: event.clientX, y: event.clientY };
  };

  /** `relatedTarget` is null when the pointer leaves the page (or a touch ends). */
  private readonly handleOut = (event: PointerEvent): void => {
    if (event.isPrimary && event.relatedTarget === null) this.pointer = null;
  };
}
