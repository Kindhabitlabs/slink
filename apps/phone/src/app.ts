import {
  SlinkController,
  mphToMps,
  mpsToMph,
  type Advisory,
  type GeoFix,
  type TrafficSample,
} from '@slink/core';
import { LOG_INTERVAL_S, LOOP_HZ, defaultServerUrl, type PhoneSettings } from './config';
import { GpsWatcher, usableSpeedFix } from './gps';
import { loadSettings, saveSettings } from './settings';
import { DemoSource } from './sources/demo';
import { PeersSource } from './sources/peers';
import { TomTomSource } from './sources/tomtom';
import type { TrafficSource } from './sources/types';
import { TripLog } from './tripLog';
import { Voice } from './voice';
import { requestWakeLock } from './wakeLock';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const CUE_TEXT = {
  speedUp: 'SPEED UP',
  easeOff: 'EASE OFF',
  hold: 'HOLD',
  none: 'NO DATA',
} as const;

const WAITING: Advisory = {
  targetSpeed: null,
  cue: 'none',
  reason: 'Waiting for data',
  dataAge: null,
  sampleCount: 0,
};

export class App {
  private settings: PhoneSettings = loadSettings();
  private gps = new GpsWatcher();
  private voice = new Voice();
  private log = new TripLog();
  private controller = new SlinkController({ maxSpeed: mphToMps(this.settings.maxSpeedMph) });
  private sources: TrafficSource[] = [];
  private demo: DemoSource | null = null;
  private lastTick: number | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  init(): void {
    $('start').addEventListener('click', () => this.begin());
    $('gear').addEventListener('click', () => this.openSettings());
    $('settingsDone').addEventListener('click', () => this.closeSettings());
    $('rec').addEventListener('click', () => this.toggleRecording());
    $('export').addEventListener('click', () => this.exportCsv());
    $<HTMLSelectElement>('mode').addEventListener('change', () => this.syncLiveVisibility());
  }

  /** Runs inside the button tap, which is the user gesture iOS/Android require. */
  private begin(): void {
    $('safety').hidden = true;
    $('drive').hidden = false;
    requestWakeLock();
    this.voice.prime();
    this.applySettings();
    this.timer = setInterval(() => this.tick(), 1000 / LOOP_HZ);
  }

  private applySettings(): void {
    const s = this.settings;
    for (const src of this.sources) src.stop();
    this.sources = [];
    this.demo = null;
    this.controller = new SlinkController({ maxSpeed: mphToMps(s.maxSpeedMph) });
    this.voice.enabled = s.voice;
    if (s.mode === 'demo') {
      this.demo = new DemoSource(this.controller.config.horizon);
      this.sources.push(this.demo);
      this.gps.stop();
    } else {
      this.gps.start(); // asks for location permission on first use
      if (s.useTomTom) {
        this.sources.push(
          new TomTomSource({
            getKey: () => this.settings.tomtomKey,
            intervalS: s.tomtomIntervalS,
            lookAheadM: s.lookAheadM,
          }),
        );
      }
      if (s.usePeers) this.sources.push(new PeersSource(s.serverUrl || defaultServerUrl()));
    }
    for (const src of this.sources) src.start();
    this.lastTick = null;
    $('source-mode').textContent = this.demo ? 'DEMO' : 'LIVE';
    $('source-mode').dataset.mode = s.mode;
    this.render(WAITING, null, null, null);
  }

  private tick(): void {
    const nowMs = Date.now();
    const now = nowMs / 1000;
    const dt = this.lastTick === null ? 1 / LOOP_HZ : Math.min(now - this.lastTick, 2);
    this.lastTick = now;

    const fix: GeoFix | null = this.settings.mode === 'live' ? this.gps.fix : null;
    const freshFix = usableSpeedFix(fix, now) ? fix : null;
    const samples: TrafficSample[] = [];
    if (this.demo || freshFix) {
      for (const src of this.sources) {
        try {
          samples.push(...src.samples(now, freshFix));
        } catch {
          /* a failing source must never stop the loop */
        }
      }
    }
    const ownSpeed = this.demo ? this.demo.ownSpeed() : freshFix?.speed;
    let adv = WAITING;
    if (ownSpeed === undefined) {
      this.controller.reset();
      this.voice.reset();
    } else {
      adv = this.controller.update({ now, dt, ownSpeed, samples });
    }

    const advisedMph = adv.targetSpeed === null ? null : mpsToMph(adv.targetSpeed);
    const gpsMph = ownSpeed === undefined ? null : mpsToMph(ownSpeed);
    this.render(adv, advisedMph, gpsMph, freshFix);
    if (ownSpeed !== undefined && $('settings').hidden) {
      this.voice.update(
        { cue: adv.cue, mph: advisedMph === null ? null : Math.round(advisedMph) },
        now,
      );
    }

    const used = this.sources.map((s) => s.name).join('+');
    this.log.maybeRecord(
      now,
      {
        time: new Date(nowMs).toISOString(),
        lat: freshFix?.lat ?? null,
        lon: freshFix?.lon ?? null,
        gpsMph,
        advisedMph,
        cue: adv.cue,
        sources: used,
        dataAge: adv.dataAge,
        samples: adv.sampleCount,
      },
      LOG_INTERVAL_S,
    );
  }

  private render(
    adv: Advisory,
    advisedMph: number | null,
    gpsMph: number | null,
    fix: GeoFix | null,
  ): void {
    $('target').textContent = advisedMph === null ? '--' : String(Math.round(advisedMph));
    $('own').textContent = gpsMph === null ? '--' : String(Math.round(gpsMph));
    const band = $('band');
    band.className = `band ${adv.cue}`;
    band.textContent = CUE_TEXT[adv.cue];
    if (!this.demo && !fix) {
      $('status').textContent = this.gps.error ?? 'Waiting for a reliable GPS speed';
      return;
    }
    const names = this.sources.map((s) => s.name).join(' + ') || 'none';
    const age = adv.dataAge === null ? '-' : `${adv.dataAge.toFixed(0)} s`;
    const gps = this.demo
      ? 'GPS simulated'
      : fix
        ? `GPS ±${fix.accuracy === null ? '?' : Math.round(fix.accuracy)} m`
        : (this.gps.error ?? 'GPS waiting');
    $('status').textContent = `${names} · data ${age} · ${adv.sampleCount} reports · ${gps}`;
  }

  private openSettings(): void {
    this.voice.reset();
    const s = this.settings;
    $<HTMLSelectElement>('mode').value = s.mode;
    $<HTMLInputElement>('useTomTom').checked = s.useTomTom;
    $<HTMLInputElement>('usePeers').checked = s.usePeers;
    $<HTMLInputElement>('tomtomKey').value = s.tomtomKey;
    $<HTMLInputElement>('tomtomInterval').value = String(s.tomtomIntervalS);
    $<HTMLInputElement>('lookAhead').value = s.lookAheadM.join(', ');
    $<HTMLInputElement>('serverUrl').value = s.serverUrl || defaultServerUrl();
    $<HTMLInputElement>('maxSpeed').value = String(s.maxSpeedMph);
    $<HTMLInputElement>('voice').checked = s.voice;
    this.syncLiveVisibility();
    $('drive').hidden = true;
    $('settings').hidden = false;
  }

  private syncLiveVisibility(): void {
    $('liveOpts').hidden = $<HTMLSelectElement>('mode').value !== 'live';
  }

  private closeSettings(): void {
    const num = (id: string, fallback: number, min: number) => {
      const v = Number($<HTMLInputElement>(id).value);
      return Number.isFinite(v) && v >= min ? v : fallback;
    };
    const look = $<HTMLInputElement>('lookAhead')
      .value.split(',')
      .map((x) => Number(x.trim()))
      .filter((x) => Number.isFinite(x) && x > 0);
    const s = this.settings;
    const url = $<HTMLInputElement>('serverUrl').value.trim();
    this.settings = {
      mode: $<HTMLSelectElement>('mode').value === 'live' ? 'live' : 'demo',
      useTomTom: $<HTMLInputElement>('useTomTom').checked,
      usePeers: $<HTMLInputElement>('usePeers').checked,
      tomtomKey: $<HTMLInputElement>('tomtomKey').value.trim(),
      tomtomIntervalS: num('tomtomInterval', s.tomtomIntervalS, 10),
      lookAheadM: look.length ? look : s.lookAheadM,
      serverUrl: url === defaultServerUrl() ? '' : url,
      maxSpeedMph: num('maxSpeed', s.maxSpeedMph, 10),
      voice: $<HTMLInputElement>('voice').checked,
    };
    saveSettings(this.settings);
    this.applySettings();
    $('settings').hidden = true;
    $('drive').hidden = false;
  }

  private toggleRecording(): void {
    if (this.log.recording) this.log.stop();
    else this.log.start();
    $('rec').textContent = this.log.recording ? 'Stop' : 'Record';
    $('export').hidden = this.log.rows.length === 0 && this.log.recording;
    if (!this.log.recording) $('export').hidden = this.log.rows.length === 0;
  }

  private exportCsv(): void {
    const blob = new Blob([this.log.toCsv()], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `slink-trip-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
}
