/**
 * Turns hand data into waves through the water.
 *
 * `Hand` carries a position and a speed but no heading, and the push needs to
 * lean the way the hand is travelling. Stable hand ids make that easy: remember
 * where each id was last frame and the heading falls out of the difference.
 *
 * The palm is what parts the water. The index fingertip is left for later.
 */

import type { Hand } from '../vision/index.ts';
import type { Wave } from './field.ts';

interface Previous {
  x: number;
  y: number;
}

export class HandWaves {
  private readonly previous = new Map<number, Previous>();

  /** How many hands are currently remembered. */
  get tracked(): number {
    return this.previous.size;
  }

  /** One wave per hand, in the same order. Call once per animation frame. */
  update(hands: readonly Hand[]): Wave[] {
    const waves = hands.map((hand): Wave => {
      const last = this.previous.get(hand.id);
      const palm = hand.palm;
      const usable = Number.isFinite(palm.x) && Number.isFinite(palm.y);
      let dirX = 0;
      let dirY = 0;

      if (last !== undefined && usable) {
        const dx = palm.x - last.x;
        const dy = palm.y - last.y;
        const length = Math.hypot(dx, dy);
        // A hand that has not moved has no heading, and neither does a jump so
        // large that the length overflows.
        if (length > 0.0001 && Number.isFinite(length)) {
          dirX = dx / length;
          dirY = dy / length;
        }
      }

      return {
        id: hand.id,
        x: usable ? palm.x : 0,
        y: usable ? palm.y : 0,
        speed: Number.isFinite(hand.speed) && hand.speed > 0 ? hand.speed : 0,
        dirX,
        dirY,
      };
    });

    // Remember this frame's palms, and forget hands that have gone.
    const seen = new Set<number>();
    for (const hand of hands) {
      seen.add(hand.id);
      if (Number.isFinite(hand.palm.x) && Number.isFinite(hand.palm.y)) {
        this.previous.set(hand.id, { x: hand.palm.x, y: hand.palm.y });
      }
    }
    for (const id of this.previous.keys()) {
      if (!seen.has(id)) this.previous.delete(id);
    }

    return waves;
  }
}
