import { describe, expect, it } from 'vitest';
import { buildCsv, csvCell } from '../src/csv';
import { TripLog } from '../src/tripLog';

describe('csv', () => {
  it('escapes', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('l1\nl2')).toBe('"l1\nl2"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(3.5)).toBe('3.5');
  });
  it('builds rows', () => {
    expect(buildCsv(['a', 'b'], [[1, 'x,y']])).toBe('a,b\r\n1,"x,y"\r\n');
  });
});

describe('TripLog', () => {
  const row = {
    time: 't',
    lat: 1.23456789,
    lon: null,
    gpsMph: 30.04,
    advisedMph: null,
    cue: 'none',
    sources: 'Demo+Peers',
    dataAge: null,
    samples: 0,
  };
  it('records once per interval only while recording', () => {
    const l = new TripLog();
    expect(l.maybeRecord(0, row)).toBe(false);
    l.start();
    expect(l.maybeRecord(10, row)).toBe(true);
    expect(l.maybeRecord(10.5, row)).toBe(false);
    expect(l.maybeRecord(11, row)).toBe(true);
    expect(l.toCsv().split('\r\n')[1]).toBe('t,1.234568,,30,,none,Demo+Peers,,0');
  });
});
