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

let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
$('btn-pause').textContent = paused ? 'Play' : 'Pause';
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
  budget = 0;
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
  draw();
}

function currentMph(sim: RingRoadSim): string {
  if (!sim.vehicles.length) return '--';
  const total = sim.vehicles.reduce((sum, car) => sum + car.speed, 0);
  return mpsToMph(total / sim.vehicles.length).toFixed(1);
}

function refreshTable(): void {
  $('mean-normal').textContent = currentMph(normal);
  $('mean-slink').textContent = currentMph(slink);
  table.update(normal.metrics(), slink.metrics());
}

settings = setupControls({
  onLive: applyLive,
  onSpeed: () => {},
  onCarCount: () => resetAndWarmUp(),
  onPause: () => {
    paused = !paused;
    if (paused) {
      cancelAnimationFrame(frameId);
      refreshTable();
    } else {
      last = performance.now();
      frameId = requestAnimationFrame(frame);
    }
    return paused;
  },
  onReset: () => {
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

function draw() {
  ringN.draw(normal);
  ringS.draw(slink);
  tsN.draw();
  tsS.draw();
  updateDashboard();
}

let frameId = 0;
let budget = 0;
let lastMetrics = 0;
function frame(now: number): void {
  const elapsed = Math.max(0, Math.min(0.1, (now - last) / 1000));
  last = now;
  budget += elapsed * settings.simSpeed;
  const dt = normal.config.dt;
  const steps = Math.floor(budget / dt + 1e-9);
  budget -= steps * dt;
  for (let i = 0; i < Math.min(steps, D.maxStepsPerFrame); i++) stepBoth();
  if (steps) draw();
  if (now - lastMetrics >= D.metricsRefreshMs) {
    lastMetrics = now;
    refreshTable();
  }
  frameId = requestAnimationFrame(frame);
}

resetAndWarmUp();
let last = performance.now();
if (!paused) frameId = requestAnimationFrame(frame);
window.addEventListener('resize', draw);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);
