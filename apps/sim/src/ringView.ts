import type { RingRoadSim } from '@slink/core';
import { SIM_DEFAULTS } from './config';
import { speedColor } from './colors';

/** Draws cars around a circle. Canvas is sized for the device pixel ratio. */
export class RingView {
  private ctx: CanvasRenderingContext2D;
  private size = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  private fit(): void {
    const css = Math.round(this.canvas.clientWidth);
    const dpr = window.devicePixelRatio || 1;
    if (css > 0 && css * dpr !== this.size) {
      this.size = css * dpr;
      this.canvas.width = this.canvas.height = this.size;
    }
  }

  draw(sim: RingRoadSim): void {
    this.fit();
    const { ctx, size } = this;
    if (!size) return;
    ctx.clearRect(0, 0, size, size);
    const cx = size / 2;
    const r = size * 0.38;
    const u = size / 400; // scale unit: designed on a 400px canvas

    ctx.lineWidth = 14 * u;
    ctx.strokeStyle = getComputedStyle(this.canvas).getPropertyValue('--road').trim() || '#888';
    ctx.beginPath();
    ctx.arc(cx, cx, r, 0, Math.PI * 2);
    ctx.stroke();

    const L = sim.config.ringLength;
    const at = (pos: number): [number, number] => {
      const a = (pos / L) * Math.PI * 2 - Math.PI / 2; // clockwise from the top
      return [cx + Math.cos(a) * r, cx + Math.sin(a) * r];
    };

    // Brake glow first so it sits under the cars.
    for (const v of sim.vehicles) {
      if (!v.braking) continue;
      const [x, y] = at(v.position);
      const g = ctx.createRadialGradient(x, y, 0, x, y, 13 * u);
      g.addColorStop(0, SIM_DEFAULTS.brakeGlow);
      g.addColorStop(1, 'rgba(255,40,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, 13 * u, 0, Math.PI * 2);
      ctx.fill();
    }
    // Normal cars, then Slink cars on top.
    for (const slink of [false, true]) {
      for (const v of sim.vehicles) {
        if (v.isSlink !== slink) continue;
        const [x, y] = at(v.position);
        ctx.beginPath();
        if (slink) {
          // A diamond stays distinct even when two cars have the same speed.
          const r = 9 * u;
          ctx.moveTo(x, y - r);
          ctx.lineTo(x + r, y);
          ctx.lineTo(x, y + r);
          ctx.lineTo(x - r, y);
          ctx.closePath();
          ctx.lineJoin = 'round';
          ctx.lineWidth = 5 * u;
          ctx.strokeStyle = '#120b2e';
          ctx.stroke();
        } else ctx.arc(x, y, 4 * u, 0, Math.PI * 2);
        ctx.fillStyle = speedColor(v.speed);
        ctx.fill();
        if (slink) {
          ctx.lineWidth = 2 * u;
          ctx.strokeStyle = '#fff';
          ctx.stroke();
        }
      }
    }
  }
}
