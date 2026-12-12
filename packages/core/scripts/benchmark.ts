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
// ---------------------------------------------------------------------------
const HW_SEEDS = Number(args.get('hwseeds') ?? 8); // more seeds: the bottleneck is near-critical, so single runs are noisy
const HW_WARMUP = Number(args.get('hwwarmup') ?? 600);
const HW_MEASURE = Number(args.get('hwmeasure') ?? 900);
const HW_DELAYS = [0, 30, 60, 120];

function runHighway(slinkFraction: number, dataDelay: number, seed: number): HighwayMetrics {
  const sim = new HighwaySim({ seed, slinkFraction, dataDelay });
  sim.run(HW_WARMUP);
  sim.resetMetrics();
  sim.run(HW_MEASURE);
  return sim.metrics();
}

const hwRows: { label: string; delay: string; m: HighwayMetrics[] }[] = [];
for (const f of FRACTIONS) {
  const delays = f === 0 ? [0] : HW_DELAYS;
  for (const d of delays) {
    const m = Array.from({ length: HW_SEEDS }, (_, s) => runHighway(f, d, s + 1));
    hwRows.push({ label: `${Math.round(f * 100)}%`, delay: f === 0 ? '-' : `${d}s`, m });
  }
}

const hwTable = hwRows.map((r) => {
  const pick = (fn: (x: HighwayMetrics) => number) => avg(r.m.map(fn));
  return {
    'Slink cars': r.label,
    'Data age': r.delay,
    'Avg mph': pick((x) => mpsToMph(x.all.meanSpeed)).toFixed(1),
    'Speed swing mph': pick((x) => mpsToMph(x.all.speedStd)).toFixed(1),
    'Brakes/car/hr': pick((x) => x.all.brakesPerCarHour).toFixed(0),
    'Normal cars brakes/hr': pick((x) => x.human.brakesPerCarHour).toFixed(0),
    MPG: pick((x) => x.all.mpg).toFixed(1),
    'Time stopped %': pick((x) => x.all.stoppedFraction * 100).toFixed(1),
    'Exits/hr': pick((x) => x.exitsPerHour).toFixed(0),
    'Travel min': (pick((x) => x.meanTravelTime) / 60).toFixed(2),
    'Guard hits': pick((x) => x.collisionsPrevented).toFixed(0),
  };
});

console.log(
  `\nHighway with on-ramp, ${HW_SEEDS} seeds, ${HW_WARMUP}s warm-up, ${HW_MEASURE}s measured (stats cover the section upstream of and through the merge)\n`,
);
console.table(hwTable);
