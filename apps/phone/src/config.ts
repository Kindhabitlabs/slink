/** Phone defaults. Everything here can be changed on the Settings screen (stored in localStorage). */
export const PHONE_DEFAULTS = {
  /** 'demo' = simulated ring road, no GPS needed. 'live' = real GPS and real sources. */
  mode: 'demo' as 'demo' | 'live',
  useTomTom: true,
  usePeers: true,
  /** Stored only in this browser's localStorage. */
  tomtomKey: '',
  /** Seconds between TomTom polls. Free tier is limited, so don't go much lower. */
  tomtomIntervalS: 60,
  /** Metres ahead to sample on TomTom. */
  lookAheadM: [400, 1000] as number[],
  /** Empty = derive from the page's hostname (see defaultServerUrl). */
  serverUrl: '',
  /** Top speed the advice may suggest, mph. */
  maxSpeedMph: 65,
  voice: true,
};
export type PhoneSettings = typeof PHONE_DEFAULTS;

/** Loop rate for gathering samples and updating advice. */
export const LOOP_HZ = 4;
/** Seconds to pre-run the demo ring road so waves have formed. */
export const DEMO_WARMUP_S = 180;
/** Seconds between trip-log rows. */
export const LOG_INTERVAL_S = 1;
/** Seconds between position reports to the relay. */
export const PEER_SEND_INTERVAL_S = 1;
/** Voice: minimum seconds between phrases, and advised-speed change that triggers speech (mph). */
export const VOICE_MIN_GAP_S = 8;
export const VOICE_SPEED_STEP_MPH = 3;

export function defaultServerUrl(loc: Pick<Location, 'hostname' | 'protocol'> = location): string {
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.hostname}:8787`;
}
