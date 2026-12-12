import { enhanceRanges, setRangeValue } from '@slink/theme';
import { SIM_DEFAULTS as D } from './config';

export interface Settings {
  slinkPercent: number;
  dataDelay: number;
  jitter: number;
  cutInRate: number;
  simSpeed: number;
  carCount: number;
}

export interface ControlHandlers {
  /** A live setting changed (everything except car count). */
  onLive: (s: Settings) => void;
  /** Car count changed: needs a full reset and re-warm-up. */
  onCarCount: (s: Settings) => void;
  /** Simulation speed changed (does not reset metrics). */
  onSpeed: (s: Settings) => void;
  onPause: () => boolean; // returns true if now paused
  onReset: () => void;
}

interface Spec {
  key: keyof Settings;
  id: string;
  min: number;
  max: number;
  step: number;
  fmt: (v: number, s: Settings) => string;
  kind: 'live' | 'cars' | 'speed';
}

const SPECS: Spec[] = [
  {
    key: 'slinkPercent',
    id: 'c-slink',
    min: 0,
    max: 50,
    step: 1,
    kind: 'live',
    fmt: (v, s) => `${v}% (${Math.round((v / 100) * s.carCount)} cars)`,
  },
  {
    key: 'dataDelay',
    id: 'c-delay',
    min: 0,
    max: 120,
    step: 5,
    kind: 'live',
    fmt: (v) => (v > D.dataTooOldSeconds ? `${v} s (too old)` : `${v} s`),
  },
  {
    key: 'jitter',
    id: 'c-jitter',
    min: 0,
    max: 0.6,
    step: 0.05,
    kind: 'live',
    fmt: (v) => v.toFixed(2),
  },
  {
    key: 'cutInRate',
    id: 'c-cutin',
    min: 0,
    max: 0.3,
    step: 0.01,
    kind: 'live',
    fmt: (v) => `${v.toFixed(2)} /s`,
  },
  { key: 'simSpeed', id: 'c-speed', min: 1, max: 20, step: 1, kind: 'speed', fmt: (v) => `${v}×` },
  {
    key: 'carCount',
    id: 'c-cars',
    min: 35,
    max: 70,
    step: 1,
    kind: 'cars',
    fmt: (v) => `${v} cars`,
  },
];

export function setupControls(h: ControlHandlers): Settings {
  const s: Settings = {
    slinkPercent: D.slinkPercent,
    dataDelay: D.dataDelaySeconds,
    jitter: D.driverJitter,
    cutInRate: D.cutInRate,
    simSpeed: D.simSpeed,
    carCount: D.carCount,
  };
  const outs: { spec: Spec; out: HTMLElement; input: HTMLInputElement }[] = [];
  const refresh = () =>
    outs.forEach(({ spec, out, input }) => {
      const text = spec.fmt(s[spec.key], s);
      out.textContent = text;
      input.setAttribute('aria-valuetext', text);
    });

  for (const spec of SPECS) {
    const input = document.getElementById(spec.id) as HTMLInputElement;
    const out = document.getElementById(spec.id + '-out')!;
    input.min = String(spec.min);
    input.max = String(spec.max);
    input.step = String(spec.step);
    setRangeValue(input, s[spec.key], { emit: false });
    outs.push({ spec, out, input });
    input.addEventListener('input', () => {
      s[spec.key] = Number(input.value);
      refresh();
      if (spec.kind === 'live') h.onLive(s);
      else if (spec.kind === 'speed') h.onSpeed(s);
    });
    // Car count re-runs the warm-up, so only apply when the user lets go.
    if (spec.kind === 'cars') input.addEventListener('change', () => h.onCarCount(s));
  }
  enhanceRanges();
  refresh();

  const pause = document.getElementById('btn-pause') as HTMLButtonElement;
  pause.addEventListener('click', () => {
    pause.textContent = h.onPause() ? 'Play' : 'Pause';
  });
  document.getElementById('btn-reset')!.addEventListener('click', () => {
    h.onReset();
  });
  return s;
}
