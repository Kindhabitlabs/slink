/**
 * Every tunable default for the simulator lives here. Edit by hand.
 */
export const SIM_DEFAULTS = {
  /** Seconds of headless warm-up at 0% Slink so stop-and-go waves already exist. */
  warmUpSeconds: 180,
  /** Same random seed for both simulations (so they start identical). */
  seed: 7,

  /** Default slider values. */
  slinkPercent: 5, // 0-50
  dataDelaySeconds: 0, // 0-120
  driverJitter: 0.3, // 0-0.6
  cutInRate: 0, // 0-0.3 per second
  simSpeed: 5, // 1-20x
  carCount: 55, // 35-70

  /** Slink ignores traffic data older than this (seconds). Mirrors the core controller; display only. */
  dataTooOldSeconds: 90,

  /** Time-space diagram: how many seconds of history are visible. */
  diagramWindowSeconds: 180,
  /** Time-space diagram: offscreen canvas resolution in pixels. */
  diagramWidthPx: 720,
  diagramHeightPx: 240,

  /** How often the metrics table refreshes, milliseconds. */
  metricsRefreshMs: 500,

  /** Speed colour scale: speeds from 0 to this value (mph) map across the ramp. */
  speedScaleMaxMph: 40,
  /** Viridis-like colour-blind-safe ramp, slow (dark purple) to fast (yellow). */
  speedRamp: [
    '#440154',
    '#472d7b',
    '#3b528b',
    '#2c728e',
    '#21918c',
    '#28ae80',
    '#5ec962',
    '#addc30',
    '#fde725',
  ],

  /** Dashboard cue colours: background and text (both chosen for readable contrast). */
  cueColors: {
    speedUp: { bg: '#1b7f3b', fg: '#ffffff', label: 'SPEED UP' },
    easeOff: { bg: '#f2c200', fg: '#1a1a1a', label: 'EASE OFF' },
    hold: { bg: '#1f5fbf', fg: '#ffffff', label: 'HOLD' },
    none: { bg: '#5b6470', fg: '#ffffff', label: 'NO DATA' },
  },

  /** Ring view colours. */
  brakeGlow: 'rgba(255, 40, 40, 0.75)',

  /** Safety cap on sim steps per animation frame, per sim. */
  maxStepsPerFrame: 200,
} as const;
