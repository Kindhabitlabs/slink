/**
 * Open-road highway simulation with an on-ramp bottleneck.
 *
 * Cars enter at one end, drive a one-lane road, and leave at the other end.
 * Part-way along, an on-ramp feeds extra cars into the traffic. Ramp drivers
 * accept short gaps, which makes the cars behind them brake, and that braking
 * grows into stop-and-go waves travelling upstream of the ramp. This is the
 * honest test for Slink: here the traffic ahead is NOT the same as the global
 * average, so how old the traffic feed is really can matter.
 *
 * Drivers are the same as in ringRoad.ts: humans use IDM with a reaction delay
 * and noise; Slink cars drive the smoothed average speed of traffic ahead but
 * never closer than a human would.
 */
import type { TrafficSample } from './types';
import { DEFAULT_IDM, idmAccel, type IdmParams } from './humanDriver';
import { DEFAULT_SLINK_CONFIG, SlinkController, type SlinkConfig } from './slinkController';
import { MetricsAccumulator, type GroupMetrics } from './metrics';
import { Random } from './random';
import { clamp } from './units';
import type { SimVehicle } from './ringRoad';

export interface HighwayConfig {
  /** Road length, metres. Cars leave at the far end. */
  roadLength: number;
  /** Car length, metres. */
  carLength: number;
  /** Mainline demand entering at x = 0, cars per hour. */
  inflowPerHour: number;
  /** Where the on-ramp meets the road, metres from the start. */
  rampPosition: number;
  /** Ramp cars may merge between rampPosition and rampPosition + this, metres. */
  mergeZoneLength: number;
  /** Ramp demand, cars per hour. */
  rampInflowPerHour: number;
  /** Share of cars using Slink, 0–1 (applies to new mainline and ramp cars). */
  slinkFraction: number;
  /** How old the traffic feed is when it reaches Slink cars, seconds. */
  dataDelay: number;
  /** Seconds between traffic feed updates. */
  dataInterval: number;
  /** Braking harder than this (m/s²) counts as "hitting the brakes". */
  brakeThreshold: number;
  /** How firmly a Slink car follows its advice, 1/s. */
  slinkTrackingGain: number;
  /** Speed new cars enter at, m/s (lower if the car ahead is slow). */
  entrySpeed: number;
  /** Stats only count cars from here to the end of the merge zone, metres. */
  sectionStart: number;
  /** Simulation time step, seconds. */
  dt: number;
  seed: number;
  human: IdmParams;
  slink: SlinkConfig;
}

export const DEFAULT_HIGHWAY_CONFIG: HighwayConfig = {
  roadLength: 3000,
  carLength: 5,
  inflowPerHour: 1600, // main road demand; with the ramp it exceeds merge capacity (rush hour)
  rampPosition: 2000,
  mergeZoneLength: 200,
  // Ramp demand. Together (1500/h) they slightly exceed what the road carries
  // past the ramp with short-gap merging (~1450/h), so a jam builds upstream.
  // At 1450/h or less the road stays free-flowing; the edge is sharp.
  rampInflowPerHour: 500,
  slinkFraction: 0,
  dataDelay: 0,
  dataInterval: 1,
  brakeThreshold: 1.0,
  slinkTrackingGain: 0.4,
  entrySpeed: 25,
  sectionStart: 500,
  dt: 0.1,
  seed: 1,
  human: DEFAULT_IDM,
  slink: {
    ...DEFAULT_SLINK_CONFIG,
    horizon: 800,
    weightLength: 800 / 3,
    // Tuned (8+8 paired seeds, rush hour, 20% Slink): 1.2 keeps exits/h and
    // travel time at baseline; 1.5+ open holes the ramp can't use and lose
    // 3-10% throughput. Same value as the default, set here on purpose.
    maxGapFactor: 1.2,
  },
};

/** A road car. lane 0 = mainline, 1 = waiting on the ramp (drawing only). */
export interface HighwayVehicle extends SimVehicle {
  lane: 0 | 1;
  /** Simulation time the car entered the road (start or merge), seconds. */
  entryTime: number;
}

export interface HighwayMetrics {
  /** Cars inside the measurement section only. */
  all: GroupMetrics;
  human: GroupMetrics;
  slink: GroupMetrics;
  /** Cars leaving the far end per hour. */
  exitsPerHour: number;
  /** Mean entry-to-exit travel time of cars that left, seconds. */
  meanTravelTime: number;
  meanTravelTimeHuman: number;
  meanTravelTimeSlink: number;
  /** Mainline cars waiting to enter (demand the road could not take yet). */
  upstreamQueue: number;
  /** Cars waiting on the ramp. */
  rampQueue: number;
  /** Ramp cars that have merged since metrics were reset. */
  merged: number;
  /** Times the safety guard had to stop a car from overlapping the one ahead. */
  collisionsPrevented: number;
  /** Seconds of simulated time since metrics were last reset. */
  measuredTime: number;
}

/** Settings that can change while the simulation runs. The rest need reset(). */
export type HighwayLiveSettings = Pick<
  HighwayConfig,
  'slinkFraction' | 'dataDelay' | 'inflowPerHour' | 'rampInflowPerHour' | 'slinkTrackingGain'
> & { noise: number };

interface Snapshot {
  t: number;
  ids: Int32Array;
  pos: Float64Array;
  v: Float64Array;
}

/** A car's own recent past, for reaction delay. */
interface History {
  pos: Float64Array;
  v: Float64Array;
  head: number;
  /** How many real samples have been recorded (capped at the buffer length). */
  filled: number;
}

/** Index of the sample `stepsBack` steps before the newest one. */
function histIndex(h: History, stepsBack: number): number {
  const len = h.pos.length;
  return (((h.head - stepsBack) % len) + len) % len;
}

/** Gap used for a car with nothing ahead. */
const FREE_ROAD = 1e4;

export class HighwaySim {
  config: HighwayConfig;
  time = 0;
  /** Mainline cars, sorted by position, front car first. */
  vehicles: HighwayVehicle[] = [];

  private rng!: Random;
  /** Separate stream for choosing Slink cars, so runs differing only in Slink share demand. */
  private spawnRng!: Random;
  private nextId = 0;
  private demand = 0;
  private rampDemand = 0;
  private controllers = new Map<number, SlinkController>();
  private histories = new Map<number, History>();
  private probes: Snapshot[] = [];
  private nextProbeTime = 0;
  private samplesFor = new Map<number, { probeT: number; samples: TrafficSample[] }>();
  private metricsAll = new MetricsAccumulator();
  private metricsHuman = new MetricsAccumulator();
  private metricsSlink = new MetricsAccumulator();
  private metricsStart = 0;
  private collisionsPrevented = 0;
  private merged = 0;
  private exits = 0;
  private travelSum = 0;
  private travelSumHuman = 0;
  private exitsHuman = 0;
  private travelSumSlink = 0;
  private exitsSlink = 0;

  constructor(config: Partial<HighwayConfig> = {}) {
    this.config = mergeConfig(DEFAULT_HIGHWAY_CONFIG, config);
    this.reset();
  }

  /** Start over with an empty road. */
  reset(config: Partial<HighwayConfig> = {}): void {
    this.config = mergeConfig(this.config, config);
    this.rng = new Random(this.config.seed);
    this.spawnRng = new Random(this.config.seed + 1000);
    this.time = 0;
    this.nextId = 0;
    this.demand = 0;
    this.rampDemand = 0;
    this.vehicles = [];
    this.controllers.clear();
    this.histories.clear();
    this.probes = [];
    this.nextProbeTime = 0;
    this.samplesFor.clear();
    this.resetMetrics();
  }

  /** Change settings that are safe to change mid-run. slinkFraction affects future cars only. */
  setLive(settings: Partial<HighwayLiveSettings>): void {
    const { noise, slinkFraction, ...rest } = settings;
    Object.assign(this.config, rest);
    if (noise !== undefined) this.config.human = { ...this.config.human, noise };
    if (slinkFraction !== undefined) this.config.slinkFraction = clamp(slinkFraction, 0, 1);
  }

  /** Clear stats, e.g. after letting waves form during a warm-up. */
  resetMetrics(): void {
    this.metricsAll = new MetricsAccumulator();
    this.metricsHuman = new MetricsAccumulator();
    this.metricsSlink = new MetricsAccumulator();
    this.metricsStart = this.time;
    this.collisionsPrevented = 0;
    this.merged = 0;
    this.exits = 0;
    this.travelSum = 0;
    this.travelSumHuman = 0;
    this.exitsHuman = 0;
    this.travelSumSlink = 0;
    this.exitsSlink = 0;
  }

  metrics(): HighwayMetrics {
    const measured = this.time - this.metricsStart;
    const mean = (sum: number, n: number) => (n > 0 ? sum / n : 0);
    return {
      all: this.metricsAll.summary(),
      human: this.metricsHuman.summary(),
      slink: this.metricsSlink.summary(),
      exitsPerHour: measured > 0 ? this.exits / (measured / 3600) : 0,
      meanTravelTime: mean(this.travelSum, this.exits),
      meanTravelTimeHuman: mean(this.travelSumHuman, this.exitsHuman),
      meanTravelTimeSlink: mean(this.travelSumSlink, this.exitsSlink),
      upstreamQueue: this.upstreamQueue,
      rampQueue: this.rampQueue,
      merged: this.merged,
      collisionsPrevented: this.collisionsPrevented,
      measuredTime: measured,
    };
  }

  /** Mainline cars that want to enter but have no room yet. */
  get upstreamQueue(): number {
    return Math.floor(this.demand);
  }

  /** Cars waiting on the ramp. */
  get rampQueue(): number {
    return Math.floor(this.rampDemand);
  }

  /** End of the merge zone, metres. */
  get sectionEnd(): number {
    return this.config.rampPosition + this.config.mergeZoneLength;
  }

  /** The first car waiting on the ramp (lane 1, for drawing), or null if none. */
  rampWaitingVehicle(): HighwayVehicle | null {
    if (this.rampQueue < 1) return null;
    return {
      id: -1,
      position: this.config.rampPosition,
      speed: 0,
      accel: 0,
      isSlink: false,
      advisory: null,
      filteredAccel: 0,
      braking: false,
      lane: 1,
      entryTime: this.time,
    };
  }

  /** Clear road (metres) between car `i` and the car ahead of it, right now. */
  gapOf(i: number): number {
    if (i === 0) return FREE_ROAD;
    return this.vehicles[i - 1]!.position - this.config.carLength - this.vehicles[i]!.position;
  }

  /** Run for `seconds` of simulated time. */
  run(seconds: number): void {
    const steps = Math.round(seconds / this.config.dt);
    for (let s = 0; s < steps; s++) this.step();
  }

  /** Advance one time step (config.dt seconds). */
  step(): void {
    const c = this.config;
    const dt = c.dt;
    const cars = this.vehicles;
    const n = cars.length;

    // 1. Record the present in each car's own history (reaction delay).
    const histLen = Math.max(1, Math.round(c.human.reactionTime / dt)) + 1;
    for (const veh of cars) {
      const h = this.histories.get(veh.id)!;
      h.head = (h.head + 1) % h.pos.length;
      h.pos[h.head] = veh.position;
      h.v[h.head] = veh.speed;
      h.filled = Math.min(h.filled + 1, h.pos.length);
    }

    // 2. Traffic feed: a snapshot every dataInterval seconds.
    if (this.time >= this.nextProbeTime) {
      this.probes.push(this.snapshot());
      this.nextProbeTime = this.time + c.dataInterval;
      const keepFrom = this.time - Math.max(600, c.dataDelay + 60);
      while (this.probes.length && this.probes[0]!.t < keepFrom) this.probes.shift();
    }
    const probe = this.probeAt(this.time - c.dataDelay);

    // 3. Each driver decides how hard to accelerate (the car ahead is index i - 1).
    const accel = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const veh = cars[i]!;
      // Both cars are read at the SAME past moment: the reaction delay, or less
      // if either car only just entered the road (it has no older history).
      const me = this.histories.get(veh.id)!;
      const lh = i > 0 ? this.histories.get(cars[i - 1]!.id)! : null;
      const back = Math.min(histLen - 1, me.filled - 1, lh ? lh.filled - 1 : Infinity);
      const myIdx = histIndex(me, back);
      const myPos = me.pos[myIdx]!;
      const myV = me.v[myIdx]!;
      let gap = FREE_ROAD;
      let leadV = myV;
      if (lh) {
        const li = histIndex(lh, back);
        gap = lh.pos[li]! - c.carLength - myPos;
        leadV = lh.v[li]!;
      }
      const human = idmAccel(myV, gap, leadV, c.human);

      const controller = this.controllers.get(veh.id);
      if (veh.isSlink && controller) {
        const samples = probe ? this.samplesFromProbe(veh, probe) : [];
        const advice = controller.update({
          now: this.time,
          dt,
          ownSpeed: veh.speed,
          samples,
          ...(i > 0 ? { gapAhead: this.gapOf(i), leadSpeed: cars[i - 1]!.speed } : {}),
        });
        veh.advisory = advice;
        if (advice.targetSpeed !== null) {
          // Drive the advice smoothly, but never closer than a normal driver would.
          const track = clamp(
            c.slinkTrackingGain * (advice.targetSpeed - veh.speed),
            -c.human.comfortDecel,
            c.human.maxAccel,
          );
          accel[i] = Math.min(track, human);
          continue;
        }
      }
      accel[i] = human + c.human.noise * this.rng.gaussian();
    }

    // 4. Move.
    for (let i = 0; i < n; i++) {
      const veh = cars[i]!;
      const newSpeed = Math.max(0, veh.speed + accel[i]! * dt);
      veh.position += ((veh.speed + newSpeed) / 2) * dt;
      veh.accel = (newSpeed - veh.speed) / dt;
      veh.speed = newSpeed;
    }

    // 5. Safety guard, front to back: no car may overlap the one ahead.
    for (let i = 1; i < n; i++) {
      const veh = cars[i]!;
      const lead = cars[i - 1]!;
      if (lead.position - c.carLength - veh.position < 0.1) {
        veh.position = lead.position - c.carLength - 0.1;
        veh.speed = Math.min(veh.speed, lead.speed);
        this.collisionsPrevented++;
      }
    }

    // 6. Cars past the end of the road leave.
    while (cars.length && cars[0]!.position > c.roadLength) {
      const gone = cars.shift()!;
      const travel = this.time - gone.entryTime;
      this.exits++;
      this.travelSum += travel;
      if (gone.isSlink) {
        this.exitsSlink++;
        this.travelSumSlink += travel;
      } else {
        this.exitsHuman++;
        this.travelSumHuman += travel;
      }
      this.controllers.delete(gone.id);
      this.histories.delete(gone.id);
      this.samplesFor.delete(gone.id);
    }

    // 7. Demand arrives; cars enter or merge if there is room.
    this.demand += (c.inflowPerHour * dt) / 3600;
    this.rampDemand += (c.rampInflowPerHour * dt) / 3600;
    if (this.demand >= 1) this.trySpawn(histLen);
    if (this.rampDemand >= 1) this.tryMerge(histLen);

    // 8. Stats, for cars inside the measurement section only.
    const blend = 1 - Math.exp(-dt / 0.5);
    const end = this.sectionEnd;
    for (const veh of this.vehicles) {
      veh.filteredAccel += (veh.accel - veh.filteredAccel) * blend;
      const braking = veh.braking
        ? veh.filteredAccel < -c.brakeThreshold / 3
        : veh.filteredAccel < -c.brakeThreshold;
      const onset = braking && !veh.braking;
      veh.braking = braking;
      if (veh.position < c.sectionStart || veh.position > end) continue;
      this.metricsAll.add(veh.id, veh.speed, veh.accel, dt, onset);
      (veh.isSlink ? this.metricsSlink : this.metricsHuman).add(
        veh.id,
        veh.speed,
        veh.accel,
        dt,
        onset,
      );
    }

    this.time += dt;
  }

  /** A queued mainline car enters at x = 0 if there is enough room behind the last car. */
  private trySpawn(histLen: number): void {
    const c = this.config;
    const last = this.vehicles[this.vehicles.length - 1];
    let speed = c.entrySpeed;
    if (last) {
      const gap = last.position - c.carLength;
      if (gap < c.human.minGap + c.human.timeHeadway * c.entrySpeed) return;
      speed = Math.min(c.entrySpeed, last.speed + 5);
    }
    this.demand -= 1;
    this.addVehicle(0, speed, histLen, this.vehicles.length);
  }

  /**
   * The first ramp car merges into the biggest gap in the merge zone that it
   * finds acceptable. Drivers on a ramp take short gaps: half a normal time
   * headway, both in front of and behind the new car. That is the bottleneck.
   * Ramp cars are Slink with probability slinkFraction, like mainline cars.
   */
  private tryMerge(histLen: number): void {
    const c = this.config;
    const cars = this.vehicles;
    const zoneLo = c.rampPosition;
    const zoneHi = this.sectionEnd;
    const half = 0.5 * c.human.timeHeadway;
    let bestGap = -1;
    let bestX = 0;
    let bestSpeed = 0;
    let bestIndex = 0;
    // Slot k sits between follower cars[k] (behind) and leader cars[k - 1] (ahead).
    for (let k = 0; k <= cars.length; k++) {
      const leader = k > 0 ? cars[k - 1]! : null;
      const follower = k < cars.length ? cars[k]! : null;
      if (leader && leader.position - c.carLength < zoneLo) continue;
      if (follower && follower.position > zoneHi) continue;
      const speed =
        leader && follower
          ? Math.min(leader.speed, follower.speed)
          : (leader?.speed ?? follower?.speed ?? c.entrySpeed);
      const needAhead = c.human.minGap + half * speed;
      // Behind: also leave room for the follower to slow to the new car's speed.
      const closing = follower ? Math.max(0, follower.speed - speed) : 0;
      const needBehind = follower
        ? c.human.minGap +
          half * follower.speed +
          (follower.speed * closing) / (2 * Math.sqrt(c.human.maxAccel * c.human.comfortDecel))
        : 0;
      // Front bumper of the new car may lie in [lo, hi].
      const lo = Math.max(zoneLo, follower ? follower.position + c.carLength + needBehind : zoneLo);
      const hi = Math.min(zoneHi, leader ? leader.position - c.carLength - needAhead : zoneHi);
      if (lo > hi) continue;
      const gapSize =
        (leader ? leader.position - c.carLength : zoneHi) - (follower?.position ?? zoneLo);
      if (gapSize <= bestGap) continue;
      // Front bumper at the midpoint of the two front bumpers = equal gaps both sides.
      const mid = follower && leader ? (follower.position + leader.position) / 2 : (lo + hi) / 2;
      bestGap = gapSize;
      bestX = clamp(mid, lo, hi);
      bestSpeed = speed;
      bestIndex = k;
    }
    if (bestGap < 0) return;
    this.rampDemand -= 1;
    this.merged++;
    this.addVehicle(bestX, bestSpeed, histLen, bestIndex);
  }

  private addVehicle(x: number, speed: number, histLen: number, index: number): void {
    const c = this.config;
    const isSlink = this.spawnRng.next() < c.slinkFraction;
    const veh: HighwayVehicle = {
      id: this.nextId++,
      position: x,
      speed,
      accel: 0,
      isSlink,
      advisory: null,
      filteredAccel: 0,
      braking: false,
      lane: 0,
      entryTime: this.time,
    };
    this.vehicles.splice(index, 0, veh);
    // Until it has a past of its own, the car reacts to its current state.
    this.histories.set(veh.id, {
      pos: new Float64Array(histLen).fill(x),
      v: new Float64Array(histLen).fill(speed),
      head: 0,
      filled: 0, // the insertion fill is not a real sample; the next step records one
    });
    if (isSlink) this.controllers.set(veh.id, new SlinkController(c.slink));
  }

  /** Reports from the feed snapshot about the road ahead of the car's current position. */
  private samplesFromProbe(veh: HighwayVehicle, probe: Snapshot): TrafficSample[] {
    const cached = this.samplesFor.get(veh.id);
    if (cached && cached.probeT === probe.t) return cached.samples;
    const horizon = this.config.slink.horizon;
    const samples: TrafficSample[] = [];
    for (let j = 0; j < probe.pos.length; j++) {
      if (probe.ids[j] === veh.id) continue;
      const d = probe.pos[j]! - veh.position;
      if (d > 0 && d <= horizon)
        samples.push({ distanceAhead: d, speed: probe.v[j]!, timestamp: probe.t });
    }
    this.samplesFor.set(veh.id, { probeT: probe.t, samples });
    return samples;
  }

  /** Newest feed snapshot taken at or before time `t`. */
  private probeAt(t: number): Snapshot | null {
    for (let k = this.probes.length - 1; k >= 0; k--) {
      if (this.probes[k]!.t <= t + 1e-9) return this.probes[k]!;
    }
    return null;
  }

  private snapshot(): Snapshot {
    const n = this.vehicles.length;
    const ids = new Int32Array(n);
    const pos = new Float64Array(n);
    const v = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      ids[i] = this.vehicles[i]!.id;
      pos[i] = this.vehicles[i]!.position;
      v[i] = this.vehicles[i]!.speed;
    }
    return { t: this.time, ids, pos, v };
  }
}

function mergeConfig(base: HighwayConfig, patch: Partial<HighwayConfig>): HighwayConfig {
  return {
    ...base,
    ...patch,
    human: { ...base.human, ...patch.human },
    slink: { ...base.slink, ...patch.slink },
  };
}
