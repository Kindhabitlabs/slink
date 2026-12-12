import { enhanceRanges, PALETTE, setRangeValue } from '@slink/theme';
import {
  advance,
  type Car,
  laneY as y,
  merge,
  split,
  rampStart,
  rampEnd,
  gate,
  taper,
  spawnSpeed,
  mphPerPixelPerSecond,
} from './highwayTraffic';
const canvas = document.querySelector('canvas')!;
canvas.width = 2400;
canvas.height = 700;
const ctx = canvas.getContext('2d')!;
ctx.scale(2, 2);
const get = (id: string) => document.getElementById(id)!;
function slider(id: string, unit: string) {
  const input = get(id) as HTMLInputElement;
  const output = get(id + '-out') as HTMLOutputElement;
  function update() {
    output.value = input.value + unit;
    input.setAttribute('aria-valuetext', output.value);
  }
  input.addEventListener('input', update);
  update();
  return { input, update };
}
enhanceRanges();
const mainFlow = slider('main-flow', ' cars/h');
const rampFlow = slider('ramp-flow', ' cars/h');
const exitShare = slider('exit-share', '%');
const presets = [
  { id: 'light', main: 1400, ramp: 300, exit: 15 },
  { id: 'commuter', main: 3100, ramp: 900, exit: 25 },
  { id: 'rush', main: 4400, ramp: 1600, exit: 35 },
];
function syncPresets() {
  for (const { id, main, ramp, exit } of presets) {
    const matches =
      mainFlow.input.valueAsNumber === main &&
      rampFlow.input.valueAsNumber === ramp &&
      exitShare.input.valueAsNumber === exit;
    get(id).setAttribute('aria-pressed', String(matches));
  }
}
for (const field of [mainFlow, rampFlow, exitShare])
  field.input.addEventListener('input', syncPresets);
for (const { id, main, ramp, exit } of presets) {
  get(id).onclick = () => {
    setRangeValue(mainFlow.input, main, { emit: false });
    setRangeValue(rampFlow.input, ramp, { emit: false });
    setRangeValue(exitShare.input, exit, { emit: false });
    mainFlow.update();
    rampFlow.update();
    exitShare.update();
    syncPresets();
    reset();
  };
}
syncPresets();
let cars: Car[] = [],
  clock = 0,
  seed = 1,
  rate = 1,
  paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
let arrivals = [0, 0, 0],
  history: number[] = [];
function random() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
function tick(dt: number) {
  clock += dt;
  for (let lane = 0; lane < 3; lane++) {
    arrivals[lane] +=
      (dt * (lane === 2 ? rampFlow.input.valueAsNumber : mainFlow.input.valueAsNumber / 2)) / 3600;
    if (arrivals[lane] >= 1 && !cars.some((c) => c.lane === lane && c.x < 35)) {
      arrivals[lane]--;
      cars.push({
        lane,
        x: -20,
        v: spawnSpeed(lane, -20, cars),
        enter: lane === 2,
        exit: lane === 1 && random() * 100 < exitShare.input.valueAsNumber,
      });
    }
  }
  advance(cars, dt);
  cars = cars.filter((c) => c.x < 1220);
}
function metrics() {
  const highway = cars.filter((c) => c.lane < 2 && c.x >= 0 && c.x <= 1200);
  const mph =
    (highway.reduce((sum, c) => sum + c.v, 0) * mphPerPixelPerSecond) / Math.max(1, highway.length);
  get('speed').textContent = Math.round(mph) + ' mph';
  get('queue').textContent = String(
    Math.floor(arrivals[2]) + cars.filter((c) => c.lane === 2 && c.v < 15).length,
  );
  get('count').textContent = String(highway.length);
  get('time').textContent = new Date(clock * 1000).toISOString().slice(11, 19);
  history.push(mph);
  if (history.length > 60) history.shift();
  const plotY = (speed: number) => 96 - (92 * speed) / 70;
  document.querySelector('#plot-marker')!.setAttribute('d', `M499.99 ${plotY(mph)}h.01`);
  document
    .querySelector('#plot polyline')!
    .setAttribute(
      'points',
      history.map((v, i) => ((60 - history.length + i) * 500) / 59 + ',' + plotY(v)).join(' '),
    );
}
function box(x: number, y: number, w: number, h: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}
// Top-down palms are painted once with the rest of the static map.
function palm(x: number, h: number, r: number) {
  ctx.save();
  ctx.translate(x, h);
  ctx.scale(r, r);
  ctx.rotate(random() * Math.PI);
  ctx.fillStyle = random() > 0.45 ? PALETTE.teal : PALETTE.pink;
  for (let leaf = 0; leaf < 8; leaf++) {
    ctx.rotate(Math.PI / 4);
    ctx.globalAlpha = 0.13 + random() * 0.18;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(0.45, -0.45, 1, 0);
    ctx.quadraticCurveTo(0.51, -0.1, 0.42, 0.12);
    ctx.lineTo(0.4, 0);
    ctx.lineTo(0.32, 0.14);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
function landscape() {
  const dusk = ctx.createLinearGradient(0, 0, 1200, 350);
  dusk.addColorStop(0, '#592055');
  dusk.addColorStop(0.48, PALETTE.violet);
  dusk.addColorStop(1, '#2e2357');
  ctx.fillStyle = dusk;
  ctx.fillRect(0, 0, 1200, 350);
  for (let i = 0; i < 110; i++) {
    const x = random() * 1200,
      h = random() * 350;
    if ((h > 48 && h < 218) || Math.abs(y(2, x) - h) < 63 || Math.abs(y(3, x) - h) < 63) continue;
    palm(x, h, 11 + random() * 26);
  }
  function path(
    lane: number,
    start: number,
    end: number,
    width: number,
    color: string,
    offset = 0,
  ) {
    ctx.beginPath();
    for (let x = start; x <= end; x++) ctx.lineTo(x, y(lane, x) + offset);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  for (const [w, color] of [
    [22, PALETTE.magenta + '26'],
    [12, PALETTE.pink + '55'],
    [5, PALETTE.pink],
    [0, '#1e1442'],
  ] as const) {
    path(2, -5, merge, 42 + w, color);
    path(3, split, 1205, 42 + w, color);
    path(0, 0, 1200, 84 + w, color, 21);
  }
  path(0, 0, 1200, 2, PALETTE.gold, -17);
  path(2, 0, rampStart, 2, 'white', -17);
  path(3, rampEnd, 1200, 2, 'white', -17);
  path(2, 0, merge, 2, 'white', 17);
  path(3, split, 1200, 2, 'white', 17);
  path(1, 0, rampStart, 2, 'white', 17);
  path(1, rampEnd, 1200, 2, 'white', 17);
  ctx.setLineDash([9, 8]);
  path(1, rampStart, gate + taper / 2, 2, 'white', 21);
  path(1, split + taper / 2, rampEnd, 2, 'white', 21);
  ctx.setLineDash([15, 13]);
  path(0, 0, 1200, 2, 'white', 21);
  ctx.setLineDash([]);
  ctx.font = 'bold 15px system-ui';
  ctx.textAlign = 'center';
  for (const [x, h, label] of [
    [265, 268, 'On-ramp ↗'],
    [933, 268, 'Off-ramp ↘'],
    [600, 25, 'Eastbound →'],
  ] as const) {
    box(x - 62, h - 1, 124, 34, 8, PALETTE.magenta);
    box(x - 60, h + 1, 120, 30, 6, PALETTE.night);
    ctx.fillStyle = 'white';
    ctx.fillText(label, x, h + 21);
  }
}
landscape();
const bg = document.createElement('canvas');
bg.width = canvas.width;
bg.height = canvas.height;
bg.getContext('2d')!.drawImage(canvas, 0, 0);
function draw() {
  ctx.drawImage(bg, 0, 0, 1200, 350);
  for (const c of cars) {
    ctx.save();
    ctx.translate(c.x, y(c.lane, c.x));
    ctx.rotate(Math.atan(y(c.lane, c.x + 1) - y(c.lane, c.x)));
    box(-13, -5, 28, 15, 5, '#10192788');
    box(-14, -7, 28, 14, 4, c.exit ? PALETTE.orange : c.enter ? PALETTE.teal : PALETTE.sky);
    box(-9, -6, 17, 12, 3, PALETTE.night);
    box(-6, -5, 10, 10, 2, c.exit ? '#ffc190' : c.enter ? '#48e3cd' : '#bcecff');
    for (const h of [-6, 3]) {
      box(11, h, 3, 3, 1, '#fffde2');
      box(-15, h - 1, 5, 5, 1, PALETTE.night);
      box(-15, h, 4, 3, 1, c.v < 45 ? '#ff233c' : '#8c2447');
    }
    ctx.restore();
  }
}
function reset() {
  seed = 10;
  cars = [];
  arrivals = [0.1, 0.68, 0.5];
  history = [];
  for (let i = 0; i < 900; i++) tick(1 / 30);
  clock = 0;
  budget = 0;
  metrics();
  draw();
}
function showPause() {
  get('pause').textContent = paused ? '▶ Play' : 'Ⅱ   Pause';
}
get('pause').onclick = () => {
  paused = !paused;
  if (paused) cancelAnimationFrame(frameId);
  else {
    last = performance.now();
    frameId = requestAnimationFrame(frame);
  }
  showPause();
};
get('rate').onclick = () => {
  rate = rate === 4 ? 1 : rate * 2;
  get('rate').textContent = rate + '×';
};
let frameId = 0;
let budget = 0;
get('reset').onclick = reset;
reset();
showPause();
let last = performance.now();
function frame(now: number) {
  budget += Math.max(0, Math.min(0.1, (now - last) / 1000)) * rate;
  last = now;
  const moved = budget >= 1 / 60;
  while (budget >= 1 / 60) {
    const prev = Math.floor(clock);
    tick(1 / 60);
    budget -= 1 / 60;
    if (Math.floor(clock) > prev) metrics();
  }
  if (moved) draw();
  frameId = requestAnimationFrame(frame);
}
if (!paused) frameId = requestAnimationFrame(frame);
