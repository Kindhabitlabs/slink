import { describe, expect, it } from 'vitest';
import { rangeFill, syncRange } from '../src/index';

describe('rangeFill', () => {
  it('handles min, max and mid', () => {
    expect(rangeFill(0, 100, 0)).toBe('0%');
    expect(rangeFill(0, 100, 100)).toBe('100%');
    expect(rangeFill(0, 120, 60)).toBe('50%');
    expect(rangeFill(10, 50, 20)).toBe('25%');
  });
  it('clamps out of range', () => {
    expect(rangeFill(0, 100, -5)).toBe('0%');
    expect(rangeFill(0, 100, 250)).toBe('100%');
  });
  it('handles min === max and bad input', () => {
    expect(rangeFill(5, 5, 5)).toBe('0%');
    expect(rangeFill(0, 100, NaN)).toBe('0%');
  });
  it('handles step-free floats', () => {
    expect(rangeFill(0, 1, 0.375)).toBe('37.5%');
    expect(rangeFill(0, 1, 0.1 + 0.2)).toBe('30%');
  });
});

describe('syncRange', () => {
  const fake = (min: string, max: string, value: string) => {
    const props: Record<string, string> = {};
    return {
      props,
      el: { min, max, value, style: { setProperty: (k: string, v: string) => (props[k] = v) } },
    };
  };
  it('sets --fill', () => {
    const f = fake('0', '50', '25');
    syncRange(f.el);
    expect(f.props['--fill']).toBe('50%');
  });
  it('uses HTML defaults when min/max are empty', () => {
    const f = fake('', '', '30');
    syncRange(f.el);
    expect(f.props['--fill']).toBe('30%');
  });
});
