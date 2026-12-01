import type { Point, Size } from './types.ts';

/** Limits `value` to [min, max]. NaN becomes `min`, so the result is always in range (given min <= max). */
export function clamp(value: number, min: number, max: number): number {
  if (value > max) return max;
  if (value >= min) return value;
  return min;
}

/** A usable length: NaN, infinite, and negative values become 0. */
function lengthOrZero(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** Keeps a point that is already in screen coordinates inside the screen. */
export function clampToScreen(point: Point, screen: Size): Point {
  return {
    x: clamp(point.x, 0, lengthOrZero(screen.width)),
    y: clamp(point.y, 0, lengthOrZero(screen.height)),
  };
}

/**
 * Maps a point in the camera image to the screen.
 *
 * `point` is normalized to the raw, un-mirrored camera frame, the way MediaPipe reports
 * landmarks: x goes right and y goes down, from 0 to 1 across the frame. Values a little
 * outside 0..1 happen when a hand is partly out of view.
 *
 * The screen shows the frame like `object-fit: cover` (scaled to fill the screen, centered,
 * overflow cropped) and mirrored horizontally like a selfie view.
 *
 * The result is in CSS pixels and always inside the screen, [0, width] x [0, height].
 * Points in the cropped part of the frame are clamped to the nearest screen edge.
 */
export function cameraToScreen(point: Point, frame: Size, screen: Size): Point {
  const screenWidth = lengthOrZero(screen.width);
  const screenHeight = lengthOrZero(screen.height);
  // Until the camera reports its size, treat the frame as the same shape as the screen.
  const knownFrame = lengthOrZero(frame.width) > 0 && lengthOrZero(frame.height) > 0;
  const frameWidth = knownFrame ? frame.width : screenWidth;
  const frameHeight = knownFrame ? frame.height : screenHeight;

  // object-fit: cover scales the frame until it fills both dimensions, then centers it.
  const scale = Math.max(screenWidth / frameWidth, screenHeight / frameHeight);
  const shownWidth = frameWidth * scale;
  const shownHeight = frameHeight * scale;
  const x = (screenWidth - shownWidth) / 2 + point.x * shownWidth;
  const y = (screenHeight - shownHeight) / 2 + point.y * shownHeight;

  return {
    x: clamp(screenWidth - x, 0, screenWidth), // mirrored
    y: clamp(y, 0, screenHeight),
  };
}
