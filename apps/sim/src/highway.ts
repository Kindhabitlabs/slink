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
const inputs = Array.from(document.querySelectorAll('input'));
const demand = inputs.map((input, i) => {
  input.oninput = () => {
    demand[i] = +input.value;
    input.previousElementSibling!.textContent = input.value + (i === 2 ? '%' : ' cars/h');
  };
  return +input.value;
});
inputs.forEach((input) => input.dispatchEvent(new Event('input')));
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
    arrivals[lane] += (dt * (lane === 2 ? demand[1] : demand[0] / 2)) / 3600;
    if (arrivals[lane] >= 1 && !cars.some((c) => c.lane === lane && c.x < 35)) {
      arrivals[lane]--;
      cars.push({
        lane,
        x: -20,
        v: spawnSpeed(lane, -20, cars),
        enter: lane === 2,
        exit: lane === 1 && random() * 100 < demand[2],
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
  document
    .querySelector('polyline')!
    .setAttribute(
      'points',
      history
        .map((v, i) => ((60 - history.length + i) * 500) / 59 + ',' + (64 - v * 0.9))
        .join(' '),
    );
}
function box(x: number, y: number, w: number, h: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}
function landscape() {
  box(0, 0, 1200, 350, 0, '#c5dcb1');
  for (let i = 0; i < 180; i++) {
    const x = random() * 1200,
      h = random() * 350;
    if ((h > 54 && h < 205) || Math.abs(y(2, x) - h) < 48 || Math.abs(y(3, x) - h) < 48) continue;
    const r = 4 + random() * 11;
    box(x + 3, h + 5, r * 2, r * 2, r, '#213e3426');
    box(x, h, r * 2, r * 2, r, random() > 0.5 ? '#609969' : '#77ab70');
    box(x + 2, h + 1, r * 1.5, r * 1.5, r, '#a3ce83aa');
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
    [16, '#acc098'],
    [7, '#e1e2d5'],
    [0, '#414c58'],
  ] as const) {
    path(2, -5, merge, 42 + w, color);
    path(3, split, 1205, 42 + w, color);
    path(0, 0, 1200, 84 + w, color, 21);
  }
  path(0, 0, 1200, 2, '#ffdc80', -17);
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
  path(0, 0, 1200, 2, '#eef2ef', 21);
  ctx.setLineDash([]);
  ctx.font = 'bold 15px system-ui';
  ctx.textAlign = 'center';
  for (const [x, h, label] of [
    [265, 268, 'On-ramp ↗'],
    [933, 268, 'Off-ramp ↘'],
    [600, 25, 'Eastbound →'],
  ] as const) {
    box(x - 62, h - 1, 124, 34, 8, '#fff');
    box(x - 60, h + 1, 120, 30, 6, '#17634f');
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
    box(-14, -7, 28, 14, 4, c.exit ? '#ffad4f' : c.enter ? '#48e0b3' : '#97c4ff');
    box(-9, -6, 17, 12, 3, '#213848');
    box(-6, -5, 10, 10, 2, c.exit ? '#ffd28b' : c.enter ? '#95f6d5' : '#d6e7ff');
    for (const h of [-6, 3]) {
      box(11, h, 3, 3, 1, '#fffde2');
      box(-14, h, 3, 3, 1, c.v < 45 ? '#ff3629' : '#a52b27');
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
  metrics();
  draw();
}
function showPause() {
  get('pause').textContent = paused ? '▶ Play' : 'Ⅱ   Pause';
}
get('pause').onclick = () => {
  paused = !paused;
  showPause();
};
get('rate').onclick = () => {
  rate = rate === 4 ? 1 : rate * 2;
  get('rate').textContent = rate + '×';
};
get('reset').onclick = reset;
reset();
showPause();
let last = performance.now(),
  budget = 0;
function frame(now: number) {
  if (!paused) {
    budget += Math.min(0.1, (now - last) / 1000) * rate;
    while (budget >= 1 / 60) {
      const prev = Math.floor(clock);
      tick(1 / 60);
      budget -= 1 / 60;
      if (Math.floor(clock) > prev) metrics();
    }
    draw();
  }
  last = now;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
