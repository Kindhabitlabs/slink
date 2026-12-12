/**
 * Stats for comparing normal traffic with Slink traffic:
 * brake events, speed swings, fuel use and time spent stopped.
 */
import { l100kmToMpg } from './units';

/**
 * Rough fuel use for a mid-size petrol car, mL per second.
 * Idle burn plus fuel for the power the engine delivers (rolling, air drag
 * and acceleration). It is a proxy for comparing runs, not a precise figure.
 */
export function fuelRate(speed: number, accel: number): number {
  const mass = 1500; // kg
  const rolling = mass * 9.81 * 0.01; // N
  const drag = 0.5 * 1.2 * 0.7 * speed * speed; // N (air density × CdA)
  const powerKw = (speed * (mass * accel + rolling + drag)) / 1000;
  const IDLE = 0.25; // mL/s
  const PER_KJ = 0.09; // mL per kJ of engine output
  return IDLE + PER_KJ * Math.max(0, powerKw);
}

export interface GroupMetrics {
  vehicles: number;
  /** Average speed, m/s. */
  meanSpeed: number;
  /** How much speeds swing, m/s (standard deviation over cars and time). */
  speedStd: number;
  /** Brake applications per car per hour. */
  brakesPerCarHour: number;
  /** Fuel use, litres per 100 km. */
  fuelL100km: number;
  /** Fuel use, US miles per gallon. */
  mpg: number;
  /** Share of time spent (nearly) stopped, 0–1. */
  stoppedFraction: number;
}

export class MetricsAccumulator {
  private time = 0;
  private distance = 0;
  private fuelMl = 0;
  private brakes = 0;
  private sumV = 0;
  private sumV2 = 0;
  private samples = 0;
  private stoppedTime = 0;
  private vehicleIds = new Set<number>();

  add(id: number, speed: number, accel: number, dt: number, brakeOnset: boolean): void {
    this.vehicleIds.add(id);
    this.time += dt;
    this.distance += speed * dt;
    this.fuelMl += fuelRate(speed, accel) * dt;
    if (brakeOnset) this.brakes++;
    this.sumV += speed;
    this.sumV2 += speed * speed;
    this.samples++;
    if (speed < 0.5) this.stoppedTime += dt;
  }

  summary(): GroupMetrics {
    const mean = this.samples ? this.sumV / this.samples : 0;
    const variance = this.samples ? Math.max(0, this.sumV2 / this.samples - mean * mean) : 0;
    const l100 = this.distance > 0 ? this.fuelMl / 1000 / (this.distance / 100_000) : 0;
    return {
      vehicles: this.vehicleIds.size,
      meanSpeed: this.time > 0 ? this.distance / this.time : 0,
      speedStd: Math.sqrt(variance),
      brakesPerCarHour: this.time > 0 ? this.brakes / (this.time / 3600) : 0,
      fuelL100km: l100,
      mpg: l100kmToMpg(l100),
      stoppedFraction: this.time > 0 ? this.stoppedTime / this.time : 0,
    };
  }
}
