/**
 * Headless comparison: how much does Slink help, and how fresh must the data be?
 * Run with `npm run benchmark`. Optional flags: --seeds 3 --warmup 300 --measure 600
 */
import {
  HighwaySim,
  RingRoadSim,
  mpsToMph,
  type HighwayMetrics,
  type SimMetrics,
} from '../src/index';

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2)
  args.set(process.argv[i]!.replace(/^--/, ''), process.argv[i + 1] ?? '');
const SEEDS = Number(args.get('seeds') ?? 3);
const WARMUP = Number(args.get('warmup') ?? 300);
const MEASURE = Number(args.get('measure') ?? 600);

const FRACTIONS = [0, 0.05, 0.1, 0.2];
const DELAYS = [0, 30, 60];

interface Row {
  label: string;
  delay: string;
  m: SimMetrics[];
}

function runOnce(
  slinkFraction: number,
  dataDelay: number,
  seed: number,
  cutInRate = 0,
): SimMetrics {
  const sim = new RingRoadSim({ seed });
  sim.run(WARMUP); // let waves form with human drivers only
  sim.setLive({ slinkFraction, dataDelay, cutInRate });
  sim.resetMetrics();
  sim.run(MEASURE);
  return sim.metrics();
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

const rows: Row[] = [];
for (const f of FRACTIONS) {
  const delays = f === 0 ? [0] : DELAYS;
  for (const d of delays) {
    const m = Array.from({ length: SEEDS }, (_, s) => runOnce(f, d, s + 1));
    rows.push({ label: `${Math.round(f * 100)}%`, delay: f === 0 ? '-' : `${d}s`, m });
  }
}
// Cut-ins: other drivers filling the gaps Slink cars leave.
for (const rate of [0.05, 0.2]) {
  const m = Array.from({ length: SEEDS }, (_, s) => runOnce(0.1, 0, s + 1, rate));
  rows.push({ label: `10% +cut-ins ${rate}/s`, delay: '0s', m });
}

const table = rows.map((r) => {
  const pick = (fn: (x: SimMetrics) => number) => avg(r.m.map(fn));
  return {
    'Slink cars': r.label,
    'Data age': r.delay,
    'Avg mph': pick((x) => mpsToMph(x.all.meanSpeed)).toFixed(1),
    'Speed swing mph': pick((x) => mpsToMph(x.all.speedStd)).toFixed(1),
    'Brakes/car/hr': pick((x) => x.all.brakesPerCarHour).toFixed(0),
    'Normal cars brakes/hr': pick((x) => x.human.brakesPerCarHour).toFixed(0),
    MPG: pick((x) => x.all.mpg).toFixed(1),
    'Time stopped %': pick((x) => x.all.stoppedFraction * 100).toFixed(1),
    'Cut-ins': pick((x) => x.cutIns).toFixed(0),
    'Guard hits': pick((x) => x.collisionsPrevented).toFixed(0),
  };
});

console.log(`Ring road, ${SEEDS} seeds, ${WARMUP}s warm-up, ${MEASURE}s measured\n`);
console.table(table);

// ---------------------------------------------------------------------------
// Open highway with an on-ramp bottleneck: the traffic ahead is not the global
// average, so data age should matter more here than on the ring.
// Every row uses the same paired seeds 1..N, so rows are directly comparable.
// ---------------------------------------------------------------------------
const HW_SEEDS = Number(args.get('hwseeds') ?? 8); // the bottleneck is near-critical, so single runs are noisy
const HW_WARMUP = Number(args.get('hwwarmup') ?? 600);
const HW_MEASURE = Number(args.get('hwmeasure') ?? 900);
const HW_DELAYS = [0, 30, 60];
const HW_FRACTIONS = [0, 0.1, 0.2];
const JAM_MPH = 20; // a seed counts as "jammed" if its section mean speed is below this

const SCENARIOS = [
  { name: 'Control 1200+300 veh/h', inflow: 1200, ramp: 300 },
  { name: 'Rush hour 1600+500 veh/h', inflow: 1600, ramp: 500 },
];

interface HwRun {
  m: HighwayMetrics;
  rampGrowth: number;
}

function runHighway(
  inflow: number,
  ramp: number,
  slinkFraction: number,
  dataDelay: number,
  seed: number,
): HwRun {
  const sim = new HighwaySim({
    seed,
    slinkFraction,
    dataDelay,
    inflowPerHour: inflow,
    rampInflowPerHour: ramp,
  });
  sim.run(HW_WARMUP);
  sim.resetMetrics();
  const rampStart = sim.rampQueue;
  sim.run(HW_MEASURE);
  return { m: sim.metrics(), rampGrowth: sim.rampQueue - rampStart };
}

const median = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y);
  const h = a.length >> 1;
  return a.length % 2 ? a[h]! : (a[h - 1]! + a[h]!) / 2;
};

console.log(
  `\nHighway with on-ramp, ${HW_SEEDS} paired seeds, ${HW_WARMUP}s warm-up, ${HW_MEASURE}s measured (stats cover the section upstream of and through the merge). Jammed = seed whose section mean speed is under ${JAM_MPH} mph. Ramp-queue growth = cars waiting at the end minus the start of the measured window.`,
);
for (const sc of SCENARIOS) {
  const rows: Record<string, string>[] = [];
  for (const f of HW_FRACTIONS) {
    for (const d of f === 0 ? [0] : HW_DELAYS) {
      const runs = Array.from({ length: HW_SEEDS }, (_, s) =>
        runHighway(sc.inflow, sc.ramp, f, d, s + 1),
      );
      const pick = (fn: (x: HighwayMetrics) => number) => avg(runs.map((r) => fn(r.m)));
      const brakes = runs.map((r) => r.m.all.brakesPerCarHour);
      const jammed = runs.filter((r) => mpsToMph(r.m.all.meanSpeed) < JAM_MPH).length;
      rows.push({
        'Slink cars': `${Math.round(f * 100)}%`,
        'Data age': f === 0 ? '-' : `${d}s`,
        'Avg mph': pick((x) => mpsToMph(x.all.meanSpeed)).toFixed(1),
        'Jammed seeds': `${jammed}/${HW_SEEDS}`,
        'Speed swing mph': pick((x) => mpsToMph(x.all.speedStd)).toFixed(1),
        'Brakes/car/hr mean': avg(brakes).toFixed(0),
        'Brakes median': median(brakes).toFixed(0),
        'Brakes min-max': `${Math.min(...brakes).toFixed(0)}-${Math.max(...brakes).toFixed(0)}`,
        'Exits/hr': pick((x) => x.exitsPerHour).toFixed(0),
        'Ramp queue growth': avg(runs.map((r) => r.rampGrowth)).toFixed(1),
        Merges: pick((x) => x.merged).toFixed(0),
        'On-road min (mixed routes)': (pick((x) => x.meanTravelTime) / 60).toFixed(2),
        MPG: pick((x) => x.all.mpg).toFixed(1),
        'Guard hits': pick((x) => x.collisionsPrevented).toFixed(0),
      });
    }
  }
  console.log(`\n${sc.name}\n`);
  console.table(rows);
}

console.log(`
Notes (read before quoting these numbers):
- Slink cars in the simulators run an EXPERIMENTAL gap-aware hybrid: plain/weighted mean of
  traffic ahead plus a gap cap. The phone app uses the plain mean with no gap cap.
- The gap-cap setting is scenario-specific (ring maxGapFactor 6, highway 1.2). No single value
  works for both yet: see "Research notes" in README.md.
- Highway: Slink gives ramp drivers fewer merge slots (about 7% fewer merges at 20% Slink).
- "On-road min" excludes time spent waiting to enter or merge, and mixes mainline and ramp routes.
- Held-out seeds check noise, not generalization to other roads.
`);
