/**
 * Whether the player has asked for less movement.
 *
 * Everything haunted about the sea is a slow drift — murk, moonbeams, bats, the
 * rising wisps — which is exactly what `prefers-reduced-motion` is about. One
 * module so the canvas layers and the stylesheet answer the question the same way.
 */

const query = window.matchMedia('(prefers-reduced-motion: reduce)');

/** Fraction of its usual speed a drifting thing moves at when less motion is asked for. */
export const CALM_MOTION = 0.06;

/** Read live, not cached: the player can change the setting without reloading. */
export function prefersReducedMotion(): boolean {
  return query.matches;
}

/**
 * Multiplier for drift speeds: 1 normally, nearly still when less motion is asked
 * for. It scales movement only. A fade still takes the time it always took, or a
 * wisp asked to drift slowly would also linger on screen for half a minute.
 */
export function motionScale(): number {
  return query.matches ? CALM_MOTION : 1;
}
