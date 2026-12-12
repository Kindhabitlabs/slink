import { mpsToMph, type SimMetrics } from '@slink/core';

interface Row {
  label: string;
  /** Pull a number out of the metrics. */
  get: (m: SimMetrics) => number;
  fmt: (x: number) => string;
  /** Which direction is better. */
  better: 'high' | 'low';
}

const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '-');

const ROWS: Row[] = [
  { label: 'Average speed (mph)', get: (m) => mpsToMph(m.all.meanSpeed), fmt: f1, better: 'high' },
  { label: 'Speed swing (mph)', get: (m) => mpsToMph(m.all.speedStd), fmt: f1, better: 'low' },
  { label: 'Brakes per car per hour', get: (m) => m.all.brakesPerCarHour, fmt: f1, better: 'low' },
  { label: 'Fuel economy (MPG)', get: (m) => m.all.mpg, fmt: f1, better: 'high' },
  { label: 'Time stopped (%)', get: (m) => m.all.stoppedFraction * 100, fmt: f1, better: 'low' },
  {
    label: 'Lane-change cut-ins',
    get: (m) => m.cutIns,
    fmt: (x) => String(Math.round(x)),
    better: 'low',
  },
];

export const formatClock = (sec: number): string => {
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export class MetricsTable {
  private cells: { a: HTMLElement; b: HTMLElement }[] = [];
  private measured: HTMLElement;

  constructor(body: HTMLElement, measured: HTMLElement) {
    this.measured = measured;
    for (const r of ROWS) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<th scope="row">${r.label}</th><td></td><td></td>`;
      body.appendChild(tr);
      this.cells.push({ a: tr.children[1] as HTMLElement, b: tr.children[2] as HTMLElement });
    }
  }

  update(normal: SimMetrics, slink: SimMetrics): void {
    const measured = normal.measuredTime > 0 && slink.measuredTime > 0;
    ROWS.forEach((r, i) => {
      const a = r.get(normal);
      const b = r.get(slink);
      const cell = this.cells[i]!;
      cell.a.textContent = measured ? r.fmt(a) : '--';
      cell.b.textContent = measured ? r.fmt(b) : '--';
      // Only highlight when the displayed values actually differ.
      const differ = cell.a.textContent !== cell.b.textContent;
      const bWins = r.better === 'high' ? b > a : b < a;
      cell.a.classList.toggle('better', differ && !bWins);
      cell.b.classList.toggle('better', differ && bWins);
    });
    this.measured.textContent = measured
      ? `Measured over the last ${formatClock(slink.measuredTime)}`
      : 'Waiting for traffic samples';
  }
}
