import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cameraToScreen } from './mapping.ts';

/** Any double at all, including NaN, ±Infinity, -0, and extreme magnitudes. */
const anyNumber = fc.double();

/** Normalized camera coordinates, including the slightly-out-of-frame values MediaPipe reports. */
const nearFrame = fc.double({ min: -0.5, max: 1.5, noNaN: true });

const screenSize = fc.record({
  width: fc.double({ min: 0, max: 10_000, noNaN: true }),
  height: fc.double({ min: 0, max: 10_000, noNaN: true }),
});

/** Real camera sizes, plus nonsense such as 0 or NaN (a video reports 0x0 before its first frame). */
const frameSize = fc.oneof(
  fc.record({ width: fc.integer({ min: 1, max: 4096 }), height: fc.integer({ min: 1, max: 4096 }) }),
  fc.record({ width: anyNumber, height: anyNumber }),
);

describe('cameraToScreen (full-screen cover view, mirrored)', () => {
  it('always returns a point inside the screen', () => {
    const coordinate = fc.oneof(nearFrame, anyNumber);
    fc.assert(
      fc.property(coordinate, coordinate, frameSize, screenSize, (x, y, frame, screen) => {
        const point = cameraToScreen({ x, y }, frame, screen);
        expect(point.x).toBeGreaterThanOrEqual(0);
        expect(point.x).toBeLessThanOrEqual(screen.width);
        expect(point.y).toBeGreaterThanOrEqual(0);
        expect(point.y).toBeLessThanOrEqual(screen.height);
      }),
      { numRuns: 2000 },
    );
  });

  it('mirrors like a selfie view: camera left appears on screen right, and up stays up', () => {
    const realFrame = fc.record({ width: fc.integer({ min: 16, max: 4096 }), height: fc.integer({ min: 16, max: 4096 }) });
    const realScreen = fc.record({ width: fc.integer({ min: 200, max: 8000 }), height: fc.integer({ min: 200, max: 8000 }) });
    const firstHalf = fc.double({ min: 0, max: 0.49, noNaN: true });
    const secondHalf = fc.double({ min: 0.51, max: 1, noNaN: true });
    fc.assert(
      fc.property(firstHalf, secondHalf, realFrame, realScreen, (low, high, frame, screen) => {
        const centerX = screen.width / 2;
        const centerY = screen.height / 2;
        expect(cameraToScreen({ x: low, y: 0.5 }, frame, screen).x).toBeGreaterThan(centerX);
        expect(cameraToScreen({ x: high, y: 0.5 }, frame, screen).x).toBeLessThan(centerX);
        expect(cameraToScreen({ x: 0.5, y: low }, frame, screen).y).toBeLessThan(centerY);
        expect(cameraToScreen({ x: 0.5, y: high }, frame, screen).y).toBeGreaterThan(centerY);
      }),
    );
  });
});
