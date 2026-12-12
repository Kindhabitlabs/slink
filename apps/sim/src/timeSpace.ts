import type { RingRoadSim } from '@slink/core';
import { SIM_DEFAULTS } from './config';
import { speedColor } from './colors';

/**
 * Time-space diagram: x = time (scrolls left), y = position on the road.
 * An offscreen canvas holds the picture; each new sample column is drawn at
 * the right edge after shifting everything left, so cost per frame is tiny.
 */
export class TimeSpace {
  private off = document.createElement('canvas');
  private offCtx: CanvasRenderingContext2D;
  private ctx: CanvasRenderingContext2D;
  private secPerPx = SIM_DEFAULTS.diagramWindowSeconds / SIM_DEFAULTS.diagramWidthPx;
  private nextT = 0;
  private dirty = true;

  constructor(private canvas: HTMLCanvasElement) {
    this.off.width = canvas.width = SIM_DEFAULTS.diagramWidthPx;
    this.off.height = canvas.height = SIM_DEFAULTS.diagramHeightPx;
    this.offCtx = this.off.getContext('2d')!;
    this.ctx = canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
    this.clear(0);
  }

  clear(simTime: number): void {
    this.offCtx.fillStyle = '#1b1b1b';
    this.offCtx.fillRect(0, 0, this.off.width, this.off.height);
    this.nextT = simTime;
    this.dirty = true;
  }

  /** Call after every sim step; adds columns when enough sim time has passed. */
  sample(sim: RingRoadSim): void {
    if (sim.time < this.nextT) return;
    this.dirty = true;
    let cols = 0;
    while (sim.time >= this.nextT) {
      cols++;
      this.nextT += this.secPerPx;
    }
    cols = Math.min(cols, this.off.width);
    const { offCtx: c, off } = this;
    c.drawImage(off, -cols, 0);
    const x = off.width - cols;
    const L = sim.config.ringLength;
    const h = off.height;
    for (const v of sim.vehicles) {
      c.fillStyle = speedColor(v.speed);
      const y = Math.floor((v.position / L) * h);
      // 3px tall so a car is a visible short line; wraps at the edge.
      c.fillRect(x, y, cols, 3);
      if (y + 3 > h) c.fillRect(x, 0, cols, y + 3 - h);
    }
  }

  draw(): void {
    if (!this.dirty) return;
    this.ctx.drawImage(this.off, 0, 0);
    this.dirty = false;
  }
}
