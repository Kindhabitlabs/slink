import { describe, it, expect } from 'vitest';
import { DEFAULT_IDM, MAX_BRAKE, idmAccel, idmEquilibriumSpeed } from '../src/index';

describe('idmAccel', () => {
  it('is ~0 at equilibrium', () => {
    for (const gap of [5, 15, 30, 60]) {
      const v = idmEquilibriumSpeed(gap, DEFAULT_IDM);
      expect(idmAccel(v, gap, v, DEFAULT_IDM)).toBeCloseTo(0, 5);
    }
  });

  it('accelerates from standstill on a free road, within maxAccel', () => {
    const a = idmAccel(0, 1e6, 0, DEFAULT_IDM);
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThanOrEqual(DEFAULT_IDM.maxAccel);
  });

  it('is ~0 at desired speed on a free road', () => {
    const v = DEFAULT_IDM.desiredSpeed;
    expect(idmAccel(v, 1e6, v, DEFAULT_IDM)).toBeCloseTo(0, 3);
  });

  it('brakes hard with a small gap and fast closing speed, bounded by MAX_BRAKE', () => {
    const a = idmAccel(30, 3, 0, DEFAULT_IDM);
    expect(a).toBeLessThan(-DEFAULT_IDM.comfortDecel);
    expect(a).toBeGreaterThanOrEqual(-MAX_BRAKE);
    expect(idmAccel(30, 0.01, 0, DEFAULT_IDM)).toBe(-MAX_BRAKE);
  });
});

describe('idmEquilibriumSpeed', () => {
  it('increases with gap and stays below desiredSpeed', () => {
    let prev = -1;
    for (const gap of [2.5, 5, 10, 20, 40, 80, 160, 1000]) {
      const v = idmEquilibriumSpeed(gap, DEFAULT_IDM);
      expect(v).toBeGreaterThan(prev);
      expect(v).toBeLessThan(DEFAULT_IDM.desiredSpeed);
      prev = v;
    }
  });
});
