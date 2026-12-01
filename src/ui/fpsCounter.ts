import type { HandSource } from '../vision/index.ts';

const REFRESH_MS = 500;

/** Small text readout: frames drawn per second, and camera frames tracked per second. */
export class FpsCounter {
  private readonly element: HTMLElement;
  private source: HandSource | null = null;
  private windowStart = 0;
  private frames = 0;
  private updatesAtStart = 0;

  constructor(element: HTMLElement) {
    this.element = element;
  }

  /** Call once per animation frame. */
  tick(now: number, source: HandSource): void {
    if (source !== this.source) {
      this.source = source;
      this.restart(now);
      return;
    }
    this.frames += 1;
    const elapsed = now - this.windowStart;
    if (elapsed < REFRESH_MS) return;

    const perSecond = (count: number) => Math.round((count * 1000) / elapsed);
    const fps = `${perSecond(this.frames)} fps`;
    this.element.textContent =
      source.kind === 'camera' ? `${fps} · tracking ${perSecond(source.updates - this.updatesAtStart)} fps` : fps;
    this.element.hidden = false;
    this.restart(now);
  }

  private restart(now: number): void {
    this.windowStart = now;
    this.frames = 0;
    this.updatesAtStart = this.source?.updates ?? 0;
  }
}
