/**
 * Ring-road traffic simulation: cars on a one-lane loop, the same setup as the
 * 2008 Japanese experiment where stop-and-go waves formed with no bottleneck.
 *
 * Human cars use the IDM driver (humanDriver.ts) with reaction delay and noise.
 * Slink cars get speed reports about the road ahead (possibly delayed, like a
 * real traffic feed), run them through SlinkController, and drive the advice.
 * They still brake if the gap ahead gets short, exactly like a human would.
 */
import type { Advisory, TrafficSample } from './types';
import { DEFAULT_IDM, idmAccel, idmEquilibriumSpeed, type IdmParams } from './humanDriver';
import { DEFAULT_SLINK_CONFIG, SlinkController, type SlinkConfig } from './slinkController';
import { MetricsAccumulator, type GroupMetrics } from './metrics';
import { Random } from './random';
import { clamp } from './units';

export interface RingRoadConfig {
  /** Loop length, metres. */
  ringLength: number;
  carCount: number;
  /** Car length, metres. */
  carLength: number;
  /** Share of cars using Slink, 0–1. */
  slinkFraction: number;
  /** How old the traffic feed is when it reaches Slink cars, seconds. */
  dataDelay: number;
  /** Seconds between traffic feed updates. */
  dataInterval: number;
  /** Chance per second that a big gap gets filled by a car changing lanes. */
  cutInRate: number;
  /** A gap must be this many times the average gap for someone to cut in. */
  cutInGapFactor: number;
  /** Braking harder than this (m/s²) counts as "hitting the brakes". */
  brakeThreshold: number;
  /** How firmly a Slink car follows its advice, 1/s. */
  slinkTrackingGain: number;
  /** Simulation time step, seconds. */
  dt: number;
  seed: number;
  human: IdmParams;
  slink: SlinkConfig;
}

export const DEFAULT_RING_CONFIG: RingRoadConfig = {
  ringLength: 1200,
  carCount: 55,
  carLength: 5,
  slinkFraction: 0,
  dataDelay: 0,
  dataInterval: 1,
  cutInRate: 0,
  cutInGapFactor: 1.5,
  brakeThreshold: 1.0,
  slinkTrackingGain: 0.4,
  dt: 0.1,
  seed: 1,
  human: DEFAULT_IDM,
  slink: {
    ...DEFAULT_SLINK_CONFIG,
    horizon: 400,
    weightLength: 400 / 3,
    // No bottleneck on a ring, and a tight gap cap (1.2-3) wrecks wave damping
    // (10% Slink swing 1.7 -> 8.8 mph), so the cap is effectively off here.
    maxGapFactor: 6,
  },
};

export interface SimVehicle {
  id: number;
  /** Metres around the loop, 0 to ringLength. */
  position: number;
  /** m/s */
  speed: number;
  /** m/s², actual acceleration over the last step. */
  accel: number;
  isSlink: boolean;
  /** Latest Slink advice (Slink cars only). */
  advisory: Advisory | null;
  /** Acceleration smoothed over ~0.5 s, so pedal jitter isn't counted as braking. */
  filteredAccel: number;
  /** True while braking harder than brakeThreshold. */
  braking: boolean;
}

export interface SimMetrics {
  all: GroupMetrics;
  human: GroupMetrics;
  slink: GroupMetrics;
  /** Cars passing a point per hour. */
  throughputPerHour: number;
  cutIns: number;
  /** Times the safety guard had to stop a car from overlapping the one ahead. */
  collisionsPrevented: number;
  /** Seconds of simulated time since metrics were last reset. */
  measuredTime: number;
}

interface Snapshot {
  t: number;
  pos: Float64Array;
  v: Float64Array;
}

/** Settings that can change while the simulation runs. The rest need reset(). */
export type LiveSettings = Pick<
  RingRoadConfig,
  'slinkFraction' | 'dataDelay' | 'cutInRate' | 'cutInGapFactor' | 'slinkTrackingGain'
> & { noise: number };

export class RingRoadSim {
  config: RingRoadConfig;
  time = 0;
  vehicles: SimVehicle[] = [];

  private rng!: Random;
  private leader: number[] = [];
  private controllers = new Map<number, SlinkController>();
  /** Recent states for reaction delay, circular buffer. */
  private history: Snapshot[] = [];
  private historyHead = 0;
  /** Traffic feed snapshots, oldest first. */
  private probes: Snapshot[] = [];
  private nextProbeTime = 0;
  private samplesFor = new Map<number, { probeT: number; samples: TrafficSample[] }>();
  private metricsAll = new MetricsAccumulator();
  private metricsHuman = new MetricsAccumulator();
  private metricsSlink = new MetricsAccumulator();
  private metricsStart = 0;
  private cutIns = 0;
  private collisionsPrevented = 0;

  constructor(config: Partial<RingRoadConfig> = {}) {
    this.config = mergeConfig(DEFAULT_RING_CONFIG, config);
    this.reset();
  }

  /** Start over with evenly spaced cars, all at the steady speed for that spacing. */
  reset(config: Partial<RingRoadConfig> = {}): void {
    this.config = mergeConfig(this.config, config);
    const c = this.config;
    this.rng = new Random(c.seed);
    this.time = 0;
    const n = c.carCount;
    const spacing = c.ringLength / n;
    const v0 = idmEquilibriumSpeed(spacing - c.carLength, c.human);
    this.vehicles = [];
    for (let i = 0; i < n; i++) {
      this.vehicles.push({
        id: i,
        position: i * spacing + (this.rng.next() - 0.5),
        speed: v0,
        accel: 0,
        isSlink: false,
        advisory: null,
        filteredAccel: 0,
        braking: false,
      });
    }
    this.leader = this.vehicles.map((_, i) => (i + 1) % n);
    const histLen = Math.max(1, Math.round(c.human.reactionTime / c.dt)) + 1;
    this.history = Array.from({ length: histLen }, () => this.snapshot());
    this.historyHead = 0;
    this.probes = [];
    this.nextProbeTime = 0;
    this.samplesFor.clear();
    this.setSlinkFraction(c.slinkFraction);
    this.resetMetrics();
    this.cutIns = 0;
    this.collisionsPrevented = 0;
  }

  /** Change settings that are safe to change mid-run. */
  setLive(settings: Partial<LiveSettings>): void {
    const { noise, slinkFraction, ...rest } = settings;
    Object.assign(this.config, rest);
    if (noise !== undefined) this.config.human = { ...this.config.human, noise };
    if (slinkFraction !== undefined) this.setSlinkFraction(slinkFraction);
  }

  /** Turn a share of cars into Slink cars, spread evenly around the loop. */
  setSlinkFraction(fraction: number): void {
    this.config.slinkFraction = clamp(fraction, 0, 1);
    const n = this.vehicles.length;
    const count = Math.round(this.config.slinkFraction * n);
    const chosen = new Set<number>();
    for (let k = 0; k < count; k++) chosen.add(Math.floor((k * n) / count));
    for (const veh of this.vehicles) {
      const was = veh.isSlink;
      veh.isSlink = chosen.has(veh.id);
      if (veh.isSlink && !was) this.controllers.set(veh.id, new SlinkController(this.config.slink));
      if (!veh.isSlink) {
        this.controllers.delete(veh.id);
        veh.advisory = null;
      }
    }
  }

  /** Clear stats, e.g. after letting waves form during a warm-up. */
  resetMetrics(): void {
    this.metricsAll = new MetricsAccumulator();
    this.metricsHuman = new MetricsAccumulator();
    this.metricsSlink = new MetricsAccumulator();
    this.metricsStart = this.time;
    this.cutIns = 0;
    this.collisionsPrevented = 0;
  }

  metrics(): SimMetrics {
    const all = this.metricsAll.summary();
    const density = this.vehicles.length / this.config.ringLength;
    return {
      all,
      human: this.metricsHuman.summary(),
      slink: this.metricsSlink.summary(),
      throughputPerHour: density * all.meanSpeed * 3600,
      cutIns: this.cutIns,
      collisionsPrevented: this.collisionsPrevented,
      measuredTime: this.time - this.metricsStart,
    };
  }

  /** Clear road (metres) between car `i` and the car ahead of it, right now. */
  gapOf(i: number): number {
    return this.gap(this.vehicles[i]!.position, this.vehicles[this.leader[i]!]!.position);
  }

  /** Index of the car directly ahead of car `i`. */
  leaderOf(i: number): number {
    return this.leader[i]!;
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
    const n = this.vehicles.length;

    // 1. Record the present for reaction delay; read the state drivers react to.
    this.historyHead = (this.historyHead + 1) % this.history.length;
    this.history[this.historyHead] = this.snapshot();
    const delayed = this.history[(this.historyHead + 1) % this.history.length]!;

    // 2. Traffic feed: a snapshot every dataInterval seconds.
    if (this.time >= this.nextProbeTime) {
      this.probes.push(this.snapshot());
      this.nextProbeTime = this.time + c.dataInterval;
      const keepFrom = this.time - 600;
      while (this.probes.length && this.probes[0]!.t < keepFrom) this.probes.shift();
    }
    const probe = this.probeAt(this.time - c.dataDelay);

    // 3. Each driver decides how hard to accelerate.
    const accel = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const veh = this.vehicles[i]!;
      const l = this.leader[i]!;
      const gap = n > 1 ? this.gap(delayed.pos[i]!, delayed.pos[l]!) : c.ringLength - c.carLength;
      const human = idmAccel(delayed.v[i]!, gap, n > 1 ? delayed.v[l]! : delayed.v[i]!, c.human);

      const controller = this.controllers.get(veh.id);
      if (veh.isSlink && controller) {
        const samples = probe ? this.samplesFromProbe(i, probe) : [];
        const advice = controller.update({
          now: this.time,
          dt,
          ownSpeed: veh.speed,
          samples,
          ...(n > 1
            ? {
                gapAhead: this.gap(veh.position, this.vehicles[l]!.position),
                leadSpeed: this.vehicles[l]!.speed,
              }
            : {}),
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
      const veh = this.vehicles[i]!;
      const newSpeed = Math.max(0, veh.speed + accel[i]! * dt);
      veh.position = this.wrap(veh.position + ((veh.speed + newSpeed) / 2) * dt);
      veh.accel = (newSpeed - veh.speed) / dt;
      veh.speed = newSpeed;
    }

    // 5. Safety guard: no car may overlap the one ahead.
    if (n > 1) {
      for (let i = 0; i < n; i++) {
        const veh = this.vehicles[i]!;
        const lead = this.vehicles[this.leader[i]!]!;
        if (this.gap(veh.position, lead.position) < 0.1) {
          veh.position = this.wrap(lead.position - c.carLength - 0.1);
          veh.speed = Math.min(veh.speed, lead.speed);
          this.collisionsPrevented++;
        }
      }
    }

    // 6. Lane changers fill big gaps.
    if (c.cutInRate > 0 && n > 3) this.applyCutIns(dt);

    // 7. Stats.
    const blend = 1 - Math.exp(-dt / 0.5);
    for (const veh of this.vehicles) {
      veh.filteredAccel += (veh.accel - veh.filteredAccel) * blend;
      const braking = veh.braking
        ? veh.filteredAccel < -c.brakeThreshold / 3
        : veh.filteredAccel < -c.brakeThreshold;
      const onset = braking && !veh.braking;
      veh.braking = braking;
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

  private applyCutIns(dt: number): void {
    const c = this.config;
    const n = this.vehicles.length;
    const minGap = c.cutInGapFactor * (c.ringLength / n - c.carLength);
    for (let f = 0; f < n; f++) {
      const gap = this.gapOf(f);
      if (gap < minGap || this.rng.next() >= c.cutInRate * dt) continue;
      const l = this.leader[f]!;
      // A human car from elsewhere on the loop "changes lanes" into this gap.
      let j = -1;
      for (let tries = 0; tries < 10; tries++) {
        const k = this.rng.int(n);
        if (k !== f && k !== l && !this.vehicles[k]!.isSlink) {
          j = k;
          break;
        }
      }
      if (j < 0) continue;
      const follower = this.vehicles[f]!;
      const mover = this.vehicles[j]!;
      // Take it out of its old place.
      const oldFollower = this.leader.indexOf(j);
      this.leader[oldFollower] = this.leader[j]!;
      // Put it in the middle of the gap, at the follower's speed.
      mover.position = this.wrap(follower.position + c.carLength + gap / 2);
      mover.speed = follower.speed;
      mover.accel = 0;
      mover.filteredAccel = 0;
      this.leader[f] = j;
      this.leader[j] = l;
      for (const snap of this.history) {
        snap.pos[j] = mover.position;
        snap.v[j] = mover.speed;
      }
      this.cutIns++;
    }
  }

  /** Reports from the feed snapshot about the road ahead of car `i`'s current position. */
  private samplesFromProbe(i: number, probe: Snapshot): TrafficSample[] {
    const cached = this.samplesFor.get(i);
    if (cached && cached.probeT === probe.t) return cached.samples;
    const me = this.vehicles[i]!.position;
    const horizon = this.config.slink.horizon;
    const samples: TrafficSample[] = [];
    for (let j = 0; j < probe.pos.length; j++) {
      if (j === i) continue;
      const d = this.wrap(probe.pos[j]! - me);
      if (d > 0 && d <= horizon)
        samples.push({ distanceAhead: d, speed: probe.v[j]!, timestamp: probe.t });
    }
    this.samplesFor.set(i, { probeT: probe.t, samples });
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
    const pos = new Float64Array(n);
    const v = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      pos[i] = this.vehicles[i]!.position;
      v[i] = this.vehicles[i]!.speed;
    }
    return { t: this.time, pos, v };
  }

  private gap(followerPos: number, leaderPos: number): number {
    return this.wrap(leaderPos - followerPos) - this.config.carLength;
  }

  private wrap(x: number): number {
    const L = this.config.ringLength;
    return ((x % L) + L) % L;
  }
}

function mergeConfig(base: RingRoadConfig, patch: Partial<RingRoadConfig>): RingRoadConfig {
  return {
    ...base,
    ...patch,
    human: { ...base.human, ...patch.human },
    slink: { ...base.slink, ...patch.slink },
  };
}
