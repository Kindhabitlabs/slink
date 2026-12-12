import { RingRoadSim, mpsToMph } from '@slink/core';
import { SIM_DEFAULTS as D } from './config';
import { rampGradientCss } from './colors';
import { RingView } from './ringView';
import { TimeSpace } from './timeSpace';
import { MetricsTable } from './metricsTable';
import { setupControls, type Settings } from './controls';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const normal = new RingRoadSim({ seed: D.seed });
const slink = new RingRoadSim({ seed: D.seed });
const ringN = new RingView($('ring-normal'));
const ringS = new RingView($('ring-slink'));
const tsN = new TimeSpace($('ts-normal'));
const tsS = new TimeSpace($('ts-slink'));
const table = new MetricsTable($('metrics-body'), $('measured'));

let paused = false;
let settings: Settings;

/** Step both sims one tick together, feeding the diagrams. */
function stepBoth(): void {
  normal.step();
  slink.step();
  tsN.sample(normal);
  tsS.sample(slink);
}

/** Reset both sims (0% Slink), warm up headlessly, then apply the Slink % and clear metrics. */
function resetAndWarmUp(): void {
  const cfg = {
    seed: D.seed,
    carCount: settings.carCount,
    slinkFraction: 0,
    dataDelay: settings.dataDelay,
    cutInRate: settings.cutInRate,
    human: { noise: settings.jitter },
  } as const;
  normal.reset({ ...cfg, human: { ...normal.config.human, noise: settings.jitter } });
  slink.reset({ ...cfg, human: { ...slink.config.human, noise: settings.jitter } });
  tsN.clear(0);
  tsS.clear(0);
  const steps = Math.round(D.warmUpSeconds / normal.config.dt);
  for (let i = 0; i < steps; i++) stepBoth(); // diagrams fill with the warm-up history
  applyLive(settings);
}

/** Apply live settings. Normal sim never gets Slink cars. */
function applyLive(s: Settings): void {
  const common = { dataDelay: s.dataDelay, cutInRate: s.cutInRate, noise: s.jitter };
  normal.setLive({ ...common, slinkFraction: 0 });
  slink.setLive({ ...common, slinkFraction: s.slinkPercent / 100 });
  normal.resetMetrics(); // fair comparison from this moment
  slink.resetMetrics();
  refreshTable();
}

function refreshTable(): void {
  table.update(normal.metrics(), slink.metrics());
}

settings = setupControls({
  onLive: applyLive,
  onSpeed: () => {},
  onCarCount: () => resetAndWarmUp(),
  onPause: () => (paused = !paused),
  onReset: () => {
    paused = false;
    resetAndWarmUp();
  },
});

$('legend-bar').style.background = rampGradientCss();
$('legend-max').textContent = `${D.speedScaleMaxMph}+ mph`;

// Slink car dashboard (mirrors the phone app).
const dash = {
  card: $('dash-band'),
  cue: $('dash-cue'),
  now: $('dash-now'),
  advised: $('dash-advised'),
  body: $('dash-body'),
  empty: $('dash-empty'),
};
function updateDashboard(): void {
  const car = slink.vehicles.find((v) => v.isSlink);
  dash.body.hidden = !car;
  dash.empty.hidden = !!car;
  if (!car) return;
  const adv = car.advisory;
  const cue = adv?.cue ?? 'none';
  const c = D.cueColors[cue];
  dash.card.style.background = c.bg;
  dash.card.style.color = c.fg;
  dash.cue.textContent = c.label;
  dash.now.textContent = Math.round(mpsToMph(car.speed)).toString();
  dash.advised.textContent =
    adv?.targetSpeed != null ? Math.round(mpsToMph(adv.targetSpeed)).toString() : '--';
}

let last = performance.now();
let budget = 0;
let lastMetrics = 0;
function frame(now: number): void {
  const elapsed = Math.min(0.1, (now - last) / 1000); // cap so a hidden tab doesn't jump
  last = now;
  if (!paused) {
    budget += elapsed * settings.simSpeed;
    const dt = normal.config.dt;
    let steps = Math.floor(budget / dt + 1e-9);
    budget -= steps * dt;
    steps = Math.min(steps, D.maxStepsPerFrame);
    for (let i = 0; i < steps; i++) stepBoth();
  }
  ringN.draw(normal);
  ringS.draw(slink);
  tsN.draw();
  tsS.draw();
  updateDashboard();
  if (now - lastMetrics >= D.metricsRefreshMs) {
    lastMetrics = now;
    if (!paused) refreshTable();
  }
  requestAnimationFrame(frame);
}

resetAndWarmUp();
requestAnimationFrame(frame);
