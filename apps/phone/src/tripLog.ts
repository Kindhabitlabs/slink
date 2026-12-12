import { buildCsv } from './csv';

export interface LogRow {
  time: string;
  lat: number | null;
  lon: number | null;
  gpsMph: number | null;
  advisedMph: number | null;
  cue: string;
  sources: string;
  dataAge: number | null;
  samples: number;
}

export const LOG_HEADER = [
  'time',
  'lat',
  'lon',
  'gps_mph',
  'advised_mph',
  'cue',
  'sources',
  'data_age_s',
  'samples',
];

const r = (x: number | null, d: number) => (x === null ? null : Number(x.toFixed(d)));

/** In-memory trip log: one row per second while recording. */
export class TripLog {
  rows: LogRow[] = [];
  recording = false;
  private lastAt = -Infinity;

  start(): void {
    this.rows = [];
    this.lastAt = -Infinity;
    this.recording = true;
  }
  stop(): void {
    this.recording = false;
  }

  /** Adds a row if recording and at least `intervalS` passed since the last one. */
  maybeRecord(nowS: number, row: LogRow, intervalS = 1): boolean {
    if (!this.recording || nowS - this.lastAt < intervalS - 1e-6) return false;
    this.lastAt = nowS;
    this.rows.push(row);
    return true;
  }

  toCsv(): string {
    return buildCsv(
      LOG_HEADER,
      this.rows.map((x) => [
        x.time,
        r(x.lat, 6),
        r(x.lon, 6),
        r(x.gpsMph, 1),
        r(x.advisedMph, 1),
        x.cue,
        x.sources,
        r(x.dataAge, 1),
        x.samples,
      ]),
    );
  }
}
